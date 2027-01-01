"""The database switched off (Neon's monthly allowance, 2026-12-30): what the API still serves, and how rarely it asks."""

from datetime import datetime, timezone

import psycopg2
import pytest
from fastapi.testclient import TestClient

import api
from daily_cache import TTLCache
from tests.conftest import FakeConnection

QUOTA = psycopg2.OperationalError("ERROR:  Your account or project has exceeded the quota. Upgrade your plan to increase limits.")
TEAM = {"team_abbrev": "PIT", "team_name": "Pittsburgh Penguins", "division": "Metropolitan", "conference": "Eastern", "logo_url": "https://x/pit.svg"}


@pytest.fixture(autouse=True)
def fresh_state(monkeypatch):
    for name, value in (("_quota_until", 0.0), ("_quota_logged", None), ("_db_down_since", None), ("_db_used_at", None),
                        ("_data_from", None), ("_pool", []), ("_unsaved_updates", []), ("_unsaved_since", None)):
        monkeypatch.setattr(api, name, value)


@pytest.fixture
def paused(monkeypatch):
    """Neon refuses every connection. Returns the attempts."""
    attempts = []

    def connect(*args, **kwargs):
        attempts.append(1)
        raise QUOTA
    monkeypatch.setattr(api.psycopg2, "connect", connect)
    return attempts


class TestServingTheLastCopy:
    def test_nightly_data_is_served_from_before_the_outage(self, client, db_router, monkeypatch):
        db_router.when("FROM teams ORDER BY", [TEAM])
        before = client.get("/teams").json()
        api.daily_cache.expire()

        def down():
            raise api.DatabasePaused("off")
        monkeypatch.setattr(api, "get_connection", down)
        r = client.get("/teams")
        assert r.status_code == 200 and r.json() == before

    def test_also_when_the_endpoint_turns_the_failure_into_a_503(self, client, monkeypatch):
        cache = api.daily_cache
        monkeypatch.setattr(api.player_impact, "build", lambda rows, season: {"players": ["before"]})
        key = ("players_impact", ("season", None))
        cache.get_or_compute(key, lambda: {"players": ["before"]}, stale_ok=True)
        cache.expire()

        def down():
            raise api.DatabasePaused("off")
        monkeypatch.setattr(api, "get_connection", down)
        assert client.get("/players/impact").json() == {"players": ["before"]}

    def test_what_changes_during_the_day_is_never_served_old(self, client, db_router, monkeypatch):
        db_router.when("FROM market_odds", [])
        assert client.get("/market-odds?date=2026-12-26").status_code == 200
        api.daily_cache.expire()

        def down():
            raise api.DatabasePaused("off")
        monkeypatch.setattr(api, "get_connection", down)
        r = client.get("/market-odds?date=2026-12-26")
        assert r.status_code == 503 and "database" in r.json()["detail"]

    def test_a_bug_is_not_hidden_behind_an_old_copy(self):
        cache = TTLCache()
        cache.get_or_compute("k", lambda: 1, stale_ok=True)
        cache.expire()
        with pytest.raises(KeyError):
            cache.get_or_compute("k", lambda: {}["x"], stale_ok=True)

    def test_new_data_replaces_the_old_copy_once_it_is_back(self):
        cache = TTLCache()
        cache.get_or_compute("k", lambda: "old", stale_ok=True, packed=True)
        cache.expire()

        def off():
            raise QUOTA
        assert cache.get_or_compute("k", off, stale_ok=True, packed=True) == "old"
        assert cache.get_or_compute("k", lambda: "new", stale_ok=True, packed=True) == "new"


def client_without_database():
    return TestClient(api.app)


class TestAskingRarely:
    def test_a_refused_connection_is_not_tried_again_for_a_minute(self, paused, monkeypatch):
        now = [1000.0]
        monkeypatch.setattr(api.time, "monotonic", lambda: now[0])
        logged = []
        monkeypatch.setattr(api.logger, "error", lambda *a, **k: logged.append(a))
        for _ in range(50):
            with pytest.raises(api.DatabasePaused):
                api.get_connection()
        assert len(paused) == 1
        now[0] += 61
        with pytest.raises(api.DatabasePaused):
            api.get_connection()
        assert len(paused) == 2 and len(logged) == 1

    def test_other_connection_problems_are_still_raised_and_logged_each_time(self, monkeypatch):
        logged = []
        monkeypatch.setattr(api.logger, "error", lambda *a, **k: logged.append(k))

        def connect(*args, **kwargs):
            raise psycopg2.OperationalError("timeout expired")
        monkeypatch.setattr(api.psycopg2, "connect", connect)
        for _ in range(2):
            with pytest.raises(psycopg2.OperationalError):
                api.get_connection()
        assert logged == [{"exc_info": True}] * 2

    def test_health_still_says_the_database_is_down(self, paused):
        assert client_without_database().get("/health").status_code == 503


class TestDataStatus:
    def test_fine_without_touching_the_database(self, paused, monkeypatch):
        monkeypatch.setattr(api, "_data_from", datetime(2027, 1, 1, 6, 0, tzinfo=timezone.utc))
        body = client_without_database().get("/data-status").json()
        assert body == {"database": "ok", "since": None, "data_from": "2027-01-01T06:00:00+00:00"} and not paused

    def test_down_until_a_connection_works_again(self, paused, monkeypatch):
        client = client_without_database()
        client.get("/teams")
        assert client.get("/data-status").json()["database"] == "down"

        class Works:
            closed = False
            autocommit = False

            class info:
                transaction_status = psycopg2.extensions.TRANSACTION_STATUS_IDLE

            def close(self):
                pass
        monkeypatch.setattr(api.psycopg2, "connect", lambda *a, **k: Works())
        monkeypatch.setattr(api, "_quota_until", 0.0)  # the minute is over
        assert client.get("/data-status").json()["database"] == "ok"


class TestPlayerPages:
    def test_prepared_pages_need_no_database(self, client, db_router, monkeypatch):
        db_router.rules.clear()
        db_router.when("SELECT player_id FROM players", [{"player_id": 1}, {"player_id": 2}])
        db_router.when("FROM players p", lambda params: {"player_id": params[0], "first_name": "A", "last_name": "B", "position_code": "C"})
        db_router.when("MAX(season_id) AS season_id", {"season_id": 20262027})
        db_router.when("", [])
        monkeypatch.setattr(api, "_war", lambda cur, player_id: None)
        assert api.prepare_player_pages() == 2
        db_router.calls.clear()
        assert client.get("/players/1").json()["player_id"] == 1
        assert client.get("/players/2/dna").json()["player_id"] == 2
        assert api.player_detail(2)["player_id"] == 2  # api.py's own calls find it too
        assert db_router.calls == []

    def test_one_bad_page_does_not_stop_the_rest(self, monkeypatch):
        monkeypatch.setattr(api, "_player_ids", lambda: {1, 2, 3})
        monkeypatch.setattr(api, "player_detail", lambda player_id: 1 / (player_id - 2))
        monkeypatch.setattr(api, "player_dna_detail", lambda player_id, season: {})
        assert api.prepare_player_pages() == 2

    def test_somebody_we_do_not_have_goes_straight_to_the_nhl(self, client, db_router, monkeypatch):
        db_router.rules.clear()
        db_router.when("SELECT player_id FROM players", [{"player_id": 1}])
        monkeypatch.setattr(api, "_nhl_player", lambda pid: {"player_id": pid, "first_name": "W", "last_name": "G", "position_code": "C",
                                                              "season_stats": [], "season_history": [], "career_totals": {}})
        assert client.get("/players/99").json()["last_name"] == "G"
        assert len(db_router.calls) == 1


class TestHeldUpdates:
    @pytest.fixture
    def saved(self, monkeypatch):
        saved = []
        monkeypatch.setattr(api, "store_fantasy_updates", lambda updates: saved.append(updates) or True)
        return saved

    def test_wait_while_the_database_sleeps(self, saved, monkeypatch):
        now = [1000.0]
        monkeypatch.setattr(api.time, "monotonic", lambda: now[0])
        api.hold_fantasy_updates([{"id": 1}])
        assert api.save_held_updates() == 0
        api._db_used_at = now[0]                       # a visitor woke it
        api.hold_fantasy_updates([{"id": 2}])
        assert api.save_held_updates() == 2 and saved == [[{"id": 1}, {"id": 2}]]
        assert api.save_held_updates() == 0

    def test_not_forever(self, saved, monkeypatch):
        now = [1000.0]
        monkeypatch.setattr(api.time, "monotonic", lambda: now[0])
        api.hold_fantasy_updates([{"id": 1}])
        now[0] += api.FANTASY_HOLD_SECONDS + 1
        assert api.save_held_updates() == 1

    def test_kept_when_saving_fails(self, monkeypatch):
        monkeypatch.setattr(api, "store_fantasy_updates", lambda updates: False)
        api.hold_fantasy_updates([{"id": 1}])
        assert api.save_held_updates(force=True) == 0 and len(api._unsaved_updates) == 1

    def test_saving_does_not_count_as_use(self, db_router, monkeypatch):
        def get():
            api._db_used_at = 5000.0
            return FakeConnection(db_router)
        db_router.when("INSERT INTO fantasy_updates", None)
        monkeypatch.setattr(api, "get_connection", get)
        api.hold_fantasy_updates([dict.fromkeys(api.FANTASY_UPDATE_COLUMNS, "x")])
        assert api.save_held_updates(force=True) == 1 and api._db_used_at is None

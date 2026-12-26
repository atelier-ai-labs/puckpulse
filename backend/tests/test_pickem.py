"""pickem + the /pickem routes: names, locking, keys, records."""

from datetime import date, datetime, timezone

import pytest

import api
import pickem

GAME = {"homeTeam": {"abbrev": "DET"}, "awayTeam": {"abbrev": "PHI"}, "gameState": "FUT",
        "startTimeUTC": "2026-10-15T23:30:00Z", "gameDate": "2026-10-15"}
BEFORE = datetime(2026, 10, 15, 22, 0, tzinfo=timezone.utc)


@pytest.mark.parametrize("name,ok", [
    ("Nate", True), ("puck_fan.87", True), ("ab", False), ("x" * 21, False), ("1234", False),
    ("PuckPulse", False), ("Puck Pulse 2", False), ("<script>", False), ("FuCkBoy", False),
])
def test_display_names(name, ok):
    assert (pickem.name_problem(name) is None) == ok


@pytest.mark.parametrize("name", [
    "n1gger", "NIIIGGER", "n.i.g.g.a", "Kike_Lover", "hitler fan", "H1tl3r", "HeilHitler", "Big Spic", "BigSpic",
    "spic99", "kkk boys", "crew1488", "14 88 crew", "White Power", "gas the jews", "DirtyJew", "zog bot", "Chink",
])
def test_slurs_and_hate_are_blocked(name):
    assert pickem.name_problem(name) == "Please pick a different name."


@pytest.mark.parametrize("name", [
    "MyAnusIsBleeding", "Conspicuous", "Raccoon Fan", "Knight Rider", "Japan Fan", "Jewel", "Night Owl",
    "Spicy Wings", "Mighty Ducks", "agent00", "Skinny Pete", "Coonhound",
])
def test_ordinary_names_still_work(name):
    assert pickem.name_problem(name) is None


def test_keys_are_random_and_stored_hashed():
    a, b = pickem.new_key(), pickem.new_key()
    assert a != b and a.startswith("pp_") and len(a) > 30
    assert pickem.hash_key(a) != a and len(pickem.hash_key(a)) == 64


def test_picks_lock_by_state_or_start_time():
    assert pickem.pick_problem(GAME, "DET", now=BEFORE) is None
    assert "two teams" in pickem.pick_problem(GAME, "PIT", now=BEFORE)
    assert "locked" in pickem.pick_problem({**GAME, "gameState": "LIVE"}, "DET", now=BEFORE)
    # Still "FUT" in a cached scoreboard, but past the start time: locked anyway.
    assert "locked" in pickem.pick_problem(GAME, "DET", now=datetime(2026, 10, 15, 23, 31, tzinfo=timezone.utc))


class TestRoutes:
    def test_join_returns_a_key_once(self, client, db_router):
        db_router.when("insert into pickem_players", None)
        body = client.post("/pickem/join", json={"name": "Nate"}).json()
        assert body["name"] == "Nate" and body["key"].startswith("pp_")
        insert = next((q, p) for q, p in db_router.calls if "insert into pickem_players" in q.lower())
        assert body["key"] not in insert[1] and pickem.hash_key(body["key"]) in insert[1]  # only the hash is stored

    def test_join_rejects_bad_names(self, client, db_router):
        response = client.post("/pickem/join", json={"name": "PuckPulse"})
        assert response.status_code == 400 and "reserved" in response.json()["detail"]

    def test_rename_keeps_the_player(self, client, db_router):
        db_router.when("from pickem_players where key_hash", {"player_id": "p1", "display_name": "Nate"})
        db_router.when("update pickem_players set display_name", None)
        assert client.post("/pickem/rename", json={"key": "pp_x", "name": " Nate M "}).json() == {"name": "Nate M"}
        _, params = next((q, p) for q, p in db_router.calls if "update pickem_players" in q.lower())
        assert params == ("Nate M", "p1")

    def test_rename_uses_the_join_rules(self, client, db_router):
        response = client.post("/pickem/rename", json={"key": "pp_x", "name": "PuckPulse"})
        assert response.status_code == 400 and "reserved" in response.json()["detail"]
        db_router.when("from pickem_players where key_hash", None)
        assert client.post("/pickem/rename", json={"key": "pp_nope", "name": "Nate"}).status_code == 401

    def test_rename_to_a_taken_name_is_409(self, client, db_router):
        import psycopg2.errors

        def taken(params):
            raise psycopg2.errors.UniqueViolation()
        db_router.when("from pickem_players where key_hash", {"player_id": "p1", "display_name": "Nate"})
        db_router.when("update pickem_players set display_name", taken)
        assert client.post("/pickem/rename", json={"key": "pp_x", "name": "Wayne"}).status_code == 409

    def test_unknown_key_is_401(self, client, db_router):
        db_router.when("from pickem_players where key_hash", None)
        assert client.post("/pickem/me", json={"key": "pp_nope"}).status_code == 401

    def test_a_started_game_is_locked(self, client, db_router, monkeypatch):
        monkeypatch.setattr(api, "game_boxscore", lambda gid: {**GAME, "gameState": "LIVE"})
        response = client.post("/pickem/pick", json={"key": "pp_x", "game_id": 2026020110, "team": "DET"})
        assert response.status_code == 409 and "locked" in response.json()["detail"]
        assert not any("insert into pickem_picks" in q.lower() for q, _ in db_router.calls)

    def test_a_pick_is_saved(self, client, db_router, monkeypatch):
        monkeypatch.setattr(api, "game_boxscore", lambda gid: {**GAME, "startTimeUTC": "2099-01-01T00:00:00Z"})
        db_router.when("from pickem_players where key_hash", {"player_id": "p1", "display_name": "Nate"})
        db_router.when("insert into pickem_picks", None)
        response = client.post("/pickem/pick", json={"key": "pp_x", "game_id": 2026020110, "team": "det"})
        assert response.json() == {"game_id": 2026020110, "pick": "DET"}
        _, params = next((q, p) for q, p in db_router.calls if "insert into pickem_picks" in q.lower())
        assert params == ("p1", 2026020110, "2026-10-15", "DET", "PHI", "DET")

    def test_leaderboard_has_the_model_as_a_benchmark(self, client, db_router):
        db_router.when("group by pl.display_name", [{"display_name": "Nate", "correct": 7, "graded": 10}])
        db_router.when("from game_predictions gp join results", {"correct": 30, "graded": 45})
        body = client.get("/pickem/leaderboard").json()
        assert body == {"players": [{"name": "Nate", "correct": 7, "graded": 10}], "puckpulse": {"correct": 30, "graded": 45}}


def test_split_words_matches_the_old_regex():
    import random
    import re
    old = r"[A-Z]?[a-z0-9]+|[A-Z0-9]+(?![a-z])"
    rng = random.Random(0)
    for _ in range(5000):
        s = "".join(rng.choice("aAbB01 _.-Zz") for _ in range(rng.randint(0, 12)))
        assert pickem._split_words(s) == re.findall(old, s), s


def test_split_words_is_fast_on_long_repetitive_input():
    import time
    start = time.perf_counter()
    pickem._split_words("0" * 200000 + "!")
    pickem._split_words("A" * 200000 + "!")
    assert time.perf_counter() - start < 2


# --- Beat the Pulse (PP-033): paired fan-vs-model records -------------------

TODAY = date(2026, 12, 26)


def row(gid, day, pick, home_won, prob, home="DET", away="PHI", **model):
    """A PAIRED_SQL row: the fan's pick, the result (None = none yet) and the stored pregame prediction."""
    stored = prob is not None
    return {"game_id": gid, "game_date": date.fromisoformat(day), "home_abbrev": home, "away_abbrev": away,
            "pick": pick, "home_won": home_won, "home_win_prob": prob,
            "model_date": model.get("model_date", date.fromisoformat(day) if stored else None),
            "model_home": model.get("model_home", home if stored else None),
            "model_away": model.get("model_away", away if stored else None)}


def test_paired_record_counts_only_games_with_both_picks():
    rows = [
        row(1, "2026-12-20", "DET", True, 0.40),   # fan right, model (PHI) wrong
        row(2, "2026-12-20", "PHI", True, None),   # no stored prediction: unpaired, never reconstructed
        row(3, "2026-12-20", "PHI", False, 0.5),   # a 50/50 call is no model pick (as in the track record)
    ]
    s = pickem.paired_summary(rows, TODAY)
    assert (s["games"], s["you"], s["puckpulse"], s["unpaired"]) == (1, 1, 0, 2)
    assert s["nights"] == {"won": 1, "lost": 0, "tied": 0, "incomplete": 0}
    assert s["scope"] == "all-time"


def test_a_prediction_for_another_matchup_or_date_is_not_paired():
    rows = [
        row(1, "2026-12-20", "DET", True, 0.7, model_home="BOS"),
        row(2, "2026-12-21", "DET", True, 0.7, model_date=date(2026, 12, 10)),  # logged before a postponement
    ]
    s = pickem.paired_summary(rows, TODAY)
    assert s["games"] == 0 and s["unpaired"] == 2 and s["history"] == []


def test_nights_streak_ties_and_idle_nights():
    rows = [
        row(1, "2026-12-18", "DET", True, 0.40),                      # won (1-0 v 0-1)
        row(2, "2026-12-19", "DET", True, 0.60),                      # tied (both right): streak unchanged
        row(3, "2026-12-20", "PHI", True, None),                      # idle (unpaired only): not a night
        row(4, "2026-12-21", "PHI", False, 0.40), row(5, "2026-12-21", "DET", True, 0.45),  # won 2-1
        row(6, "2026-12-22", "PHI", True, 0.60),                      # lost: streak resets
        row(7, "2026-12-23", "DET", True, 0.30),                      # won
    ]
    s = pickem.paired_summary(rows, TODAY)
    assert s["nights"] == {"won": 3, "lost": 1, "tied": 1, "incomplete": 0}
    assert s["streak"] == {"current": 1, "best": 2}
    assert [n["outcome"] for n in s["history"]] == ["won", "lost", "won", "tied", "won"]  # newest first
    assert s["last_night"]["date"] == "2026-12-23" and s["last_night"]["streak"] == 1
    assert (s["games"], s["you"], s["puckpulse"]) == (6, 5, 3)


def test_an_unfinished_night_is_open_and_never_won():
    rows = [
        row(1, "2026-12-24", "DET", True, 0.40),                      # won
        row(2, "2026-12-25", "DET", True, 0.40), row(3, "2026-12-25", "DET", None, 0.40),  # one still to finish
    ]
    s = pickem.paired_summary(rows, TODAY)
    open_night = s["history"][0]
    assert open_night["outcome"] == "open" and open_night["pending"] == 1 and open_night["streak"] is None
    assert s["nights"] == {"won": 1, "lost": 0, "tied": 0, "incomplete": 1} and s["streak"]["current"] == 1
    assert s["last_night"]["date"] == "2026-12-24"
    assert s["games"] == 2 and s["pending"] == 1  # a graded game on an open night still counts as a game


def test_an_older_ungraded_game_keeps_a_graded_win_night_undecided():
    # Regression (PP-033 review): a missing result is not proof of a cancellation,
    # so a night with an old ungraded game and a graded win is never called won.
    rows = [
        row(1, "2026-12-08", "DET", True, 0.40),                                          # won: streak 1
        row(2, "2026-12-10", "DET", None, 0.40), row(3, "2026-12-10", "DET", True, 0.40),  # unresolved + graded win
        row(4, "2026-12-12", "DET", True, 0.40),                                          # won: streak 2
    ]
    s = pickem.paired_summary(rows, TODAY)
    night = next(n for n in s["history"] if n["date"] == "2026-12-10")
    assert night["outcome"] == "unresolved" and night["streak"] is None
    assert (night["unresolved"], night["pending"], night["games"]) == (1, 0, 1)
    assert s["nights"] == {"won": 2, "lost": 0, "tied": 0, "incomplete": 1}
    assert s["streak"]["current"] == 2  # unchanged across the undecided night, not advanced by it
    assert s["last_night"]["date"] == "2026-12-12"
    assert (s["unresolved"], s["pending"]) == (1, 0)


def test_an_unresolved_latest_night_never_becomes_the_result_card():
    rows = [row(1, "2026-12-08", "DET", True, 0.60), row(2, "2026-12-10", "DET", None, 0.40),
            row(3, "2026-12-10", "DET", True, 0.40)]
    s = pickem.paired_summary(rows, TODAY)
    assert s["last_night"]["date"] == "2026-12-08" and s["last_night"]["outcome"] == "tied"
    # Once the missing result is graded, the night is decided like any correction.
    rows[1] = row(2, "2026-12-10", "DET", False, 0.40)
    s = pickem.paired_summary(rows, TODAY)
    assert s["last_night"]["date"] == "2026-12-10" and s["last_night"]["outcome"] == "tied"
    assert s["nights"]["incomplete"] == 0


def test_a_corrected_result_rescores_the_night():
    before = pickem.paired_summary([row(1, "2026-12-20", "DET", True, 0.40)], TODAY)
    after = pickem.paired_summary([row(1, "2026-12-20", "DET", False, 0.40)], TODAY)
    assert before["last_night"]["outcome"] == "won" and before["streak"]["current"] == 1
    assert after["last_night"]["outcome"] == "lost" and after["streak"]["current"] == 0
    assert (after["you"], after["puckpulse"]) == (0, 1)


def test_a_settled_night_after_an_open_one_does_not_extend_the_streak():
    rows = [row(1, "2026-12-24", "DET", None, 0.40), row(2, "2026-12-25", "DET", True, 0.40)]
    s = pickem.paired_summary(rows, TODAY)
    assert s["streak"]["current"] == 0 and s["last_night"] is None
    assert s["nights"]["won"] == 1


class TestBeatThePulseRoute:
    def test_me_reveals_the_stored_model_pick_only_for_saved_picks(self, client, db_router, monkeypatch):
        import daily_digest
        monkeypatch.setattr(daily_digest, "today_eastern", lambda: TODAY)
        db_router.when("from pickem_players where key_hash", {"player_id": "p1", "display_name": "Nate"})
        db_router.when("count(r.home_won) as graded",
                       {"correct": 3, "graded": 4, "pending": 1, "model_games": 2, "model_correct": 1})
        db_router.when("select game_id, pick from pickem_picks", [{"game_id": 11, "pick": "DET"}, {"game_id": 12, "pick": "PHI"}])
        db_router.when("gp.game_date as model_date", [
            row(9, "2026-12-25", "DET", True, 0.40),
            row(11, "2026-12-26", "DET", None, 0.6132),
            row(12, "2026-12-26", "PHI", None, None, home="BOS", away="PHI"),
        ])
        body = client.post("/pickem/me", json={"key": "pp_x", "date": "2026-12-26"}).json()
        assert body["picks"] == {"11": "DET", "12": "PHI"}
        assert body["puckpulse_picks"] == {"11": {"pick": "DET", "home_win_prob": 0.6132}, "12": None}
        assert body["vs_puckpulse"] == {"you": 3, "puckpulse": 1, "games": 2}  # unchanged for older clients
        assert body["paired"]["games"] == 1 and body["paired"]["last_night"]["outcome"] == "won"
        assert body["paired"]["pending"] == 1 and body["paired"]["unpaired"] == 1
        sql = next(q for q, _ in db_router.calls if "model_date" in q).lower()
        assert "update" not in sql and "insert" not in sql

    def test_a_model_pick_on_an_unpicked_game_is_never_revealed(self, client, db_router, monkeypatch):
        import daily_digest
        monkeypatch.setattr(daily_digest, "today_eastern", lambda: TODAY)
        db_router.when("from pickem_players where key_hash", {"player_id": "p1", "display_name": "Nate"})
        db_router.when("count(r.home_won) as graded",
                       {"correct": 0, "graded": 0, "pending": 0, "model_games": 0, "model_correct": 0})
        db_router.when("select game_id, pick from pickem_picks", [])
        db_router.when("gp.game_date as model_date", [])
        body = client.post("/pickem/me", json={"key": "pp_x"}).json()
        assert body["picks"] == {} and body["puckpulse_picks"] == {}
        assert body["paired"]["last_night"] is None and body["paired"]["streak"] == {"current": 0, "best": 0}

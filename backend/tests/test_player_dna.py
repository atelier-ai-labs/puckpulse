"""PP-031 Player DNA: matched linemate splits, shot locations, their nightly storage, and GET /players/{id}/dna."""

import gzip
import json
from datetime import date
from decimal import Decimal

import psycopg2
import pytest
import requests

import api
import ingest_player_dna as ingest
import player_dna as dna
import player_impact
import xg_model as xm
from tests.test_shot_map import attempt, feed

SEASON = 20262027
A, B = 1, 2  # the selected player and his teammate
HOME = [A, B, 3, 4, 5]
HOME_WITHOUT_A = [B, 3, 4, 5, 6]
HOME_WITHOUT_B = [A, 3, 4, 5, 6]
AWAY = [21, 22, 23, 24, 25]


def stint(home, start, end, period=1, home_xg=0.0, away_xg=0.0, home_shots=0, away_shots=0, away=AWAY):
    return {"period": period, "start": start, "end": end, "seconds": end - start, "home": home, "away": away,
            "home_xg": home_xg, "away_xg": away_xg, "home_shots": home_shots, "away_shots": away_shots}


def extract(stints, home="PIT", away="WSH", home_ids=(1, 2, 3, 4, 5, 6), away_ids=AWAY):
    """war_v2.game_extract()'s shape, as it comes back from JSON (string ids)."""
    players = {str(p): {"name": f"Player {p}", "pos": "F", "team": home} for p in home_ids}
    players.update({str(p): {"name": f"Player {p}", "pos": "D", "team": away} for p in away_ids})
    return {"stints": stints, "players": players, "pim": 0}


# One game: A and B together for 600 s (40 attempts, 2.0-1.0 xG); B without A for 400 s (36 attempts, 1.0-1.5).
GAME = [
    stint(HOME, 0, 600, 1, 2.0, 1.0, 25, 15),
    stint(HOME_WITHOUT_A, 0, 400, 2, 1.0, 1.5, 16, 20),
    stint(HOME_WITHOUT_B, 0, 100, 3, 0.2, 0.1, 2, 1),
]
GAME_ATTEMPTS = 79


def splits(games, attempts=None):
    games = [(i + 1, date(2026, 10, i + 1), g) for i, g in enumerate(games)]
    return dna.linemates(iter(games), attempts or {game_id: GAME_ATTEMPTS for game_id, _, _ in games})


def split_of(payloads, player, mate, club="PIT"):
    return next((s for s in payloads[player]["splits"] if s["teammate_id"] == mate and s["team_abbrev"] == club), None)


class TestLinemates:
    def test_compares_the_teammate_beside_and_apart_from_the_player(self):
        out = splits([extract(GAME)])
        s = split_of(out, A, B)
        assert s["teammate_name"] == "Player 2" and s["matched_games"] == 1
        assert s["together"] == {"toi_seconds": 600, "games": 1, "attempts": 40, "xgf": 2.0, "xga": 1.0,
                                 "xg_share": pytest.approx(100 * 2 / 3)}
        # B's own time without A. A's 100 s without B (0.2-0.1) is in neither half.
        assert s["apart"] == {"toi_seconds": 400, "games": 1, "attempts": 36, "xgf": 1.0, "xga": 1.5, "xg_share": 40.0}
        assert out[A]["through"] == "2026-10-01"

    def test_the_visitors_share_is_from_their_side(self):
        out = splits([extract([stint(HOME, 0, 600, 1, 2.0, 1.0, 25, 15),
                               stint(HOME, 0, 400, 2, 1.0, 1.5, 16, 20, away=[22, 23, 24, 25, 26]),
                               stint(HOME, 0, 1, 3)], away_ids=[*AWAY, 26])], {1: 76})
        assert split_of(out, 21, 22, "WSH")["together"]["xg_share"] == pytest.approx(100 / 3)
        assert split_of(out, 21, 22, "WSH")["apart"]["xg_share"] == 60.0

    def test_halves_reconcile_with_the_teammates_total(self):
        alone, pairs = dna.game_exposure(GAME)
        s = split_of(splits([extract(GAME)]), A, B)
        assert s["together"]["toi_seconds"] + s["apart"]["toi_seconds"] == alone[B][dna.SECONDS] == 1000
        assert s["together"]["attempts"] + s["apart"]["attempts"] == alone[B][dna.ATTEMPTS] == 76
        assert s["together"]["xgf"] + s["apart"]["xgf"] == pytest.approx(alone[B][dna.XGF])
        assert pairs[(A, B)][dna.SECONDS] == 600

    def test_only_matched_games_count(self):
        # B's second game is without A in the lineup: counted as excluded, in neither half.
        without_a = extract([stint(HOME_WITHOUT_A, 0, 600, p, 5.0, 0.0, 30, 0) for p in (1, 2, 3)], home_ids=(2, 3, 4, 5, 6))
        s = split_of(splits([extract(GAME), without_a], {1: GAME_ATTEMPTS, 2: 90}), A, B)
        assert s["matched_games"] == 1 and s["apart"]["toi_seconds"] == 400
        assert s["exclusions"] == {"missing_shifts": 0, "incomplete_shifts": 0, "player_out": 1, "other_club": 0}

    def test_a_game_without_shifts_is_excluded_and_counted(self):
        out = splits([extract(GAME), extract(None)])
        s = split_of(out, A, B)
        assert s["exclusions"]["missing_shifts"] == 1 and s["matched_games"] == 1
        assert out[A]["games"] == {"dressed": 2, "missing_shifts": 1, "incomplete_shifts": 0}

    @pytest.mark.parametrize("stints,attempts", [
        (GAME, 100),          # the chart holds 79 of 100 attempts
        (GAME[:2], 76),       # nothing in the third period
        (GAME, None),         # no play-by-play count to check against
    ])
    def test_an_incomplete_or_unverifiable_chart_is_excluded(self, stints, attempts):
        out = splits([extract(GAME), extract(stints)], {1: GAME_ATTEMPTS, 2: attempts})
        assert split_of(out, A, B)["exclusions"]["incomplete_shifts"] == 1
        assert split_of(out, A, B)["together"]["toi_seconds"] == 600  # only the good game

    @pytest.mark.parametrize("bad", [
        {"home": [A, A, 3, 4, 5]},         # a duplicated shift row: really four skaters
        {"home": [A, B, 3, 4]},            # four skaters
        {"home": [A, B, 3, 4, 21]},        # a skater from the other club
        {"home": [A, B, 3, 4, 99]},        # nobody on either roster
        {"seconds": 0, "end": 0},          # no length
        {"seconds": 900},                  # a length its clock doesn't support
    ])
    def test_a_stint_that_is_not_five_on_five_never_counts(self, bad):
        club_of = {p: "PIT" for p in range(1, 7)} | {p: "WSH" for p in AWAY}
        broken = {**stint(HOME, 0, 600, 1, 2.0, 1.0, 25, 15), **bad}
        assert dna.usable_stints([broken, *GAME[1:]], club_of, GAME_ATTEMPTS) == ([], "incomplete_shifts")
        valid, problem = dna.usable_stints([{**broken, "home_shots": 0, "away_shots": 0}, *GAME], club_of, GAME_ATTEMPTS)
        assert problem is None and valid == GAME

    def test_a_small_sample_is_suppressed_and_counted(self):
        thin = [stint(HOME, 0, 600, 1, 2.0, 1.0, 25, 15), stint(HOME_WITHOUT_A, 0, 400, 2, 1.0, 1.5, 14, 20), GAME[2]]
        out = splits([extract(thin)], {1: 77})  # 34 attempts apart: one short
        assert split_of(out, A, B) is None and out[A]["below_sample"] > 0

    def test_no_expected_goals_is_not_a_zero_share(self):
        blank = [stint(HOME, 0, 600, 1, 0.0, 0.0, 25, 15), *GAME[1:]]
        assert split_of(splits([extract(blank)]), A, B) is None

    def test_a_traded_pair_is_split_by_club(self):
        # B plays with A in Pittsburgh, then without him in Boston.
        moved = extract([stint([B, 31, 32, 33, 34], 0, 600, p, 1.0, 1.0, 20, 20) for p in (1, 2, 3)],
                        home="BOS", home_ids=(B, 31, 32, 33, 34))
        out = splits([extract(GAME), moved], {1: GAME_ATTEMPTS, 2: 120})
        s = split_of(out, A, B)
        assert s["team_abbrev"] == "PIT" and s["matched_games"] == 1
        assert s["exclusions"]["other_club"] == 1 and s["exclusions"]["player_out"] == 0
        assert all(x["teammate_id"] not in (31, 32) for x in out[A]["splits"])

    def test_opponents_are_never_linemates(self):
        assert all(s["teammate_id"] < 20 for s in splits([extract(GAME)])[A]["splits"])

    def test_no_games(self):
        assert splits([]) == {}


MODEL = xm.load_model()


def one_shot(**fields):
    game = feed([attempt(3, "goal", scoringPlayerId=42, **fields.pop("details", {}))])
    game["rosterSpots"][0].update(teamId=1, positionCode="L")
    game["plays"][0].update(fields)
    return game


class TestShots:
    def test_the_shooter_always_attacks_the_same_net(self):
        # Player 42 is a visitor. Raw (71, -12) with the home net on the right: he's attacking right already.
        [shot] = dna.game_shots(one_shot(), MODEL)
        assert (shot["x"], shot["y"]) == (71, -12)
        # The same spot from his point of view after the teams change ends.
        [turned] = dna.game_shots(one_shot(homeTeamDefendingSide="left", details={"xCoord": -71, "yCoord": 12}), MODEL)
        assert (turned["x"], turned["y"]) == (71, -12)
        assert shot["team_abbrev"] == "NJD" and shot["opponent"] == "BUF" and shot["event"] == "goal"

    def test_agrees_with_game_centers_shot_map(self, client, monkeypatch):
        game = one_shot()
        monkeypatch.setattr(api, "game_play_by_play", lambda game_id: game)
        [mapped] = client.get("/games/7/shot-map").json()["shots"]
        [mine] = dna.game_shots(game, MODEL)
        # Game Center has the visitors attacking left, so a visitor's shot is the same point turned around.
        assert (mine["x"], mine["y"]) == (-mapped["x"], -mapped["y"])
        assert mine["xg"] == pytest.approx(mapped["xg"], abs=1e-5)

    @pytest.mark.parametrize("fields", [
        {"homeTeamDefendingSide": None}, {"details": {"yCoord": 90}},
    ])
    def test_an_unusable_location_is_counted_but_never_placed(self, fields):
        [shot] = dna.game_shots(one_shot(**fields), MODEL)
        assert shot["x"] is None and shot["y"] is None

    def test_unlocated_attempt_stays_paired_and_does_not_borrow_adjacent_xg(self):
        game = feed([attempt(1, xCoord=None, scoringPlayerId=42), attempt(2, xCoord=71, scoringPlayerId=42)])
        shots = dna.game_shots(game, MODEL)
        assert len(shots) == 2
        assert shots[0]["shot_number"] == 0 and shots[0]["x"] is None and shots[0]["y"] is None and shots[0]["xg"] is None
        assert shots[1]["shot_number"] == 1 and shots[1]["x"] == 71 and shots[1]["xg"] is not None

    @pytest.mark.parametrize("fields", [
        {"situationCode": "1541"}, {"situationCode": None}, {"typeDescKey": "blocked-shot"},
        {"periodDescriptor": {"number": 5, "periodType": "SO"}}, {"details": {"xCoord": None}},
    ])
    def test_only_located_unblocked_five_on_five_attempts(self, fields):
        shots = dna.game_shots(one_shot(**fields), MODEL)
        if "details" in fields:
            assert len(shots) == 1 and shots[0]["x"] is None and shots[0]["xg"] is None
        else:
            assert shots == []

    def test_goalies_and_unknown_shooters_are_left_out(self):
        game = one_shot()
        game["rosterSpots"][0]["positionCode"] = "G"
        assert dna.game_shots(game, MODEL) == []
        game["rosterSpots"] = []
        assert dna.game_shots(game, MODEL) == []


class FakeDb:
    """Enough of a psycopg2 connection for ingest_player_dna."""

    def __init__(self, games=(), attempts=(), missing=()):
        self.games, self.attempts, self.missing = games, attempts, missing
        self.sql, self.inserted, self.commits = [], [], 0

    def cursor(self):
        return self

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def commit(self):
        self.commits += 1

    def execute(self, sql, params=None):
        self.sql.append((" ".join(sql.split()), params))

    def fetchall(self):
        sql = self.sql[-1][0]
        return self.attempts if "FROM team_game_5v5" in sql else self.games if "FROM war_v2_games" in sql else self.missing


@pytest.fixture
def inserts(monkeypatch):
    monkeypatch.setattr(ingest.psycopg2.extras, "execute_values", lambda cur, sql, rows: cur.inserted.append((sql, rows)))


class TestIngest:
    def test_rebuilds_the_seasons_splits_from_the_stored_stints(self, inserts):
        blob = memoryview(gzip.compress(json.dumps(extract(GAME)).encode()))  # as psycopg2 returns BYTEA
        db = FakeDb(games=[(1, date(2026, 10, 1), blob)], attempts=[(1, GAME_ATTEMPTS)])
        assert ingest.update_linemates(db, SEASON) == 11
        assert db.sql[-1] == ("DELETE FROM player_linemates WHERE season_id = %s", (SEASON,))
        [(sql, rows)] = db.inserted
        assert "INSERT INTO player_linemates" in sql and all(r[0] == SEASON for r in rows)
        stored = {pid: json.loads(payload) for _, pid, payload in rows}
        assert split_of(stored, A, B)["together"]["toi_seconds"] == 600

    def test_an_empty_season_keeps_what_is_stored(self, inserts):
        db = FakeDb()
        assert ingest.update_linemates(db, SEASON) == 0
        assert db.inserted == [] and not any("DELETE" in sql for sql, _ in db.sql)

    def test_stores_each_missing_games_shots_as_it_lands(self, inserts):
        db = FakeDb(missing=[(7, date(2026, 10, 2)), (6, date(2026, 10, 1))])
        assert ingest.update_shots(db, SEASON, limit=0, get=lambda url: one_shot(), model=MODEL, pause=0) == 2
        assert db.sql[0][1] == (SEASON, None)  # 0 means no limit
        assert db.commits == 2
        sql, [row] = db.inserted[0]
        assert "INSERT INTO player_shots_5v5" in sql and row[:3] == (7, SEASON, date(2026, 10, 2))
        assert len(row) == 4 + len(ingest.SHOT_COLUMNS)

    def test_a_bad_game_is_skipped_and_an_outage_stops_the_run(self, inserts):
        asked = []

        def get(url):
            asked.append(url)
            if len(asked) == 1:
                return {"plays": [{}]}  # no teams: unreadable
            raise requests.ConnectionError("down")

        db = FakeDb(missing=[(g, date(2026, 10, 1)) for g in range(10)])
        assert ingest.update_shots(db, SEASON, get=get, model=MODEL, pause=0) == 0
        assert len(asked) == 1 + ingest.MAX_FAILURES_IN_A_ROW and db.inserted == []


def shot_row(number, x="71.00", y="-12.00", event="shot-on-goal", game_id=7):
    return {"game_id": game_id, "shot_number": number, "game_date": date(2026, 10, 2), "team_abbrev": "PIT", "opponent": "WSH",
            "period": 1, "time_in_period": "01:03", "event": event, "shot_type": "snap",
            "x": Decimal(x) if x else None, "y": Decimal(y) if y else None, "xg": Decimal("0.12500")}


class TestEndpoint:
    def stub(self, db_router, linemates=(), shots=(), games=0):
        db_router.when("max(season_id) as season_id from standings_snapshots", {"season_id": SEASON})
        db_router.when("from player_linemates", list(linemates))
        db_router.when("from player_shots_5v5", list(shots))
        db_router.when("from player_game_5v5", [{"games": games}])

    def test_serves_the_stored_split_and_shots_for_the_latest_season(self, client, db_router):
        self.stub(db_router, [{"payload": splits([extract(GAME)])[A]}],
                  [shot_row(1), shot_row(2, event="goal"), shot_row(3, x=None, y=None)], games=2)
        body = client.get(f"/players/{A}/dna").json()
        assert (body["player_id"], body["season_id"]) == (A, SEASON)
        mates = body["linemates"]
        assert mates["available"] and mates["reason"] is None and mates["rules"]["min_attempts"] == dna.MIN_ATTEMPTS
        s = split_of({A: mates}, A, B)
        assert s["together"]["xg_share"] == player_impact.xg_share(s["together"]["xgf"], s["together"]["xga"])
        shots = body["shots"]
        assert (shots["attempts"], shots["goals"], shots["unlocated"], shots["xg"]) == (3, 1, 1, 0.375)
        assert (shots["games_stored"], shots["games_with_shots"]) == (1, 2)  # one game still to fill in, and it says so
        assert [x["goal"] for x in shots["shots"]] == [False, True]
        assert shots["shots"][0]["distance"] == 21.6 and shots["shots"][0]["game_date"] == "2026-10-02"
        assert db_router.calls[1][1] == (SEASON, A)

    def test_says_why_when_there_is_nothing(self, client, db_router):
        self.stub(db_router, games=3)
        body = client.get(f"/players/{A}/dna?season={SEASON}").json()
        assert (body["linemates"]["available"], body["linemates"]["reason"]) == (False, "not_stored")
        assert (body["shots"]["available"], body["shots"]["reason"]) == (False, "not_stored")

    def test_reasons(self):
        only_missing = splits([extract(None)])[A]
        assert dna.serve_linemates(only_missing)["reason"] == "no_usable_shifts"
        thin = splits([extract([GAME[0], stint(HOME_WITHOUT_A, 0, 9, 2), stint(HOME, 0, 9, 3)])], {1: 40})[A]
        assert dna.serve_linemates(thin)["reason"] == "small_sample"
        assert dna.serve_shots([], 0)["reason"] == "no_attempts"
        assert dna.serve_shots([shot_row(1, x=None, y=None)], 1)["reason"] == "no_locations"

    def test_tables_not_created_yet(self, client, db_router):
        def missing(_params):
            raise psycopg2.errors.UndefinedTable("no such table")
        for table in ("player_linemates", "player_shots_5v5", "player_game_5v5"):
            db_router.when(f"from {table}", missing)
        response = client.get(f"/players/{A}/dna?season={SEASON}")
        assert response.status_code == 200 and response.json()["linemates"]["reason"] == "not_stored"

    def test_rows_or_none_rolls_back_aborted_transaction(self):
        class Connection:
            def __init__(self): self.rollbacks = 0
            def rollback(self): self.rollbacks += 1
        class Cursor:
            def __init__(self): self.connection = Connection(); self.failed = False
            def execute(self, sql, params):
                if not self.failed:
                    self.failed = True
                    raise psycopg2.errors.UndefinedTable("missing")
                if self.connection.rollbacks == 0:
                    raise psycopg2.errors.InFailedSqlTransaction("aborted")
            def fetchall(self): return []
        cur = Cursor()
        assert api._rows_or_none(cur, "SELECT * FROM absent", ()) is None
        assert api._rows_or_none(cur, "SELECT * FROM present", ()) == []
        assert cur.connection.rollbacks == 1

    def test_database_failure_is_unavailable(self, client, db_router):
        def fail(_params):
            raise psycopg2.OperationalError("down")
        db_router.when("from standings_snapshots", fail)
        assert client.get(f"/players/{A}/dna").status_code == 503
        assert client.get("/players/0/dna").status_code == 422

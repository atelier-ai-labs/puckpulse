"""PP-023 player impact: the calculations (player_impact.py) and GET /players/impact."""

from datetime import datetime

import psycopg2
import pytest

import player_impact as pi

SEASON = 20262027


def skater(pid, team="PIT", pos="C", toi=36000, xgf=10.0, xga=10.0, ixg=3.0, season=SEASON, **extra):
    return {
        "player_id": pid, "first_name": "P", "last_name": str(pid), "team_abbrev": team, "position_code": pos,
        "season_id": season, "games_played": 30, "icetime_seconds": toi, "xgoals_for": xgf, "xgoals_against": xga,
        "individual_xgoals": ixg, "updated_at": datetime(2026, 12, 21, 9, 30), **extra,
    }


def league(n=24, team="PIT", pos="C"):
    """n forwards on other teams with distinct shares (40 + i) and ixG/60 (0.1 * i), all well over the floor."""
    return [skater(1000 + i, team=f"T{i % 8}", pos=pos, xgf=40 + i, xga=60 - i, ixg=i, toi=36000) for i in range(n)]


def by_id(result, pid):
    return next(p for p in result["players"] if p["player_id"] == pid)


class TestFormulas:
    def test_xg_share_and_ixg60(self):
        assert pi.xg_share(30, 10) == 75.0
        assert pi.ixg_per_60(2.5, 3600 * 5) == 0.5

    def test_zero_or_missing_denominators_are_unavailable_not_zero(self):
        assert pi.ixg_per_60(1.0, 0) is None
        assert pi.ixg_per_60(1.0, None) is None
        assert pi.ixg_per_60(None, 3600) is None
        assert pi.xg_share(0, 0) is None
        assert pi.xg_share(None, 4) is None

    def test_reconciles_from_unrounded_totals(self):
        # 10.333 / (10.333 + 9.667) is 51.665%. Rounding the totals first (10.3, 9.7) would give 51.5%.
        share = pi.xg_share(10.333, 9.667)
        assert share == pytest.approx(51.665, abs=1e-9)
        assert round(share, 1) == 51.7
        # ixG/60 from the season's seconds, not rounded minutes: 3.333 in 22,222 s = 0.53995..., not 3.333/370*60.
        assert pi.ixg_per_60(3.333, 22222) == pytest.approx(3.333 * 3600 / 22222, abs=1e-12)

    def test_decimal_totals_from_postgres(self):
        from decimal import Decimal
        assert pi.xg_share(Decimal("12.500"), Decimal("12.500")) == 50.0

    def test_percentile_counts_ties_as_half(self):
        assert pi.percentile(5, [1, 5, 5, 9]) == pytest.approx(100 * (1 + 0.5 * 2) / 4)
        assert pi.percentile(None, [1, 2]) is None
        assert pi.percentile(1, []) is None

    def test_rank_shares_ties(self):
        assert pi.rank(7, [9, 7, 7, 3]) == (2, True)
        assert pi.rank(3, [9, 7, 7, 3]) == (4, False)
        assert pi.rank(9, [9, 7, 7, 3]) == (1, False)

    def test_floor_is_a_third_of_the_upper_median_of_skaters_with_time(self):
        assert pi.qualification_floor([0, None, 300, 600, 900, 1200]) == 900 / 3
        assert pi.qualification_floor([]) == 0


class TestBuild:
    def test_unknown_position_and_absent_club_are_not_peer_groups(self):
        data = pi.build([skater(1, pos=None)] + [skater(i, team=None) for i in range(2, 6)], SEASON)
        assert data["excluded"]["unknown_position"] == 1
        assert len(data["players"]) == 4
        assert all(p["metrics"]["xg_share"]["team_rank"] is None for p in data["players"])

    def test_ranks_against_position_league_and_team_peers(self):
        rows = league() + [
            skater(1, xgf=55, xga=45, ixg=2.0),
            skater(2, xgf=60, xga=40, ixg=8.0),
            skater(3, xgf=50, xga=50, ixg=5.0),
            skater(4, pos="D", xgf=70, xga=30, ixg=1.0),  # a defenseman: never in the forwards' pools
        ]
        out = pi.build(rows, SEASON)
        p = by_id(out, 1)
        share = p["metrics"]["xg_share"]
        assert share["value"] == 55.0
        assert share["league_peers"] == 27  # 24 league forwards + three PIT forwards
        assert share["league_percentile"] == pi.percentile(55.0, [40 + i for i in range(24)] + [55, 60, 50])
        assert (share["team_rank"], share["team_peers"], share["team_tied"]) == (2, 3, False)
        assert p["metrics"]["ixg60"]["team_rank"] == 3
        assert out["groups"]["F"] == {"label": "forwards", "players": 27, "qualified": 27}
        assert out["groups"]["D"]["players"] == 1
        # One defenseman is below MIN_LEAGUE_PEERS and MIN_TEAM_PEERS: values kept, ranks suppressed.
        d = by_id(out, 4)["metrics"]["xg_share"]
        assert d["value"] == 70.0 and d["league_percentile"] is None and d["team_rank"] is None

    def test_ties_share_a_team_rank_and_count_half_in_the_league(self):
        rows = league() + [skater(1, xgf=50, xga=50), skater(2, xgf=50, xga=50), skater(3, xgf=40, xga=60)]
        out = pi.build(rows, SEASON)
        for pid in (1, 2):
            m = by_id(out, pid)["metrics"]["xg_share"]
            assert (m["team_rank"], m["team_tied"]) == (1, True)
        assert by_id(out, 3)["metrics"]["xg_share"]["team_rank"] == 3
        assert by_id(out, 1)["metrics"]["xg_share"]["league_percentile"] == by_id(out, 2)["metrics"]["xg_share"]["league_percentile"]

    def test_zero_minutes_keeps_the_row_without_a_rate_or_rank(self):
        out = pi.build(league() + [skater(1, toi=0, ixg=0.4)], SEASON)
        p = by_id(out, 1)
        assert p["sample"] == "no_minutes" and not p["qualified"]
        assert p["metrics"]["ixg60"]["value"] is None
        assert p["metrics"]["ixg60"]["league_percentile"] is None
        assert p["metrics"]["xg_share"]["team_rank"] is None
        # He doesn't count toward anyone's peer group.
        assert by_id(out, 1000)["metrics"]["xg_share"]["league_peers"] == 24

    def test_insufficient_sample_retains_values_and_suppresses_ranks(self):
        out = pi.build(league() + [skater(1, toi=3000, xgf=9, xga=1, ixg=2)], SEASON)
        p = by_id(out, 1)
        assert out["rules"]["floor_seconds"] == pytest.approx(36000 / 3)
        assert p["sample"] == "low_minutes" and not p["qualified"]
        assert p["metrics"]["xg_share"]["value"] == 90.0
        assert p["metrics"]["ixg60"]["value"] == pytest.approx(2 * 3600 / 3000)
        assert p["metrics"]["xg_share"]["league_percentile"] is None and p["metrics"]["xg_share"]["team_rank"] is None
        assert by_id(out, 1000)["metrics"]["xg_share"]["league_peers"] == 24

    def test_too_few_league_peers_suppresses_the_percentile(self):
        out = pi.build(league(n=pi.MIN_LEAGUE_PEERS - 1), SEASON)
        assert all(p["metrics"]["xg_share"]["league_percentile"] is None for p in out["players"])
        out = pi.build(league(n=pi.MIN_LEAGUE_PEERS), SEASON)
        assert all(p["metrics"]["xg_share"]["league_percentile"] is not None for p in out["players"])

    def test_mismatched_seasons_are_never_mixed_in(self):
        rows = league() + [skater(1, season=SEASON - 10001, toi=90000, xgf=99, xga=1)]
        out = pi.build(rows, SEASON)
        assert out["excluded"]["other_season"] == 1
        assert all(p["player_id"] != 1 for p in out["players"])
        assert all(p["season_id"] == SEASON for p in out["players"])
        # The other season's big ice time doesn't move this season's floor.
        assert out["rules"]["floor_seconds"] == pytest.approx(36000 / 3)

    def test_goalies_are_left_out(self):
        out = pi.build(league() + [skater(1, pos="G")], SEASON)
        assert out["excluded"]["goalies"] == 1
        assert all(p["player_id"] != 1 for p in out["players"])

    def test_known_totals_reconcile(self):
        rows = league() + [skater(1, toi=0), skater(2, toi=1000), skater(3, season=SEASON - 10001), skater(4, pos="G")]
        out = pi.build(rows, SEASON)
        groups = out["groups"]
        assert groups["F"]["players"] + groups["D"]["players"] + sum(out["excluded"].values()) == len(rows)
        assert groups["F"]["qualified"] == sum(p["qualified"] for p in out["players"])
        # Every value is the formula applied to the totals served beside it, unrounded.
        for p in out["players"]:
            assert p["metrics"]["xg_share"]["value"] == pi.xg_share(p["xgf"], p["xga"])
            assert p["metrics"]["ixg60"]["value"] == pi.ixg_per_60(p["ixg"], p["toi_seconds"])

    def test_empty(self):
        out = pi.build([], SEASON)
        assert out["players"] == [] and out["as_of"] is None and out["rules"]["floor_seconds"] == 0

    def test_qualified_first_then_best_share(self):
        out = pi.build(league() + [skater(1, toi=100, xgf=99, xga=1)], SEASON)
        assert out["players"][0]["player_id"] == 1023
        assert out["players"][-1]["player_id"] == 1


class TestEndpoint:
    def test_serves_the_build_for_the_latest_season(self, client, db_router):
        db_router.when("max(season_id) as season_id from standings_snapshots", {"season_id": SEASON})
        db_router.when("from player_advanced_stats a join players p", league() + [skater(1)])
        response = client.get("/players/impact")
        assert response.status_code == 200
        body = response.json()
        assert body["season_id"] == SEASON
        assert body["as_of"] == "2026-12-21T09:30:00"
        assert len(body["players"]) == 25
        assert by_id(body, 1)["metrics"]["xg_share"]["value"] == 50.0
        assert db_router.calls[-1][1] == (SEASON,)

    def test_requested_season_is_passed_through(self, client, db_router):
        db_router.when("from player_advanced_stats a join players p", [])
        body = client.get(f"/players/impact?season={SEASON - 10001}").json()
        assert body["season_id"] == SEASON - 10001 and body["players"] == []
        assert db_router.calls[-1][1] == (SEASON - 10001,)

    def test_no_standings_season_is_empty(self, client, db_router):
        db_router.when("max(season_id) as season_id from standings_snapshots", {"season_id": None})
        body = client.get("/players/impact").json()
        assert body["players"] == [] and body["season_id"] is None

    def test_database_failure_is_unavailable(self, client, db_router):
        def fail(_params):
            raise psycopg2.OperationalError("down")
        db_router.when("max(season_id) as season_id from standings_snapshots", fail)
        response = client.get("/players/impact")
        assert response.status_code == 503
        assert response.json()["detail"] == "Player impact numbers are unavailable right now."

    def test_not_taken_for_a_player_id(self, client, db_router):
        db_router.when("max(season_id) as season_id from standings_snapshots", {"season_id": SEASON})
        db_router.when("from player_advanced_stats a join players p", [])
        assert client.get("/players/impact").status_code == 200

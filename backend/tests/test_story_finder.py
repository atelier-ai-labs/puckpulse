"""story_finder: which season oddities become stories, and which don't have enough behind them."""

from datetime import date, timedelta

import psycopg2
import pytest

import post_drafts as pd
import story_finder as sf

DAY, SEASON = date(2026, 12, 26), 20262027


class Cursor:
    """Answers by the table a query reads; an exception as an answer is raised."""

    def __init__(self, shots=(), results=(), linemates=(), played=("PIT",)):
        self.tables = {"FROM player_shots_5v5 s JOIN": shots, "ROW_NUMBER()": results, "FROM player_linemates": linemates,
                       "SELECT team_abbrev FROM team_game_xg": [{"team_abbrev": t} for t in played]}
        self.sql, self.rows = [], []

    def execute(self, sql, params=None):
        self.sql.append(sql)
        self.rows = next((rows for text, rows in self.tables.items() if text in sql), [])
        if isinstance(self.rows, Exception):
            raise self.rows

    def fetchall(self):
        return list(self.rows)


def shooter(goals, xg, pid=1):
    # 80 equal shots, so the spread is xg * (1 - xg / 80)
    return {"player_id": pid, "first_name": "Ville", "last_name": "Koivunen", "attempts": 80, "goals": goals, "xg": xg,
            "spread": xg * (1 - xg / 80), "team": "PIT"}


def test_a_finisher_is_compared_with_chance():
    cold, = sf.finishing_stories(Cursor(shots=[shooter(1, 8.0)]), SEASON, DAY)
    hot, = sf.finishing_stories(Cursor(shots=[shooter(15, 8.0)]), SEASON, DAY)
    assert (cold["id"], hot["id"]) == ("cold-1", "hot-1")
    assert cold["facts"]["goals_5_on_5"] == 1 and cold["facts"]["expected_goals_5_on_5"] == 8.0
    assert sf.finishing_stories(Cursor(shots=[shooter(5, 8.0)]), SEASON, DAY) == []  # 3 short: ordinary bad luck


def test_small_samples_and_missing_games_never_reach_the_agent():
    cur = Cursor()
    sf.finishing_stories(cur, SEASON, DAY)
    sql = cur.sql[0]
    assert "HAVING COUNT(*) >= %(attempts)s" in sql and "COUNT(*) = COUNT(s.xg)" in sql and "FROM gaps" in sql


def stretch(wins, xgf, xga, team="PIT", games=sf.TEAM_GAMES, last=DAY):
    return [{"team_abbrev": team, "game_date": last - timedelta(days=2 * i), "xg_for": xgf, "xg_against": xga, "won": i < wins}
            for i in range(games)]


def test_a_team_story_needs_the_record_and_the_play_to_disagree():
    find = lambda rows: [s["id"] for s in sf.results_stories(Cursor(results=rows), SEASON, DAY)]  # noqa: E731
    assert find(stretch(7, 2.4, 3.0)) == ["outplayed-PIT"]
    assert find(stretch(3, 3.0, 2.4)) == ["unrewarded-PIT"]
    assert find(stretch(7, 3.0, 2.4)) == [] and find(stretch(3, 2.4, 3.0)) == []  # deserved
    assert find(stretch(7, 2.9, 3.0)) == []  # close to even


def test_a_team_story_needs_every_game_and_one_last_night():
    find = lambda rows: sf.results_stories(Cursor(results=rows), SEASON, DAY)  # noqa: E731
    assert find(stretch(7, 2.4, 3.0, games=sf.TEAM_GAMES - 1)) == []
    assert find(stretch(7, 2.4, 3.0, last=DAY - timedelta(days=1))) == []
    ungraded = stretch(7, 2.4, 3.0)
    ungraded[4]["won"] = None
    assert find(ungraded) == []


def mates(a_apart, b_apart, together=60.0, minutes=250, apart_minutes=300):
    """Players 1 and 2: each one's payload holds the other's share with and without him."""
    def row(player, mate, name, apart):
        half = lambda m, share: {"toi_seconds": m * 60, "xg_share": share}  # noqa: E731
        return {"player_id": player, "payload": {"splits": [{"teammate_id": mate, "teammate_name": name, "team_abbrev": "PIT",
                "together": half(minutes, together), "apart": half(apart_minutes, apart)}]}}
    return [row(1, 2, "Bryan Rust", b_apart), row(2, 1, "Sidney Crosby", a_apart)]


def test_a_pair_has_to_help_both_ways():
    pair, = sf.pair_stories(Cursor(linemates=mates(48.0, 50.0)), SEASON, DAY)
    assert pair["id"] == "pair-1x2" and pair["path"] == "/players/1"
    assert pair["facts"]["share_apart_pct"] == {"Sidney Crosby": 48, "Bryan Rust": 50}  # each beside his own number
    assert pair["facts"]["share_of_expected_goals_together_pct"] == 60 and pair["facts"]["minutes_together"] == 250
    assert sf.pair_stories(Cursor(linemates=mates(59.0, 45.0)), SEASON, DAY) == []  # one carries the other


@pytest.mark.parametrize("kwargs", [{"minutes": 150}, {"apart_minutes": 60}])
def test_a_pair_needs_minutes_together_and_apart(kwargs):
    assert sf.pair_stories(Cursor(linemates=mates(48.0, 50.0, **kwargs)), SEASON, DAY) == []


def test_a_pair_that_didnt_play_waits():
    assert sf.pair_stories(Cursor(linemates=mates(48.0, 50.0), played=("NYR",)), SEASON, DAY) == []


def test_find_takes_the_strongest_of_each_kind_and_skips_told_ones():
    cur = Cursor(shots=[shooter(1, 8.0, pid=1), shooter(0, 9.0, pid=2), shooter(16, 8.0, pid=3)])
    assert [s["id"] for s in sf.find(cur, SEASON, DAY)] == ["cold-2", "hot-3"]
    assert [s["id"] for s in sf.find(cur, SEASON, DAY, skip={"cold-2", "hot-3"})] == ["cold-1"]


def test_tables_that_arent_there_yet_only_cost_their_own_stories():
    cur = Cursor(shots=psycopg2.errors.UndefinedTable("no table"), linemates=psycopg2.errors.UndefinedTable("no table"),
                 results=stretch(7, 2.4, 3.0))
    assert [s["id"] for s in sf.find(cur, SEASON, DAY)] == ["outplayed-PIT"]
    assert cur.sql.count("ROLLBACK TO SAVEPOINT finder") == 2


def drafted(days_ago, story, kinds):
    return {"day": DAY - timedelta(days=days_ago), "story": story, "candidates": [{"id": i, "kind": k} for i, k in kinds.items()]}


SWING, UPSET = {"id": "swing", "kind": "Swing of the Night: x"}, {"id": "upset-9", "kind": "Upset: x"}
NIGHT = {"swing": "Swing of the Night: y", "upset-1": "Upset: y"}


def test_a_kind_drafted_twice_running_sits_one_out():
    twice = [drafted(1, "swing", NIGHT), drafted(2, "swing", NIGHT)]
    assert pd.rested([SWING, UPSET], twice) == [UPSET]
    assert pd.rested([SWING], twice) == [SWING]  # better a third swing than no post
    assert pd.rested([SWING, UPSET], [drafted(1, "upset-1", NIGHT), *twice]) == [SWING, UPSET]
    assert pd.rested([SWING, UPSET], twice[:1]) == [SWING, UPSET]


def test_season_stories_arent_told_or_offered_again_too_soon(monkeypatch):
    seen = {}
    monkeypatch.setattr(sf, "find", lambda cur, season, day, skip: seen.update(season=season, skip=skip) or [])
    pd.season_stories(None, DAY, [drafted(3, "swing", {**NIGHT, "cold-1": "Cold finisher: x"}),
                                  drafted(10, "hot-2", {**NIGHT, "hot-2": "Hot finisher: x", "cold-3": "Cold finisher: x"})])
    assert seen["season"] == SEASON
    assert {"cold-1", "hot-2"} <= seen["skip"] and "cold-3" not in seen["skip"]


def test_season_stories_favor_kinds_not_told_lately_and_fit_the_agents_limit(monkeypatch):
    kinds = ["Cold finisher: x", "Hot finisher: x", "Winning anyway: x", "Losing anyway: x", "Better together: x"]
    monkeypatch.setattr(sf, "find", lambda *a: [{"id": f"x-{i}", "kind": k, "path": f"/p/{i}", "facts": {}}
                                                for i, k in enumerate(kinds)])
    stories = pd.season_stories(None, DAY, [drafted(8, "cold-1", {"cold-1": "Cold finisher: x"})])
    assert [s["id"] for s in stories] == ["x-1", "x-2", "x-3", "x-4"]
    assert stories[0]["link"] == "https://puckpulse.io/p/1" and stories[0]["image"] is None
    assert len(stories) + pd.MAX_MOVERS + 2 <= 8  # PostRequest.candidates in intelligence/app/main.py

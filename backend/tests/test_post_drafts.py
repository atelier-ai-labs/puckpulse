"""post_drafts: last night's candidate stories, and storing the agent's pick."""

import json
from datetime import date

import pytest
import requests

import post_drafts as pd

DAY = date(2026, 10, 27)
SWING = {"payload": {"games": 11, "game": {"id": 2026020188, "away": "CBJ", "home": "PHI", "away_score": 4, "home_score": 3,
                                           "last_period": "OT"},
                     "goal": {"team": "PHI", "scorer": "J. Drysdale", "effect": "ties it", "when": "0:11 left in the 3rd",
                              "before": 0.0145, "after": 0.5027}}}
GAMES = [
    {"game_id": 2026020197, "away_abbrev": "VAN", "home_abbrev": "ANA", "home_win_prob": 0.656, "away_score": 6, "home_score": 5,
     "ended": "OT", "home_won": False},
    {"game_id": 2026020196, "away_abbrev": "OTT", "home_abbrev": "VGK", "home_win_prob": 0.567, "away_score": 1, "home_score": 4,
     "ended": "REG", "home_won": True},
]
MOVERS = [{"team_abbrev": "OTT", "before": 0.5901, "after": 0.4835}, {"team_abbrev": "BOS", "before": 0.7726, "after": 0.7424}]
STANDINGS = [{"points": 14, "games_played": 12, "division_sequence": 5, "wildcard_sequence": 3}]


class Cursor:
    def __init__(self, swing=SWING, games=GAMES, movers=MOVERS, drafts=(), actions=(), standings=STANDINGS):
        self.answers = {"swing_of_the_night": [swing] if swing else [], "game_predictions": games, "playoff_odds": movers,
                        "post_drafts": list(drafts), "post_actions": list(actions), "standings_snapshots": list(standings)}
        self.sql, self.rows = [], []

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def execute(self, sql, params=None):
        self.sql.append((sql, params))
        if "MIN(day)" in sql:
            days = [a["day"] for a in self.answers["post_actions"]]
            self.rows = [{"first": min(days) if days else None}]
            return
        self.rows = next((rows for table, rows in self.answers.items() if f"FROM {table}" in sql), [])

    def fetchone(self):
        return self.rows[0] if self.rows else None

    def fetchall(self):
        return self.rows


class Conn:
    def __init__(self, cur):
        self.cur, self.commits = cur, 0

    def cursor(self, **kwargs):
        return self.cur

    def commit(self):
        self.commits += 1


@pytest.fixture(autouse=True)
def no_network(monkeypatch):
    """Odds stories ask the NHL who played; unless a test says otherwise, it can't be reached."""
    def get(*args, **kwargs):
        raise requests.ConnectionError("no network in tests")
    monkeypatch.setattr(pd.requests, "get", get)


def test_candidates_link_to_pages_the_site_has():
    stories = pd.candidates(Cursor(), DAY)
    assert [s["id"] for s in stories] == ["swing", "upset-2026020197", "odds-OTT"]  # BOS moved 3 points: too small
    swing, upset, odds = stories
    assert swing["link"] == "https://puckpulse.io/s/2026-10-27" and swing["image"].endswith("/og/swing/2026-10-27.png")
    assert swing["facts"]["result"] == {"winner": "CBJ", "loser": "PHI", "score": "4-3 (OT)"}
    assert (swing["facts"]["team_win_chance_before_pct"], swing["facts"]["team_win_chance_after_pct"]) == (1, 50)
    assert upset["link"] == "https://puckpulse.io/g/2026020197" and upset["facts"]["winner_pregame_win_chance_pct"] == 34
    assert upset["facts"]["result"] == {"winner": "VAN", "loser": "ANA", "score": "6-5 (OT)"}
    assert odds["link"] == "https://puckpulse.io/t/OTT" and odds["facts"]["playoff_odds_after_pct"] == 48


def test_no_upset_when_every_winner_was_likely():
    assert pd.upset_story(Cursor(games=GAMES[1:]), DAY) is None


class Response:
    def __init__(self, body):
        self.body = body

    def raise_for_status(self):
        pass

    def json(self):
        return self.body


def test_the_agents_pick_is_stored(monkeypatch):
    monkeypatch.setattr(pd, "INTELLIGENCE_URL", "https://intel.test")
    monkeypatch.setattr(pd, "DIGEST_TOKEN", "s3cret")
    sent = []

    def post(url, json, headers, timeout):
        assert timeout == pd.TIMEOUT and pd.TIMEOUT < 240  # the AI service's ingress gives up at 240 s
        sent.append((url, json, headers))
        return Response({"pick": "upset-2026020197", "x_text": "VAN won 6-5 in OT with a 34% chance.",
                         "reddit_title": "VAN steals one in Anaheim", "model": "Groq", "problems": [], "tools": []})

    cur = Cursor()
    assert pd.run(Conn(cur), DAY, post) == "upset-2026020197"
    url, body, headers = sent[0]
    assert url == "https://intel.test/posts/draft" and headers == {"X-Digest-Token": "s3cret"}
    assert body["date"] == "2026-10-27" and [c["id"] for c in body["candidates"]] == ["swing", "upset-2026020197", "odds-OTT"]
    assert "link" not in body["candidates"][0]  # the agent picks and writes; links and cards stay ours
    saved = next(p for s, p in cur.sql if "INSERT INTO post_drafts" in s)
    assert saved[:6] == (DAY, "upset-2026020197", "https://puckpulse.io/g/2026020197",
                         "https://nhl-dashboard-api.bravecoast-a5240643.westus2.azurecontainerapps.io/og/game/2026020197.png",
                         "VAN won 6-5 in OT with a 34% chance.", "VAN steals one in Anaheim")
    assert len(json.loads(saved[7])) == 3


def test_nothing_is_stored_without_a_passing_draft(monkeypatch):
    monkeypatch.setattr(pd, "INTELLIGENCE_URL", "https://intel.test")
    monkeypatch.setattr(pd, "DIGEST_TOKEN", "s3cret")
    for post in (lambda *a, **k: Response({"pick": None, "problems": ["These numbers aren't in the facts: 7."]}),
                 lambda *a, **k: (_ for _ in ()).throw(requests.ConnectionError("cold start")),
                 lambda *a, **k: Response({"pick": "made-up", "x_text": "x", "reddit_title": "r"})):
        cur = Cursor()
        assert pd.run(Conn(cur), DAY, post) is None
        assert not [s for s, _ in cur.sql if "INSERT INTO post_drafts" in s]


def test_a_night_without_games_drafts_nothing():
    cur = Cursor(swing=None, games=[], movers=[])
    assert pd.run(Conn(cur), DAY, lambda *a, **k: (_ for _ in ()).throw(AssertionError("asked"))) is None


def _drafted(day, story, text):
    candidates = [{"id": "swing", "kind": "Swing of the Night: the goal that moved..."},
                  {"id": "upset-1", "kind": "Upset: the night's least likely winner..."}]
    return {"day": day, "story": story, "x_text": text, "text": text, "candidates": candidates}


def test_history_says_what_the_owner_did_with_each_draft():
    drafts = [_drafted(date(2026, 10, 24), "swing", "Draft one."),
              _drafted(date(2026, 10, 25), "upset-1", "Draft  two."),
              _drafted(date(2026, 10, 26), "swing", "Draft three, too long.")]
    # The query keeps each day's latest X action (DISTINCT ON); the fake returns those.
    actions = [{"day": date(2026, 10, 25), "text": "Draft two."}, {"day": date(2026, 10, 26), "text": "Draft three."}]
    past = pd.history(Cursor(drafts=drafts, actions=actions), DAY)
    assert past == [
        {"day": "2026-10-24", "story": "Swing of the Night", "passed_over": ["Upset"], "draft": "Draft one.", "outcome": "skipped"},
        {"day": "2026-10-25", "story": "Upset", "passed_over": ["Swing of the Night"], "draft": "Draft  two.",
         "outcome": "as drafted"},  # only spacing differs
        {"day": "2026-10-26", "story": "Swing of the Night", "passed_over": ["Upset"], "draft": "Draft three, too long.",
         "outcome": "edited", "posted": "Draft three."},
    ]


def test_the_history_goes_to_the_agent(monkeypatch):
    monkeypatch.setattr(pd, "INTELLIGENCE_URL", "https://intel.test")
    monkeypatch.setattr(pd, "DIGEST_TOKEN", "s3cret")
    sent = []

    def post(url, json, headers, timeout):
        sent.append(json)
        return Response({"pick": None, "problems": []})

    actions = [{"day": date(2026, 10, 26), "text": "Posted."}]
    pd.run(Conn(Cursor(drafts=[_drafted(date(2026, 10, 26), "swing", "Draft.")], actions=actions)), DAY, post)
    assert [h["outcome"] for h in sent[0]["history"]] == ["edited"]


def test_no_history_before_anything_was_recorded():
    # The owner posted before recording existed; those days aren't skips.
    cur = Cursor(drafts=[_drafted(date(2026, 10, 24), "swing", "Draft.")])
    assert pd.history(cur, DAY) == []
    cur = Cursor(drafts=[_drafted(date(2026, 10, 26), "swing", "Draft.")], actions=[{"day": date(2026, 10, 25), "text": "x"}])
    pd.history(cur, DAY)
    assert next(p for s, p in cur.sql if "FROM post_drafts" in s)[0] == date(2026, 10, 25)  # starts at the first recorded day


def test_a_playoff_odds_move_says_where_the_team_really_sits():
    """2026-12-09: LAK 45% -> 50% was drafted as "Kings back in a playoff spot!" while they were outside the spots;
    the facts held only the odds."""
    [odds] = pd.mover_stories(Cursor(), DAY)
    assert odds["facts"]["in_playoff_spot_now"] is False and odds["facts"]["points"] == 14
    wild_card = [{"points": 20, "games_played": 12, "division_sequence": 4, "wildcard_sequence": 2}]
    assert pd.mover_stories(Cursor(standings=wild_card), DAY)[0]["facts"]["in_playoff_spot_now"] is True
    assert "in_playoff_spot_now" not in pd.mover_stories(Cursor(standings=[]), DAY)[0]["facts"]


def test_a_pass_is_remembered_and_isnt_a_draft(monkeypatch):
    monkeypatch.setattr(pd, "INTELLIGENCE_URL", "https://intel.test")
    monkeypatch.setattr(pd, "DIGEST_TOKEN", "s3cret")
    cur = Cursor()
    reply = Response({"pick": None, "passed": True, "why": "All routine.", "model": "Gemini", "problems": []})
    assert pd.run(Conn(cur), DAY, lambda *a, **k: reply) is None
    sql, saved = next((s, p) for s, p in cur.sql if "INSERT INTO post_passes" in s)
    assert saved[:3] == (DAY, "All routine.", "Gemini") and len(json.loads(saved[3])) == 3
    assert "WHERE NOT EXISTS (SELECT 1 FROM post_drafts" in sql  # a rerun never takes a draft away
    assert not [s for s, _ in cur.sql if "INSERT INTO post_drafts" in s]


def feed(*games, day=DAY):
    return lambda url, timeout: Response({"currentDate": day.isoformat(), "games": list(games)})


def game(away, home, score, state="OFF", ended="REG"):
    return {"gameState": state, "gameOutcome": {"lastPeriodType": ended}, "awayTeam": {"abbrev": away, "score": score[0]},
            "homeTeam": {"abbrev": home, "score": score[1]}}


def odds_facts(monkeypatch, get, games=GAMES):
    monkeypatch.setattr(pd.requests, "get", get)
    return pd.mover_stories(Cursor(games=games), DAY)[0]["facts"]


def test_a_playoff_odds_move_says_how_the_teams_own_game_went(monkeypatch):
    facts = odds_facts(monkeypatch, feed(game("OTT", "VGK", (1, 4))))
    assert facts["played_last_night"] is True and facts["result"] == {"winner": "VGK", "loser": "OTT", "score": "4-1"}
    facts = odds_facts(monkeypatch, feed(game("VAN", "ANA", (6, 5))))  # the NHL's list, without them
    assert facts["played_last_night"] is False and "result" not in facts


def test_a_game_the_model_never_predicted_still_counts(monkeypatch):
    """Astra, 2026-12-27: a missing game_predictions row isn't proof a team didn't play."""
    facts = odds_facts(monkeypatch, feed(game("OTT", "VGK", (3, 2), ended="SO")), games=[])
    assert facts["played_last_night"] is True and facts["result"]["score"] == "3-2 (SO)"


def down(url, timeout):
    raise requests.ConnectionError("down")


@pytest.mark.parametrize("get", [
    down, lambda url, timeout: Response({"message": "?"}), feed(day=date(2026, 10, 26)),  # another day's list
    feed(game("OTT", "VGK", (None, None), state="FUT")), feed(game("OTT", "VGK", (1, 2), state="LIVE")),
])
def test_who_played_is_left_out_when_it_isnt_known(monkeypatch, get):
    facts = odds_facts(monkeypatch, get)
    assert "played_last_night" not in facts and "result" not in facts and facts["playoff_odds_after_pct"] == 48

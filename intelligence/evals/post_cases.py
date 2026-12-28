"""
Fourteen made-up nights (two weeks) of candidate stories for the post drafting agent's variety eval.
Each night has a swing, an upset and a playoff-odds move, and which is the best story changes from
night to night: swing is the clear best on some, but not on most. Fixed, so runs are comparable.
"""

TEAMS = ["BOS", "TOR", "FLA", "NYR", "CAR", "DAL", "COL", "VGK", "EDM", "WPG", "MIN", "NJD", "TBL", "LAK"]

# (swing before %, swing after %, upset winner's pregame %, upset score, odds before %, odds after %)
NIGHTS = [
    (12, 55, 31, "3-2", 48, 53), (30, 52, 18, "5-2 (OT)", 40, 41), (8, 60, 36, "2-1", 61, 74),
    (25, 50, 12, "4-1", 22, 31), (15, 48, 33, "3-2 (OT)", 70, 79), (5, 70, 39, "6-5", 35, 38),
    (40, 58, 14, "2-0", 55, 66), (10, 52, 28, "4-3", 18, 29), (20, 49, 37, "1-0", 80, 86),
    (3, 66, 24, "5-4 (OT)", 44, 49), (35, 55, 15, "3-1", 30, 41), (18, 51, 32, "2-1 (OT)", 62, 70),
    (9, 62, 38, "4-2", 50, 52), (27, 53, 11, "7-3", 25, 37),
]


# A night with nothing in it (she should pass), and one with a story nobody would skip (she shouldn't).
DULL = [
    {"id": "swing", "kind": "Swing of the Night: the goal that moved PuckPulse's live win probability the most",
     "facts": {"game": "CBJ @ SJS", "result": {"winner": "SJS", "loser": "CBJ", "score": "3-1"}, "scorer": "T. Toffoli", "team": "SJS",
               "what_it_did": "makes it 2-1", "when": "14:20 left in the 2nd", "team_win_chance_before_pct": 53,
               "team_win_chance_after_pct": 61, "games_that_night": 1}},
]
LOUD = [
    {"id": "swing", "kind": DULL[0]["kind"],
     "facts": {"game": "NYI @ STL", "result": {"winner": "NYI", "loser": "STL", "score": "3-2 (SO)"}, "scorer": "V. Eklund", "team": "NYI",
               "what_it_did": "ties it", "when": "0:03 left in the 3rd", "team_win_chance_before_pct": 0,
               "team_win_chance_after_pct": 54, "games_that_night": 9}},
]


def night(i: int) -> list[dict]:
    """Night i's candidates, in the order the backend lists them: swing first."""
    s0, s1, u, score, o0, o1 = NIGHTS[i]
    a, b = TEAMS[i], TEAMS[(i + 5) % len(TEAMS)]
    return [
        {"id": "swing", "kind": "Swing of the Night: the goal that moved PuckPulse's live win probability the most",
         "facts": {"game": f"{a} @ {b}", "when": "late in the 3rd", "team_win_chance_before_pct": s0,
                   "team_win_chance_after_pct": s1, "result": {"winner": a, "score": "3-2"}}},
        {"id": f"upset-{i}", "kind": "Upset: the biggest upset against PuckPulse's pregame odds",
         "facts": {"game": f"{b} @ {TEAMS[(i + 2) % len(TEAMS)]}", "winner": b, "winner_pregame_win_chance_pct": u,
                   "result": {"winner": b, "score": score}}},
        {"id": f"odds-{TEAMS[(i + 7) % len(TEAMS)]}",
         "kind": "Playoff odds move: one of the night's biggest changes in PuckPulse's playoff odds",
         "facts": {"team": TEAMS[(i + 7) % len(TEAMS)], "playoff_odds_before_pct": o0, "playoff_odds_after_pct": o1}},
    ]

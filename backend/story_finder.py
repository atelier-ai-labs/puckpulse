"""
Season stories for the morning post (PP-035, Mika): oddities the season's
numbers hold, next to last night's swing, upset and odds moves, which
post_drafts.py finds itself. Code decides what is unusual and has enough
games behind it; the drafting agent only decides what is interesting.

- Finishing: a skater with far more or fewer 5-on-5 goals than his shots were
  worth. Compared with chance, not a flat gap: each shot is a coin that lands
  with its own xG, so `luck` below is how many standard deviations he is from
  the total an average finisher would have.
- Results against play: a team winning lately while being out-chanced, or
  losing while out-chancing teams.
- Pairs: two teammates who each do much better together than apart. Both
  halves come from the same games (player_dna.py), so a claim that a player
  makes a teammate better always has the "without him" number beside it. An
  on-ice share alone never becomes a story: it can't say who caused it.

Only teams that played that night, so every story has a reason to be today's.
A story whose numbers aren't stored yet, or have gaps, is left out.
"""

import logging
import math

import psycopg2

logger = logging.getLogger("post_drafts")

# About a fifth of forwards had this many by late December 2026; a hot week doesn't get there.
MIN_ATTEMPTS = 80  # unblocked 5-on-5 attempts
MIN_XG = 4.0  # and what they were worth
MIN_LUCK = 2.0  # standard deviations from an average finisher

# In 2026-27 the middle 90% of 10-game stretches ran from 41% to 60% of the expected goals.
TEAM_GAMES = 10
MIN_WINS = 6  # of TEAM_GAMES, with at most LOW_SHARE of the expected goals
MAX_WINS = 4  # with at least HIGH_SHARE
LOW_SHARE, HIGH_SHARE = 46.0, 54.0

MIN_TOGETHER = 200 * 60  # 5-on-5 seconds
MIN_APART = 100 * 60  # each of them without the other
MIN_GAIN = 8.0  # points of xG share, for both of them


def _finishing(cur, season_id, day):
    cur.execute(
        """
        WITH gaps AS (  -- a team with a game missing its shots would short its players' goals
            SELECT DISTINCT x.team_abbrev FROM team_game_xg x
            WHERE x.season_id = %(season)s AND x.game_type = 2 AND x.game_date <= %(day)s
              AND NOT EXISTS (SELECT 1 FROM player_shots_5v5 s WHERE s.game_id = x.game_id)
        )
        SELECT s.player_id, p.first_name, p.last_name, COUNT(*) AS attempts,
               SUM((s.event = 'goal')::int) AS goals, SUM(s.xg) AS xg, SUM(s.xg * (1 - s.xg)) AS spread,
               (ARRAY_AGG(s.team_abbrev ORDER BY s.game_date DESC, s.game_id DESC))[1] AS team
        FROM player_shots_5v5 s JOIN players p USING (player_id)
        WHERE s.season_id = %(season)s AND s.game_date <= %(day)s
        GROUP BY s.player_id, p.first_name, p.last_name
        HAVING COUNT(*) >= %(attempts)s AND SUM(s.xg) >= %(xg)s AND COUNT(*) = COUNT(s.xg)
           AND BOOL_OR(s.game_date = %(day)s) AND NOT BOOL_OR(s.team_abbrev IN (SELECT team_abbrev FROM gaps))
        """,
        {"season": season_id, "day": day, "attempts": MIN_ATTEMPTS, "xg": MIN_XG},
    )
    return cur.fetchall()


def finishing_stories(cur, season_id, day) -> list[dict]:
    out = []
    for r in _finishing(cur, season_id, day):
        goals, xg = r["goals"], float(r["xg"])
        luck = (goals - xg) / math.sqrt(float(r["spread"]))
        if abs(luck) < MIN_LUCK:
            continue
        cold = luck < 0
        out.append({
            "id": f"{'cold' if cold else 'hot'}-{r['player_id']}",
            "kind": ("Cold finisher: far fewer goals than his chances were worth" if cold
                     else "Hot finisher: far more goals than his chances were worth"),
            "path": f"/players/{r['player_id']}", "strength": abs(luck),
            "facts": {
                "player": f"{r['first_name']} {r['last_name']}", "team": r["team"], "period": "this season, 5-on-5 only",
                "goals_5_on_5": goals, "expected_goals_5_on_5": round(xg, 1), "unblocked_shot_attempts_5_on_5": r["attempts"],
                "how_to_say_it": "These are 5-on-5 goals, not his season total: say so. It shows what happened, not why: "
                                 "don't say he is due, lucky or bad at shooting as a fact.",
            },
        })
    return out


def results_stories(cur, season_id, day) -> list[dict]:
    """Each team's last TEAM_GAMES games. The winner comes from the graded predictions, since a shootout has no goals."""
    cur.execute(
        """
        SELECT * FROM (
            SELECT x.team_abbrev, x.game_date, x.xg_for, x.xg_against, g.home_won = x.is_home AS won,
                   ROW_NUMBER() OVER (PARTITION BY x.team_abbrev ORDER BY x.game_date DESC, x.game_id DESC) AS n
            FROM team_game_xg x LEFT JOIN game_predictions g USING (game_id)
            WHERE x.season_id = %s AND x.game_type = 2 AND x.game_date <= %s
        ) recent WHERE n <= %s
        """,
        (season_id, day, TEAM_GAMES),
    )
    teams = {}
    for r in cur.fetchall():
        teams.setdefault(r["team_abbrev"], []).append(r)
    out = []
    for team, games in teams.items():
        if len(games) < TEAM_GAMES or any(g["won"] is None for g in games) or max(g["game_date"] for g in games) != day:
            continue
        wins = sum(g["won"] for g in games)
        xgf, xga = (sum(float(g[c]) for g in games) for c in ("xg_for", "xg_against"))
        share = 100 * xgf / (xgf + xga)
        winning = wins >= MIN_WINS and share <= LOW_SHARE
        if not winning and not (wins <= MAX_WINS and share >= HIGH_SHARE):
            continue
        out.append({
            "id": f"{'outplayed' if winning else 'unrewarded'}-{team}",
            "kind": ("Winning anyway: a team winning lately while the other side gets the better chances" if winning
                     else "Losing anyway: a team losing lately while getting the better chances"),
            "path": f"/t/{team}", "strength": abs(share - 50) + abs(wins - TEAM_GAMES / 2),
            "facts": {
                "team": team, "period": f"last {TEAM_GAMES} games, all situations", "games": TEAM_GAMES, "wins": wins,
                "losses_including_overtime_and_shootouts": TEAM_GAMES - wins,
                "expected_goals_for": round(xgf, 1), "expected_goals_against": round(xga, 1),
                "share_of_expected_goals_pct": round(share),
                "how_to_say_it": f"Say it's their last {TEAM_GAMES} games. It can't say how last night went.",
            },
        })
    return out


def pair_stories(cur, season_id, day) -> list[dict]:
    cur.execute(
        """
        SELECT l.player_id, l.payload FROM player_linemates l
        WHERE l.season_id = %s AND l.payload->>'through' = %s
        """,
        (season_id, day.isoformat()),
    )
    splits = {(r["player_id"], s["teammate_id"], s["team_abbrev"]): s for r in cur.fetchall() for s in r["payload"]["splits"]}
    cur.execute("SELECT team_abbrev FROM team_game_xg WHERE season_id = %s AND game_type = 2 AND game_date = %s", (season_id, day))
    played = {r["team_abbrev"] for r in cur.fetchall()}
    out = []
    for (a, b, team), b_split in splits.items():
        a_split = splits.get((b, a, team))  # `a` with and without `b`
        if a > b or not a_split or team not in played:
            continue
        halves = (a_split, b_split)
        if b_split["together"]["toi_seconds"] < MIN_TOGETHER or any(s["apart"]["toi_seconds"] < MIN_APART for s in halves):
            continue
        gain = min(s["together"]["xg_share"] - s["apart"]["xg_share"] for s in halves)
        if gain < MIN_GAIN:
            continue
        out.append({
            "id": f"pair-{a}x{b}",
            "kind": "Better together: two teammates whose team gets far more of the chances when they share the ice",
            "path": f"/players/{a}", "strength": gain,
            "facts": {
                "players": [a_split["teammate_name"], b_split["teammate_name"]], "team": team,
                "period": "this season, 5-on-5 only",
                "minutes_together": round(b_split["together"]["toi_seconds"] / 60),
                "share_of_expected_goals_together_pct": round(b_split["together"]["xg_share"]),
                "share_apart_pct": {s["teammate_name"]: round(s["apart"]["xg_share"]) for s in halves},
                "how_to_say_it": "The share is the team's, while they're on the ice. It doesn't say which of them is the "
                                 "reason, or that nothing else changed.",
            },
        })
    return out


FINDERS = (finishing_stories, results_stories, pair_stories)


def find(cur, season_id, day, skip=()) -> list[dict]:
    """The strongest story of each kind, leaving out the ids in `skip`. {id, kind, path, facts}."""
    out = []
    for finder in FINDERS:
        try:
            cur.execute("SAVEPOINT finder")
            found = finder(cur, season_id, day)
            cur.execute("RELEASE SAVEPOINT finder")
        except (psycopg2.errors.UndefinedTable, psycopg2.errors.InsufficientPrivilege) as exc:
            # The player tables arrive with the job that fills them; until then the other stories still run.
            cur.execute("ROLLBACK TO SAVEPOINT finder")
            logger.info(f"{finder.__name__}: not stored yet ({type(exc).__name__})")
            continue
        best = {}
        for s in sorted(found, key=lambda s: (-s["strength"], s["id"])):
            if s["id"] not in skip:
                best.setdefault(s["kind"], s)
        out += [{k: v for k, v in s.items() if k != "strength"} for s in best.values()]
    return out

"""
The morning post draft: finds last night's best stories (code), and asks
NHL Intelligence's drafting agent (POST /posts/draft) to pick one and write
an X post and a Reddit title for the creator to approve in the post kit.
Nothing is posted automatically.

Stories, each tied to a page and card the site already has:
- Swing of the Night: /s/{date}, its card.
- The biggest upset against the model's pregame odds (winner under 40%):
  /g/{game_id}, the game's card (final score and win probability curve).
- The biggest playoff-odds moves (5+ points since the day before): /t/{team}.
- Season stories (story_finder.py): finishing, results against play, pairs.
- A follow-up: a story the owner posted earlier this season whose numbers have
  since turned, or kept going. It holds the numbers then and since, from the same
  tables, so she can say what changed without trusting her own memory of it.

A kind of story drafted two nights running sits the next one out. Asking the
agent for variety wasn't enough: by 2026-12-26, 50 of its 52 drafts were the
swing, and since the owner could only post what was drafted, his history then
told it he liked swings.

She may also pass on a night (post_passes): that's saved, and the owner's
reminder says so.

Runs on the notifier function in the morning, after Swing of the Night is
saved and before the creator's reminder.
"""

import json
import logging
import os
from datetime import date, datetime, timedelta

import psycopg2
import psycopg2.extras
import requests
from dotenv import load_dotenv

import story_finder
from logging_config import setup_logging
from seasons import current_season_id

load_dotenv()
logger = setup_logging("post_drafts")

DATABASE_URL = os.getenv("DATABASE_URL")
INTELLIGENCE_URL = (os.getenv("INTELLIGENCE_URL") or "").rstrip("/")
DIGEST_TOKEN = os.getenv("DIGEST_TOKEN", "")  # the scheduled jobs' token for NHL Intelligence
API_URL = "https://nhl-dashboard-api.bravecoast-a5240643.westus2.azurecontainerapps.io"
SITE = "https://puckpulse.io"
SCORE_URL = "https://api-web.nhle.com/v1/score/{date}"
UPSET_BELOW = 0.40  # the winner's pregame chance
MOVE_AT_LEAST = 0.05  # playoff odds, as a fraction
MAX_MOVERS = 2
MAX_SEASON_STORIES = 4  # with the swing, the upset and the moves, /posts/draft's limit of 8
RETELL_AFTER_DAYS = 30  # a season story that was drafted; one the owner posted comes back only as a follow-up
REOFFER_AFTER_DAYS = 5  # one the agent passed over
REST_AFTER = 2  # drafts of one kind in a row
TIMEOUT = 220  # the writer's model can take a minute a draft; under the notifier function's 10-minute limit

TABLE_SQL = """
CREATE TABLE IF NOT EXISTS post_drafts (
    day           DATE PRIMARY KEY,      -- the night the story is about
    story         VARCHAR(40) NOT NULL,  -- the candidate the agent picked, e.g. upset-2026020197
    link          TEXT NOT NULL,
    image         TEXT,
    x_text        TEXT NOT NULL,
    reddit_title  TEXT NOT NULL,
    model         VARCHAR(80),
    candidates    JSONB NOT NULL,        -- every story it chose from, for review
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
GRANT SELECT ON post_drafts TO nhl_api_readonly;
CREATE TABLE IF NOT EXISTS post_actions (
    id          SERIAL PRIMARY KEY,
    day         DATE NOT NULL,
    action      VARCHAR(20) NOT NULL,  -- posted_x, copied_x, posted_reddit, copied_reddit
    text        TEXT NOT NULL,         -- the X text as edited, or the Reddit title
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS post_passes (
    day         DATE PRIMARY KEY,  -- a night the agent found nothing worth posting about
    why         TEXT,
    model       VARCHAR(80),
    candidates  JSONB NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
GRANT SELECT ON post_passes TO nhl_api_readonly;
CREATE INDEX IF NOT EXISTS post_actions_day ON post_actions (day);
GRANT INSERT ON post_actions TO nhl_api_readonly;
GRANT USAGE ON SEQUENCE post_actions_id_seq TO nhl_api_readonly
"""


def season_start(day):
    return date(int(str(current_season_id(day))[:4]), 9, 1)


def pct(p) -> int:
    return round(float(p) * 100)


def _final(away, away_score, home, home_score, ended) -> dict:
    """The result as the drafts should say it: "FLA won 3-2 (OT)", winner's score first."""
    winner, loser = (away, home) if away_score > home_score else (home, away)
    high, low = max(away_score, home_score), min(away_score, home_score)
    extra = f" ({ended})" if ended in ("OT", "SO") else ""
    return {"winner": winner, "loser": loser, "score": f"{high}-{low}{extra}"}


def swing_story(cur, day) -> dict | None:
    cur.execute("SELECT payload FROM swing_of_the_night WHERE day = %s", (day,))
    row = cur.fetchone()
    if not row or not (row["payload"] or {}).get("goal"):
        return None
    s = row["payload"]
    g, game = s["goal"], s["game"]
    return {
        "id": "swing",
        "kind": "Swing of the Night: the goal that moved PuckPulse's live win probability the most",
        "link": f"{SITE}/s/{day.isoformat()}",
        "image": f"{API_URL}/og/swing/{day.isoformat()}.png",
        "facts": {
            "game": f"{game['away']} @ {game['home']}",
            "result": _final(game["away"], game["away_score"], game["home"], game["home_score"], game.get("last_period")),
            "scorer": g.get("scorer"), "team": g["team"], "what_it_did": g["effect"], "when": g["when"],
            "team_win_chance_before_pct": pct(g["before"]), "team_win_chance_after_pct": pct(g["after"]),
            "games_that_night": s.get("games"),
        },
    }


def upset_story(cur, day) -> dict | None:
    cur.execute(
        """
        SELECT game_id, away_abbrev, home_abbrev, home_win_prob, away_score, home_score, ended, home_won
        FROM game_predictions WHERE game_date = %s AND graded_at IS NOT NULL AND home_won IS NOT NULL
        """,
        (day,),
    )
    best = None
    for g in cur.fetchall():
        chance = float(g["home_win_prob"]) if g["home_won"] else 1 - float(g["home_win_prob"])
        if chance < UPSET_BELOW and (best is None or chance < best[0]):
            best = (chance, g)
    if not best:
        return None
    chance, g = best
    return {
        "id": f"upset-{g['game_id']}",
        "kind": "Upset: the night's least likely winner by PuckPulse's pregame odds",
        "link": f"{SITE}/g/{g['game_id']}",
        "image": f"{API_URL}/og/game/{g['game_id']}.png",
        "facts": {
            "game": f"{g['away_abbrev']} @ {g['home_abbrev']}", "game_id": g["game_id"],
            "result": _final(g["away_abbrev"], g["away_score"], g["home_abbrev"], g["home_score"], g["ended"]),
            "winner_pregame_win_chance_pct": pct(chance),
        },
    }


def mover_stories(cur, day) -> list[dict]:
    """The biggest playoff-odds moves from the morning after `day` versus the morning before."""
    cur.execute(
        """
        SELECT a.team_abbrev, b.playoff_pct AS before, a.playoff_pct AS after
        FROM playoff_odds a
        JOIN playoff_odds b ON b.team_abbrev = a.team_abbrev AND b.season_id = a.season_id AND b.as_of_date = %s
        WHERE a.as_of_date = %s
        ORDER BY ABS(a.playoff_pct - b.playoff_pct) DESC
        LIMIT %s
        """,
        (day, day + timedelta(days=1), MAX_MOVERS),
    )
    moves = [r for r in cur.fetchall() if abs(float(r["after"]) - float(r["before"])) >= MOVE_AT_LEAST]
    games = scores(day) if moves else None
    out = []
    for r in moves:
        before, after = float(r["before"]), float(r["after"])
        out.append({
            "id": f"odds-{r['team_abbrev']}",
            "kind": "Playoff odds move: one of the night's biggest changes in PuckPulse's playoff odds",
            "link": f"{SITE}/t/{r['team_abbrev']}",
            "image": None,
            "facts": {"team": r["team_abbrev"], "playoff_odds_before_pct": pct(before), "playoff_odds_after_pct": pct(after),
                      **standing(cur, r["team_abbrev"], day + timedelta(days=1)), **last_night(games, r["team_abbrev"])},
        })
    return out


def scores(day, get=None) -> list[dict] | None:
    """The NHL's own list of the day's games, or None if it can't be had. Not game_predictions: a game the model
    skipped has no row there, which isn't the same as no game."""
    try:
        response = (get or requests.get)(SCORE_URL.format(date=day.isoformat()), timeout=15)
        response.raise_for_status()
        body = response.json()
        return body["games"] if body.get("currentDate") == day.isoformat() else None
    except (requests.RequestException, ValueError, KeyError, AttributeError) as exc:
        logger.warning(f"No scores for {day}; odds stories won't say who played ({type(exc).__name__})")
        return None


def last_night(games: list[dict] | None, team) -> dict:
    """How the team's own game went, or that it had none; nothing when that isn't known. Without it, a draft said the
    Blues' odds fell "without even playing a game" on a night they lost 8-4 (2026-12-27)."""
    if games is None:
        return {}
    game = next((g for g in games if team in (g["awayTeam"]["abbrev"], g["homeTeam"]["abbrev"])), None)
    if not game:
        return {"played_last_night": False}
    away, home = game["awayTeam"], game["homeTeam"]
    if game.get("gameState") not in ("FINAL", "OFF") or None in (away.get("score"), home.get("score")):
        return {}  # postponed or not final: unknown
    ended = (game.get("gameOutcome") or {}).get("lastPeriodType")
    return {"played_last_night": True, "result": _final(away["abbrev"], away["score"], home["abbrev"], home["score"], ended)}


def standing(cur, team, on) -> dict:
    """Where the team actually sits, from the newest standings snapshot on or before `on`: in a playoff spot means
    top 3 in its division or one of the 2 wild cards (the NHL's own ranks, as in api._today_lottery). Odds are a
    chance, not a place: 2026-12-09 the Kings went 45% -> 50% and the draft said "back in a playoff spot" while they
    were outside it, because the facts held only the odds."""
    cur.execute(
        """
        SELECT points, games_played, division_sequence, wildcard_sequence FROM standings_snapshots
        WHERE team_abbrev = %s AND snapshot_date <= %s ORDER BY snapshot_date DESC LIMIT 1
        """,
        (team, on),
    )
    row = cur.fetchone()
    if not row or row["division_sequence"] is None:
        return {}
    spot = row["division_sequence"] <= 3 or row["wildcard_sequence"] in (1, 2)
    return {"in_playoff_spot_now": bool(spot), "points": row["points"], "games_played": row["games_played"]}


def _label(kind: str) -> str:
    return kind.split(":")[0]  # "Swing of the Night", "Upset", "Playoff odds move"


def history(cur, day) -> list[dict]:
    """
    This season's drafted posts, oldest first: the kind
    of story drafted (and the kinds passed over), the draft, and what they
    did with it in the post kit (post_actions): posted as drafted, edited
    (with their text), or skipped. Copying the text counts as posting it.
    Starts at the first day anything was recorded: drafts from before the
    post kit recorded anything would all read as skipped.
    """
    cur.execute("SELECT MIN(day) AS first FROM post_actions")
    first = (cur.fetchall() or [{}])[0].get("first")
    if not first:
        return []
    cur.execute(
        "SELECT day, story, x_text, candidates FROM post_drafts WHERE day >= %s AND day < %s ORDER BY day",
        (max(first, season_start(day)), day),
    )
    drafts = cur.fetchall()
    cur.execute(
        """
        SELECT DISTINCT ON (day) day, text FROM post_actions
        WHERE day >= %s AND day < %s AND action IN ('posted_x', 'copied_x')
        ORDER BY day, created_at DESC
        """,
        (season_start(day), day),
    )
    posted = {r["day"]: r["text"] for r in cur.fetchall()}
    out = []
    for d in drafts:
        kinds = {c["id"]: _label(c["kind"]) for c in d["candidates"]}
        text = posted.get(d["day"])
        outcome = "skipped" if text is None else "as drafted" if " ".join(text.split()) == " ".join(d["x_text"].split()) else "edited"
        out.append({
            "day": d["day"].isoformat(), "story": kinds.get(d["story"], d["story"]),
            "passed_over": sorted({k for i, k in kinds.items() if i != d["story"]}),
            "draft": d["x_text"], "outcome": outcome, **({"posted": text} if outcome == "edited" else {}),
        })
    return out


def recent_drafts(cur, day) -> list[dict]:
    """The last RETELL_AFTER_DAYS of drafts, newest first: {day, story, candidates}."""
    cur.execute(
        "SELECT day, story, candidates FROM post_drafts WHERE day >= %s AND day < %s ORDER BY day DESC",
        (day - timedelta(days=RETELL_AFTER_DAYS), day),
    )
    return cur.fetchall()


def _drafted_kinds(recent: list[dict]) -> list[str]:
    return [next((_label(c["kind"]) for c in d["candidates"] if c["id"] == d["story"]), "") for d in recent]


def told(cur, day) -> list[dict]:
    """Every story the owner posted this season, oldest first, with the numbers it had then: {day, id, facts, post}."""
    cur.execute(
        """
        SELECT DISTINCT ON (d.day) d.day, d.story, d.candidates, a.text
        FROM post_drafts d JOIN post_actions a ON a.day = d.day AND a.action IN ('posted_x', 'copied_x')
        WHERE d.day >= %s AND d.day < %s ORDER BY d.day, a.created_at DESC
        """,
        (season_start(day), day),
    )
    return [{"day": r["day"], "id": r["story"], "post": r["text"],
             "facts": next((c.get("facts") or {} for c in r["candidates"] if c["id"] == r["story"]), {})} for r in cur.fetchall()]


def just_passed(cur, day) -> list[dict]:
    """The nights she passed on lately, whose stories she has already turned down: {day, candidates}."""
    cur.execute("SELECT day, candidates FROM post_passes WHERE day >= %s AND day < %s",
                (day - timedelta(days=REOFFER_AFTER_DAYS), day))
    return cur.fetchall()


def season_stories(cur, day, recent: list[dict]) -> list[dict]:
    """Up to MAX_SEASON_STORIES: a follow-up if there is one, then the kinds drafted least lately first, without the
    ones already posted this season, just told or just offered."""
    earlier, season = told(cur, day), current_season_id(day)
    skip = {d["story"] for d in recent} | {t["id"] for t in earlier}
    skip |= {c["id"] for d in [*recent, *just_passed(cur, day)] if (day - d["day"]).days <= REOFFER_AFTER_DAYS for c in d["candidates"]}
    drafted = _drafted_kinds(recent)
    found = story_finder.find(cur, season, day, skip)
    found.sort(key=lambda s: drafted.count(_label(s["kind"])))
    found = story_finder.follow_ups(cur, season, day, earlier, skip) + found
    return [{"id": s["id"], "kind": s["kind"], "link": f"{SITE}{s['path']}", "image": None, "facts": s["facts"]}
            for s in found[:MAX_SEASON_STORIES]]


def rested(stories: list[dict], recent: list[dict]) -> list[dict]:
    """The stories without the kind drafted the last REST_AFTER times, unless nothing else is left."""
    last = _drafted_kinds(recent)[:REST_AFTER]
    if len(last) < REST_AFTER or len(set(last)) > 1:
        return stories
    return [s for s in stories if _label(s["kind"]) != last[0]] or stories


def candidates(cur, day) -> list[dict]:
    recent = recent_drafts(cur, day)
    stories = [s for s in (swing_story(cur, day), upset_story(cur, day)) if s] + mover_stories(cur, day)
    return rested(stories + season_stories(cur, day, recent), recent)


def draft(day, stories: list[dict], post=requests.post, past: list[dict] = ()) -> dict | None:
    """The agent's pick and text ({pick, x_text, reddit_title, model, ...}), her pass ({passed, why, ...}), or None."""
    if not (INTELLIGENCE_URL and DIGEST_TOKEN):
        logger.warning("INTELLIGENCE_URL/DIGEST_TOKEN not set; no draft")
        return None
    body = {"date": day.isoformat(), "candidates": [{k: s[k] for k in ("id", "kind", "facts")} for s in stories],
            "history": list(past)}
    try:
        response = post(f"{INTELLIGENCE_URL}/posts/draft", json=body, headers={"X-Digest-Token": DIGEST_TOKEN},
                        timeout=TIMEOUT)
        response.raise_for_status()
        result = response.json()
    except (requests.RequestException, ValueError) as exc:
        logger.warning(f"Couldn't get a post drafted ({exc})")
        return None
    if result.get("passed"):
        return result
    if not result.get("pick"):
        logger.info(f"No draft passed the checks ({'; '.join(result.get('problems') or [])})")
        return None
    return result


def save(cur, day, story: dict, result: dict, stories: list[dict]) -> None:
    cur.execute(
        """
        INSERT INTO post_drafts (day, story, link, image, x_text, reddit_title, model, candidates, created_at)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, NOW())
        ON CONFLICT (day) DO UPDATE SET story = EXCLUDED.story, link = EXCLUDED.link, image = EXCLUDED.image,
            x_text = EXCLUDED.x_text, reddit_title = EXCLUDED.reddit_title, model = EXCLUDED.model,
            candidates = EXCLUDED.candidates, created_at = NOW()
        """,
        (day, story["id"], story["link"], story["image"], result["x_text"], result["reddit_title"], result.get("model"),
         json.dumps(stories)),
    )
    cur.execute("DELETE FROM post_passes WHERE day = %s", (day,))  # a rerun that found one after all


def save_pass(cur, day, result: dict, stories: list[dict]) -> None:
    """Remember that she passed, unless the day already has a draft (a rerun never takes one away)."""
    cur.execute(
        """
        INSERT INTO post_passes (day, why, model, candidates)
        SELECT %s, %s, %s, %s WHERE NOT EXISTS (SELECT 1 FROM post_drafts WHERE day = %s)
        ON CONFLICT (day) DO UPDATE SET why = EXCLUDED.why, model = EXCLUDED.model, candidates = EXCLUDED.candidates
        """,
        (day, result.get("why"), result.get("model"), json.dumps(stories), day),
    )


def run(conn, day, post=requests.post) -> str | None:
    """Draft the post about `day`'s games. Returns the story picked, or None."""
    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute(TABLE_SQL)
        stories = candidates(cur, day)
        past = history(cur, day)
    conn.commit()
    if not stories:
        logger.info(f"No stories for {day}")
        return None
    result = draft(day, stories, post, past)
    if result and result.get("passed"):
        logger.info(f"Nothing worth posting for {day}: {result.get('why') or 'no reason given'}")
        with conn.cursor() as cur:
            save_pass(cur, day, result, stories)
        conn.commit()
        return None
    story = next((s for s in stories if result and s["id"] == result["pick"]), None)
    if not story:
        return None
    with conn.cursor() as cur:
        save(cur, day, story, result, stories)
    conn.commit()
    return story["id"]


def main(now=None):
    if not DATABASE_URL:
        raise SystemExit("DATABASE_URL is not set")
    logging.getLogger("urllib3").setLevel(logging.WARNING)
    from zoneinfo import ZoneInfo
    day = (now or datetime.now(ZoneInfo("America/New_York"))).date() - timedelta(days=1)
    conn = psycopg2.connect(DATABASE_URL)
    try:
        with conn:
            picked = run(conn, day)
    finally:
        if hasattr(conn, "close"):
            conn.close()
    logger.info(f"Post draft for {day}: {picked or 'none'}")


if __name__ == "__main__":
    main()

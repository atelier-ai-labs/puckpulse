"""
"Beat PuckPulse" pick'em: pick each game's winner before puck drop, one
point per correct pick, on a public leaderboard, with PuckPulse's own
picks (the model's favorite) as the benchmark.

No accounts: joining with a display name returns a random key the browser
keeps (and shows as a recovery code for another device). Only the key's
SHA-256 hash is stored, so a database leak doesn't hand out keys. Keys
travel in POST bodies, never in URLs or logs.

Results come from game_results (written by notify_live_games.py when a
game goes final, minutes after it ends) and, as a fallback, the nightly
grading in game_predictions.

Tables are created by scripts/setup_pickem.py (and schema.sql); the API
role can read and write the pick'em tables.
"""

import hashlib
import re
import secrets
from datetime import datetime, timezone

NAME_RE = re.compile(r"^[A-Za-z0-9 _.\-]{3,20}$")
RESERVED = ("puckpulse", "admin", "moderator", "official")
# A filter for public display names, aimed at slurs and hate (not exhaustive).
# BLOCKED terms match anywhere in the name; WORDS only as a whole word ("spic"
# but not "Conspicuous"). Both are checked after undoing number swaps (n1gg3r)
# and, for BLOCKED, also with repeated letters squeezed (niiigger -> niger).
BLOCKED = (
    "fuck", "shit", "cunt", "bitch", "whore", "slut", "rape", "retard",
    "nigg", "nigga", "niga", "nigr", "niger", "fag", "kike", "kyke", "wetback", "beaner", "towelhead", "raghead",
    "sandnig", "gook", "chingchong", "tranny",
    "nazi", "hitler", "heil", "fuhrer", "reich", "kkk", "klan", "whitepower", "whitepride", "aryan", "holocaust",
    "auschwitz", "gasthe", "ovens", "jewboy", "jewrat", "dirtyjew", "killjew", "hatejew", "fuckjew", "zog",
)
WORDS = ("spic", "spick", "chink", "coon", "jap", "paki", "gyp", "goy", "goyim", "yid", "kraut", "negro", "abo")
LEET = str.maketrans({"0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "9": "g"})
NOT_STARTED = {"FUT", "PRE"}

TABLES_SQL = """
CREATE TABLE IF NOT EXISTS pickem_players (
    player_id               UUID PRIMARY KEY,
    key_hash                CHAR(64) NOT NULL UNIQUE,
    display_name            VARCHAR(20) NOT NULL,
    created_at              TIMESTAMPTZ DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS pickem_players_name ON pickem_players (LOWER(display_name));
CREATE TABLE IF NOT EXISTS pickem_picks (
    player_id               UUID NOT NULL REFERENCES pickem_players (player_id) ON DELETE CASCADE,
    game_id                 BIGINT NOT NULL,
    game_date               DATE NOT NULL,
    home_abbrev             VARCHAR(3) NOT NULL,
    away_abbrev             VARCHAR(3) NOT NULL,
    pick                    VARCHAR(3) NOT NULL,
    picked_at               TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (player_id, game_id)
);
CREATE INDEX IF NOT EXISTS pickem_picks_game ON pickem_picks (game_id);
CREATE TABLE IF NOT EXISTS game_results (
    game_id                 BIGINT PRIMARY KEY,
    home_won                BOOLEAN NOT NULL,
    home_score              SMALLINT,
    away_score              SMALLINT,
    recorded_at             TIMESTAMPTZ DEFAULT NOW()
);
"""
GRANTS_SQL = """
GRANT SELECT, INSERT, UPDATE ON pickem_players, pickem_picks TO nhl_api_readonly;
GRANT SELECT ON game_results TO nhl_api_readonly;
"""

# Finished games: the live notifier's results first, then the nightly grading.
RESULTS_CTE = """
results AS (
    SELECT game_id, home_won FROM game_results
    UNION ALL
    SELECT game_id, home_won FROM game_predictions
    WHERE home_won IS NOT NULL AND game_id NOT IN (SELECT game_id FROM game_results)
)
"""


def name_problem(name):
    """Why a display name can't be used, or None if it's fine."""
    name = (name or "").strip()
    if not NAME_RE.match(name):
        return "Names are 3-20 letters, numbers, spaces, or _ . -"
    if not re.search(r"[A-Za-z]", name):
        return "Names need at least one letter."
    squashed = re.sub(r"[^a-z]", "", name.lower())
    if any(word in squashed for word in RESERVED):
        return "That name is reserved."
    if _offensive(name):
        return "Please pick a different name."
    return None


def _split_words(name):
    """Linear-time equivalent of re.findall(r"[A-Z]?[a-z0-9]+|[A-Z0-9]+(?![a-z])", name)."""
    lower_digit = "abcdefghijklmnopqrstuvwxyz0123456789"
    upper_digit = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
    words, i, n = [], 0, len(name)
    while i < n:
        j = i + 1 if "A" <= name[i] <= "Z" else i
        k = j
        while k < n and name[k] in lower_digit:
            k += 1
        if k > j:
            words.append(name[i:k])
            i = k
            continue
        if name[i] in upper_digit:
            e = i
            while e < n and name[e] in upper_digit:
                e += 1
            if e < n and "a" <= name[e] <= "z":
                e -= 1  # leave the last capital to start the next CamelCase word
            if e > i:
                words.append(name[i:e])
                i = e
                continue
        i += 1
    return words


def _offensive(name):
    # name_problem has already capped names at 20 characters; the cap here keeps the CamelCase split below
    # fast if this is ever called on longer text (CodeQL py/polynomial-redos).
    name = (name or "")[:64]
    if "1488" in re.sub(r"[^0-9]", "", name):
        return True
    letters = re.sub(r"[^a-z]", "", name.lower().translate(LEET))
    squeezed = re.sub(r"(.)\1+", r"\1", letters)
    if any(term in letters or term in squeezed for term in BLOCKED):
        return True
    # Whole words: split on spaces and punctuation, and on capitals in CamelCase names.
    words = _split_words(name)
    return any(re.sub(r"[^a-z]", "", form) in WORDS for w in words for form in (w.lower(), w.lower().translate(LEET)))


def new_key():
    """A random player key: shown once as the recovery code, stored only hashed."""
    return "pp_" + secrets.token_urlsafe(24)


def hash_key(key):
    return hashlib.sha256((key or "").encode()).hexdigest()


def pick_problem(game, team, now=None):
    """Why this pick can't be made, or None. game: an NHL box score/landing dict."""
    now = now or datetime.now(timezone.utc)
    home = (game.get("homeTeam") or {}).get("abbrev")
    away = (game.get("awayTeam") or {}).get("abbrev")
    if team not in (home, away):
        return "Pick one of the two teams in this game."
    start = game.get("startTimeUTC")
    started = game.get("gameState") not in NOT_STARTED
    if start:
        started = started or now >= datetime.fromisoformat(start.replace("Z", "+00:00"))
    if started:
        return "This game has started; picks are locked."
    return None


def player_record(cur, player_id):
    """Graded picks, correct picks, pending picks, and PuckPulse's record on the same graded games."""
    cur.execute(
        f"""
        WITH {RESULTS_CTE}
        SELECT
            COUNT(r.home_won) AS graded,
            COUNT(*) FILTER (WHERE (p.pick = p.home_abbrev) = r.home_won) AS correct,
            COUNT(*) FILTER (WHERE r.home_won IS NULL) AS pending,
            COUNT(*) FILTER (WHERE r.home_won IS NOT NULL AND gp.home_win_prob IS NOT NULL) AS model_games,
            COUNT(*) FILTER (WHERE (gp.home_win_prob > 0.5) = r.home_won) AS model_correct
        FROM pickem_picks p
        LEFT JOIN results r ON r.game_id = p.game_id
        LEFT JOIN game_predictions gp ON gp.game_id = p.game_id
        WHERE p.player_id = %s
        """,
        (player_id,),
    )
    return cur.fetchone()


# Beat the Pulse (PP-033): the fan against the model's stored pregame pick,
# on the same games. Read-only: nothing here writes or changes a record.
#
# A game is "paired" only when the fan saved a pick (the server lock already
# refused late ones) and game_predictions holds the model's pregame row for
# the same game ID, matchup and date. That table is written before puck drop
# and never updated (game_predictions.py), so no later or live probability
# can leak in. A 50/50 prediction is no pick, as in the track record
# (prediction_record.py). Results come from RESULTS_CTE, so a corrected
# result re-scores every request: corrections flow through, nothing is cached.
#
# Nights are the NHL game dates. A night counts once each of its paired games
# has a result; until then it is "open" and never shown as won. A paired game
# still without a result two days later is "unresolved" (postponed, cancelled
# or just ungraded: no result is not proof of any of them). Its night stays
# undecided too, with the count kept separate: never won, lost or tied, no
# result card, and the streak left unchanged, until a result arrives and the
# night is scored like any correction.
# Streak (proposed convention, BEAT_THE_PULSE_SPEC.md): nights won in a row;
# a lost night resets it; tied, idle and unresolved nights leave it unchanged.
# Counting stops at the first open night, so a later night can't jump one
# that is still being played. The totals are all-time (every saved pick).
PAIRED_SQL = f"""
    WITH {RESULTS_CTE}
    SELECT p.game_id, p.game_date, p.home_abbrev, p.away_abbrev, p.pick, r.home_won,
           gp.home_win_prob, gp.game_date AS model_date, gp.home_abbrev AS model_home, gp.away_abbrev AS model_away
    FROM pickem_picks p
    LEFT JOIN results r ON r.game_id = p.game_id
    LEFT JOIN game_predictions gp ON gp.game_id = p.game_id
    WHERE p.player_id = %s
    ORDER BY p.game_date, p.game_id
"""
UNRESOLVED_AFTER_DAYS = 2
RECENT_NIGHTS = 14


def model_pick(row):
    """The model's stored pregame pick for this pick'em row, or None if there isn't a valid one."""
    prob = row.get("home_win_prob")
    if prob is None or float(prob) == 0.5:
        return None
    if (row.get("model_home"), row.get("model_away")) != (row["home_abbrev"], row["away_abbrev"]):
        return None  # a different matchup under this game ID: never pair it
    if row.get("model_date") is not None and str(row["model_date"]) != str(row["game_date"]):
        return None  # logged for another date (e.g. before a postponement): not this game's pregame pick
    return row["home_abbrev"] if float(prob) > 0.5 else row["away_abbrev"]


def paired_summary(rows, today):
    """Paired record, nights, streak and recent nights from PAIRED_SQL rows. today: a date (Eastern)."""
    from datetime import date, timedelta

    cutoff = today - timedelta(days=UNRESOLVED_AFTER_DAYS)
    nights = {}
    unpaired = pending = unresolved = you = model = games = 0
    for row in rows:
        day = row["game_date"] if isinstance(row["game_date"], date) else date.fromisoformat(str(row["game_date"]))
        pulse = model_pick(row)
        if pulse is None:
            unpaired += 1
            continue
        night = nights.setdefault(day, {"date": day.isoformat(), "games": 0, "you": 0, "puckpulse": 0,
                                        "pending": 0, "unresolved": 0})
        if row.get("home_won") is None:
            if day < cutoff:
                night["unresolved"] += 1
                unresolved += 1
            else:
                night["pending"] += 1
                pending += 1
            continue
        winner = row["home_abbrev"] if row["home_won"] else row["away_abbrev"]
        night["games"] += 1
        night["you"] += row["pick"] == winner
        night["puckpulse"] += pulse == winner
        games += 1
        you += row["pick"] == winner
        model += pulse == winner

    won = lost = tied = incomplete = streak = best = 0
    counting = True
    history = []
    for day in sorted(nights):
        night = nights[day]
        if night["pending"]:
            night["outcome"] = "open"
            incomplete += 1
            counting = False
        elif night["unresolved"]:
            # A missing result is not evidence the game was cancelled: the night
            # stays undecided (never won, lost or tied) and doesn't move the streak.
            night["outcome"] = "unresolved"
            incomplete += 1
        else:
            night["outcome"] = "won" if night["you"] > night["puckpulse"] else "lost" if night["you"] < night["puckpulse"] else "tied"
            won += night["outcome"] == "won"
            lost += night["outcome"] == "lost"
            tied += night["outcome"] == "tied"
            if counting:
                streak = streak + 1 if night["outcome"] == "won" else 0 if night["outcome"] == "lost" else streak
                best = max(best, streak)
        decided = night["outcome"] in ("won", "lost", "tied")
        night["streak"] = streak if counting and decided else None  # unknown past an open night; none for undecided ones
        history.append(night)
    settled = [n for n in history if n["outcome"] in ("won", "lost", "tied") and n["streak"] is not None]
    return {
        "scope": "all-time",  # PAIRED_SQL covers every saved pick, not one season
        "games": games, "you": you, "puckpulse": model,
        "pending": pending, "unresolved": unresolved, "unpaired": unpaired,
        "nights": {"won": won, "lost": lost, "tied": tied, "incomplete": incomplete},
        "streak": {"current": streak, "best": best},
        "last_night": settled[-1] if settled else None,
        "history": list(reversed(history[-RECENT_NIGHTS:])),
    }


def paired_record(cur, player_id, today, day):
    """(paired_summary, {game_id: model pick} for the player's saved picks on day). Only picked games are revealed."""
    cur.execute(PAIRED_SQL, (player_id,))
    rows = cur.fetchall()
    reveals = {}
    for row in rows:
        if str(row["game_date"]) == str(day):
            pulse = model_pick(row)
            reveals[str(row["game_id"])] = None if pulse is None else {
                "pick": pulse, "home_win_prob": round(float(row["home_win_prob"]), 4)}
    return paired_summary(rows, today), reveals


def leaderboard(cur, limit=50):
    """Players by correct picks (then accuracy), and PuckPulse's record on every graded game."""
    cur.execute(
        f"""
        WITH {RESULTS_CTE}
        SELECT pl.display_name,
               COUNT(*) FILTER (WHERE (p.pick = p.home_abbrev) = r.home_won) AS correct,
               COUNT(r.home_won) AS graded
        FROM pickem_picks p
        JOIN pickem_players pl ON pl.player_id = p.player_id
        JOIN results r ON r.game_id = p.game_id
        GROUP BY pl.display_name
        ORDER BY correct DESC, graded ASC, pl.display_name
        LIMIT %s
        """,
        (limit,),
    )
    players = cur.fetchall()
    cur.execute(
        f"""
        WITH {RESULTS_CTE}
        SELECT COUNT(*) FILTER (WHERE (gp.home_win_prob > 0.5) = r.home_won) AS correct, COUNT(*) AS graded
        FROM game_predictions gp JOIN results r ON r.game_id = gp.game_id
        WHERE gp.source = 'daily'
        """
    )
    return players, cur.fetchone()

"""
Stores what GET /players/{id}/dna serves (PP-031; rules in player_dna.py):

  player_linemates   each skater's matched linemate splits, rebuilt nightly
                     from war_v2_games. No network: war.py already keeps
                     every game's 5-on-5 stints there.
  player_shots_5v5   each skater's own unblocked 5-on-5 attempts with
                     locations, from the NHL play-by-play, once per game.

Runs last in the daily job. Games stored before player_shots_5v5 existed are
filled in newest first, SHOT_GAMES_PER_RUN a night, so the first runs can't
push the job into its 30-minute timeout. `--shot-games 0` does them all.

Usage:
    python ingest_player_dna.py                  # the daily run
    python ingest_player_dna.py --shot-games 0   # one-off: every game still missing its shots
"""

import argparse
import gzip
import json
import os
import time

import psycopg2
import psycopg2.extras
import requests
from dotenv import load_dotenv

import player_dna
import rapm_stints as rs
import xg_model as xm
from logging_config import setup_logging
from seasons import current_season_id

load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL")
logger = setup_logging("ingest_player_dna")

SHOT_GAMES_PER_RUN = 100  # about a minute; a busy night is 16 games
MAX_FAILURES_IN_A_ROW = 3  # then the NHL is down: leave the rest for the next run

TABLES_SQL = """
CREATE TABLE IF NOT EXISTS player_linemates (
    season_id   INTEGER NOT NULL,
    player_id   INTEGER NOT NULL,
    payload     JSONB NOT NULL,          -- player_dna.linemates()
    computed_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (season_id, player_id)
);
CREATE TABLE IF NOT EXISTS player_shots_5v5 (
    game_id         BIGINT NOT NULL,
    shot_number     SMALLINT NOT NULL,   -- order among the game's unblocked shots
    season_id       INTEGER NOT NULL,
    game_date       DATE NOT NULL,
    player_id       INTEGER NOT NULL,
    team_abbrev     VARCHAR(3) NOT NULL,
    opponent        VARCHAR(3) NOT NULL,
    period          SMALLINT NOT NULL,
    time_in_period  VARCHAR(5),
    event           VARCHAR(16) NOT NULL,
    shot_type       VARCHAR(24),
    x               NUMERIC(5,2),        -- feet from center ice, he attacks +89; NULL without a usable location
    y               NUMERIC(5,2),
    xg              NUMERIC(6,5),
    model_version   SMALLINT NOT NULL,
    PRIMARY KEY (game_id, shot_number)
);
CREATE INDEX IF NOT EXISTS idx_player_shots_5v5_player ON player_shots_5v5 (player_id, season_id);
GRANT SELECT ON player_linemates TO nhl_api_readonly;
GRANT SELECT ON player_shots_5v5 TO nhl_api_readonly
"""
SHOT_COLUMNS = ("shot_number", "player_id", "team_abbrev", "opponent", "period", "time_in_period", "event", "shot_type",
                "x", "y", "xg")


def _extracts(rows):
    """Unpacked one game at a time (see war_v2.StoredStints)."""
    for game_id, game_date, data in rows:
        yield game_id, game_date, json.loads(gzip.decompress(bytes(data)))


def update_linemates(cur, season_id):
    """Rebuild the season's splits. Returns the skaters stored."""
    cur.execute("SELECT game_id, MAX(ff + fa) FROM team_game_5v5 WHERE season_id = %s AND game_type = 2 GROUP BY game_id",
                (season_id,))
    attempts = dict(cur.fetchall())
    cur.execute("SELECT game_id, game_date, data FROM war_v2_games WHERE season_id = %s ORDER BY game_date, game_id",
                (season_id,))
    payloads = player_dna.linemates(_extracts(cur.fetchall()), attempts)
    if not payloads:
        return 0
    cur.execute("DELETE FROM player_linemates WHERE season_id = %s", (season_id,))
    psycopg2.extras.execute_values(
        cur, "INSERT INTO player_linemates (season_id, player_id, payload) VALUES %s",
        [(season_id, pid, json.dumps(payload)) for pid, payload in payloads.items()])
    return len(payloads)


def games_without_shots(cur, season_id, limit):
    """Scored regular-season games with no stored shots, newest first; every one of them when limit is 0."""
    cur.execute(
        """
        SELECT DISTINCT x.game_id, x.game_date FROM team_game_xg x
        WHERE x.season_id = %s AND x.game_type = 2
          AND NOT EXISTS (SELECT 1 FROM player_shots_5v5 s WHERE s.game_id = x.game_id)
        ORDER BY x.game_date DESC, x.game_id DESC LIMIT %s
        """,
        (season_id, limit or None),
    )
    return cur.fetchall()


def update_shots(conn, season_id, limit=SHOT_GAMES_PER_RUN, get=rs._get, model=None, pause=rs.PAUSE):
    """Fetch and store the missing games' shots, keeping each game as it lands. Returns games stored."""
    model = model or xm.load_model()
    with conn.cursor() as cur:
        games = games_without_shots(cur, season_id, limit)
    stored = failures = 0
    for game_id, game_date in games:
        try:
            pbp = get(rs.PBP_URL.format(game_id=game_id))
            rows = player_dna.game_shots(pbp, model) if pbp else []
            failures = 0
        except requests.RequestException as exc:
            failures += 1
            logger.warning(f"Game {game_id}: no play-by-play for its shots ({exc}); will retry next run")
            if failures == MAX_FAILURES_IN_A_ROW:
                break
            continue
        except (KeyError, TypeError, ValueError) as exc:
            logger.warning(f"Game {game_id}: unreadable play-by-play ({exc!r}); its shots are left out")
            continue
        if rows:
            with conn.cursor() as cur:
                psycopg2.extras.execute_values(
                    cur,
                    f"INSERT INTO player_shots_5v5 (game_id, season_id, game_date, model_version, {', '.join(SHOT_COLUMNS)}) "
                    "VALUES %s ON CONFLICT (game_id, shot_number) DO NOTHING",
                    [(game_id, season_id, game_date, model.get("version", 1), *(r[c] for c in SHOT_COLUMNS)) for r in rows])
            conn.commit()
            stored += 1
        time.sleep(pause)
    return stored


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--season", type=int, default=None, help="Defaults to the current season")
    parser.add_argument("--shot-games", type=int, default=SHOT_GAMES_PER_RUN, help="Most games to fetch shots for; 0 for all")
    args = parser.parse_args()
    if not DATABASE_URL:
        raise SystemExit("DATABASE_URL is not set")
    season_id = args.season or current_season_id()
    conn = psycopg2.connect(DATABASE_URL)
    try:
        with conn.cursor() as cur:
            cur.execute(TABLES_SQL)
            skaters = update_linemates(cur, season_id)
        conn.commit()
        games = update_shots(conn, season_id, limit=args.shot_games)
    finally:
        conn.close()
    logger.info(f"Player DNA for {season_id}: splits for {skaters} skaters, shots for {games} more games")


if __name__ == "__main__":
    main()

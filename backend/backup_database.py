"""
Nightly backup of the whole database, kept in Azure Blob Storage.

Why: on 12-30-2026 the Neon free plan's monthly limit switched the database
off for a day, and there was no copy of our data anywhere else. Picks,
predictions, and the daily odds history can't be downloaded again.

run_daily_ingest.py runs this after everything else, when the database is
already awake (so it costs almost no Neon compute) and has the night's data.

It writes one pg_dump file (custom format, compressed, about 8 MB), checks that
the file is readable and has the tables that matter, and uploads it:
  daily/puckpulse-YYYY-MM-DD.dump    every night
  monthly/puckpulse-YYYY-MM.dump     the newest one of each month
scripts/setup_backups.sh creates the storage and its clean-up rules. Azure
checks the upload against the MD5 sent with it. The job signs in with its
managed identity, so there's no storage key anywhere.

The file holds everything, including push subscriptions and feedback: keep it
private. docs/BACKUPS.md explains how to restore.

Usage:
    python backup_database.py                # back up to Azure (BACKUP_CONTAINER_URL)
    python backup_database.py --to FOLDER    # back up to a folder on this computer
"""

import argparse
import base64
import hashlib
import os
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

import requests
from dotenv import load_dotenv
from psycopg2.extensions import parse_dsn

from logging_config import setup_logging

load_dotenv()
logger = setup_logging("backup_database")

# Data we couldn't get back from anywhere else. A dump without one of these isn't a backup.
MUST_HAVE = ("pickem_players", "pickem_picks", "game_predictions", "playoff_odds", "market_odds", "standings_snapshots", "players")
DUMP_TIMEOUT_SECONDS = 300
PG_ENV = {
    "host": "PGHOST", "port": "PGPORT", "dbname": "PGDATABASE", "user": "PGUSER", "password": "PGPASSWORD",
    "sslmode": "PGSSLMODE", "channel_binding": "PGCHANNELBINDING",
}


class BackupError(Exception):
    """Its text is logged, so it never holds the connection string."""


def connection_env(url):
    """The connection as PG* variables: a password on the command line would show in the process list."""
    dsn = parse_dsn(url)
    # Neon's pooled address doesn't keep session settings, which pg_dump relies on.
    dsn["host"] = dsn.get("host", "").replace("-pooler.", ".", 1)
    return {PG_ENV[k]: v for k, v in dsn.items() if k in PG_ENV} | {"PGCONNECT_TIMEOUT": "30"}


def run(command, env=None):
    try:
        result = subprocess.run(command, env={**os.environ, **(env or {})}, capture_output=True, text=True, timeout=DUMP_TIMEOUT_SECONDS)
    except FileNotFoundError:
        raise BackupError(f"{command[0]} isn't installed") from None
    except subprocess.TimeoutExpired:
        raise BackupError(f"{command[0]} took longer than {DUMP_TIMEOUT_SECONDS}s") from None
    if result.returncode != 0:
        raise BackupError(f"{command[0]} failed: {result.stderr.strip()[-500:]}")
    return result.stdout


def dump(url, path):
    run(["pg_dump", "--format=custom", f"--file={path}"], connection_env(url))


def check(path):
    """The dump can be read, and holds the data of every table in MUST_HAVE. Returns how many tables it has."""
    # "4021; 0 16500 TABLE DATA public players neondb_owner"
    tables = {line.split()[6] for line in run(["pg_restore", "--list", str(path)]).splitlines() if " TABLE DATA public " in line}
    missing = [t for t in MUST_HAVE if t not in tables]
    if missing:
        raise BackupError(f"the dump has no data for: {', '.join(missing)}")
    return len(tables)


def storage_token(get=requests.get):
    """A short-lived token for the job's managed identity, from Azure Container Apps."""
    endpoint, header = os.getenv("IDENTITY_ENDPOINT"), os.getenv("IDENTITY_HEADER")
    if not endpoint or not header:
        raise BackupError("this isn't running with an Azure managed identity")
    r = get(endpoint, params={"resource": "https://storage.azure.com/", "api-version": "2019-08-01"}, headers={"X-IDENTITY-HEADER": header}, timeout=30)
    if r.status_code != 200:
        raise BackupError(f"Azure gave no token for storage ({r.status_code})")
    return r.json()["access_token"]


def upload(container_url, name, data, token, put=requests.put):
    r = put(
        f"{container_url.rstrip('/')}/{name}",
        data=data,
        headers={
            "Authorization": f"Bearer {token}",
            "x-ms-version": "2023-11-03",
            "x-ms-blob-type": "BlockBlob",
            "Content-Type": "application/octet-stream",
            "Content-MD5": base64.b64encode(hashlib.md5(data).digest()).decode(),  # Azure refuses the upload if it doesn't match
        },
        timeout=300,
    )
    if r.status_code != 201:
        raise BackupError(f"uploading {name} failed: {r.status_code} {r.headers.get('x-ms-error-code', '')}".strip())


def names(now):
    return [f"daily/puckpulse-{now:%Y-%m-%d}.dump", f"monthly/puckpulse-{now:%Y-%m}.dump"]


def back_up(url, container_url=None, folder=None, now=None):
    """Exactly one of container_url and folder."""
    now = now or datetime.now(timezone.utc)
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "puckpulse.dump"
        dump(url, path)
        tables = check(path)
        data = path.read_bytes()
    if folder:
        folder = Path(folder)
        folder.mkdir(mode=0o700, parents=True, exist_ok=True)
        target = folder / f"puckpulse-{now:%Y-%m-%d-%H%M%S}.dump"
        with open(os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as f:
            f.write(data)
        where = str(target)
    else:
        token = storage_token()
        for name in names(now):
            upload(container_url, name, data, token)
        where = " and ".join(names(now))
    logger.info(f"Backed up {tables} tables, {len(data) / 1e6:.1f} MB, to {where}")


def main():
    parser = argparse.ArgumentParser(description="Back up the database.")
    parser.add_argument("--to", metavar="FOLDER", help="a folder on this computer, instead of Azure")
    folder = parser.parse_args().to
    url, container_url = os.getenv("DATABASE_URL"), os.getenv("BACKUP_CONTAINER_URL")
    if not folder and not container_url:
        logger.warning("No backup: BACKUP_CONTAINER_URL isn't set (scripts/setup_backups.sh sets it)")
        return
    try:
        if not url:
            raise BackupError("DATABASE_URL isn't set")
        back_up(url, container_url, folder)
    except (BackupError, requests.RequestException, OSError) as e:
        logger.error(f"Backup failed: {e}")
        sys.exit(1)


if __name__ == "__main__":
    main()

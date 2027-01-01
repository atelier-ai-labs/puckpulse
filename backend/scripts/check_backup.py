"""
Proves that a backup can be restored: loads it into a throwaway Postgres on
this computer, lists what's in it, and throws that Postgres away again. It
never connects to the real database.

Run from backend/ (needs Postgres 18 here; the newest backup needs `az login`):

    .venv/bin/python scripts/check_backup.py --latest
    .venv/bin/python scripts/check_backup.py FILE
"""

import argparse
import json
import subprocess
import sys
import tempfile
from pathlib import Path

ACCOUNT, CONTAINER = "puckpulsebackups", "database"
BIN = Path("/usr/lib/postgresql/18/bin")


def run(*command):
    result = subprocess.run([str(c) for c in command], capture_output=True, text=True)
    if result.returncode != 0:
        sys.exit(f"{Path(str(command[0])).name} failed:\n{result.stderr.strip()[-1500:]}")
    return result.stdout


def download_latest(folder):
    az = ["az", "storage", "blob"]
    where = ["--account-name", ACCOUNT, "--container-name", CONTAINER, "--auth-mode", "login"]
    found = json.loads(run(*az, "list", *where, "--prefix", "daily/", "--query", "[].name", "-o", "json"))
    if not found:
        sys.exit("There are no backups yet.")
    name = max(found)  # the date is in the name
    path = Path(folder) / Path(name).name
    run(*az, "download", *where, "--name", name, "--file", path, "--no-progress", "-o", "none")
    return path


def restore(backup, folder):
    """Row counts by table, from a Postgres that only listens on a socket inside folder."""
    data, options = Path(folder) / "data", f"-c listen_addresses='' -k {folder}"
    run(BIN / "initdb", "-D", data, "-U", "check", "-A", "trust", "-E", "UTF8", "--locale=C.UTF-8")
    run(BIN / "pg_ctl", "-D", data, "-o", options, "-l", Path(folder) / "log", "-w", "start")
    try:
        at = ["-h", folder, "-U", "check"]
        run(BIN / "createdb", *at, "puckpulse")
        run(BIN / "pg_restore", *at, "-d", "puckpulse", "--no-owner", "--no-privileges", "--exit-on-error", backup)
        psql = [BIN / "psql", *at, "-d", "puckpulse", "-XAt", "-c"]
        tables = run(*psql, "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1").split()
        counts = run(*psql, " UNION ALL ".join(f"SELECT '{t} ' || count(*) FROM public.\"{t}\"" for t in tables)).splitlines()
        return {t: int(n) for t, n in (line.split() for line in counts)}
    finally:
        run(BIN / "pg_ctl", "-D", data, "-m", "fast", "-w", "stop")


def main():
    parser = argparse.ArgumentParser(description="Prove that a backup can be restored.")
    which = parser.add_mutually_exclusive_group(required=True)
    which.add_argument("file", nargs="?", type=Path)
    which.add_argument("--latest", action="store_true", help="the newest backup in Azure")
    parser.add_argument("--json", action="store_true", help="only the row counts, as JSON")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="ppcheck") as folder:
        backup = download_latest(folder) if args.latest else args.file.resolve()
        counts = restore(backup, folder)
    if args.json:
        print(json.dumps(counts))
        return
    for table, rows in counts.items():
        print(f"{rows:>8}  {table}")
    print(f"\n{backup.name} restores: {len(counts)} tables, {sum(counts.values())} rows.")


if __name__ == "__main__":
    main()

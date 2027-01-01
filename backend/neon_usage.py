"""
Warns before the database's monthly allowance runs out, rather than after.

Neon's free plan gives a project 100 compute hours and 5 GB of transfer a
month. When either is used up the database is off until the 1st: that happened
on 2026-12-30. Each morning this asks Neon how much is gone, and pushes to the
creator's devices when a limit is close (75% or 90% used) or, from the third day on,
when the month's pace so far would run out before it ends.

The same warning isn't repeated for 3 days (push_events_sent, which the live
notifier prunes). A quiet morning never touches the database.

Needs NEON_API_KEY (a key for this one project: Neon console, organization
settings, API keys, project-scoped) and NEON_PROJECT_ID. Without them it says
so in the log and does nothing. Runs on the notifier function.
"""

import os
from datetime import datetime, timedelta, timezone

import psycopg2
import requests
from dotenv import load_dotenv

import notify_live_games as nlg
from logging_config import setup_logging

load_dotenv()
logger = setup_logging("neon_usage", log_to_file=False)

PROJECT_URL = "https://console.neon.tech/api/v2/projects/{id}"
# (what to call it, the field in Neon's answer, units per hour/GB, the free plan's monthly limit)
ALLOWANCES = (
    ("compute hours", "compute_time_seconds", 3600, 100),
    ("GB of transfer", "data_transfer_bytes", 1e9, 5),
)
CLOSE = (0.9, 0.75)
PACE_AFTER = timedelta(days=3)  # before that, one busy day looks like a trend


def _time(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def warnings(project, now):
    """[(key, text)] for what's close to its limit or on its way there. At most one per allowance."""
    start, end = _time(project["consumption_period_start"]), _time(project["consumption_period_end"])
    found = []
    for name, field, unit, limit in ALLOWANCES:
        used = project[field] / unit
        level = next((c for c in CLOSE if used >= c * limit), None)
        runs_out = start + (now - start) * (limit / used) if used > 0 else end
        early = now - start >= PACE_AFTER and runs_out < end
        if not level and not early:
            continue
        when = f"At this pace it runs out around {runs_out.astimezone(nlg.EASTERN):%b %-d}." if runs_out < end else "At this pace it lasts the month."
        found.append((f"neon:{start:%Y-%m}:{field}:{level or 'pace'}", f"{used:.1f} of {limit} {name} used. {when}"))
    return found


def main(now=None, get=requests.get):
    """Returns how many pushes went out."""
    now = now or datetime.now(timezone.utc)
    key, project_id = os.getenv("NEON_API_KEY"), os.getenv("NEON_PROJECT_ID")
    if not key or not project_id:
        logger.info("Neon usage isn't checked: NEON_API_KEY or NEON_PROJECT_ID isn't set")
        return 0
    try:
        r = get(PROJECT_URL.format(id=project_id), headers={"Authorization": f"Bearer {key}", "Accept": "application/json"}, timeout=30)
        r.raise_for_status()
        project = r.json()["project"]
        found = warnings(project, now)
    except (requests.RequestException, KeyError, ValueError) as exc:
        logger.warning("Couldn't read Neon's usage (%s)", type(exc).__name__)
        return 0
    logger.info("Neon this month: %s", ", ".join(f"{project[f] / u:.1f} of {limit} {name}" for name, f, u, limit in ALLOWANCES))
    if not found:
        return 0
    sent = 0
    with psycopg2.connect(nlg.DATABASE_URL) as conn, conn.cursor() as cur:
        fresh = nlg.claim(cur, [k for k, _ in found])
        conn.commit()
        for event, text in found:
            if event not in fresh:
                continue
            payload = {"title": "PuckPulse's database is running low", "body": text, "url": "/", "tag": event.replace(":", "-")}
            sent += sum(nlg.deliver(cur, event, sub, payload, 12 * 3600) for sub in nlg.creators(cur))
            logger.warning("%s", text)
    return sent


if __name__ == "__main__":
    main()

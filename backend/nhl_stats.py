"""
The NHL's stats API (api.nhle.com/stats/rest), one report at a time.

On 2026-12-18 the NHL started refusing any request that isn't shaped like
the ones its own stats website sends ("Unsupported request (SEASON)",
"(PAGINATION)", "(SORT)", "(CANONICAL_ORDER)", "(PARAM)"), which broke
the nightly ingest. What it accepts, found by trial against the live API:

- the parameters isAggregate, isGame, sort, start, limit, cayenneExp, in
  that order, all of them;
- a sort (sorting by the row's own id works for every report);
- at most 100 rows a page (limit=-1, "everything", is refused);
- the season as a range, "gameTypeId=2 and seasonId<=S and seasonId>=S",
  in exactly that order.

Paging means ~9 requests per skater report where there used to be one, and
back-to-back runs got "429 Too Many Requests", so pages are spaced out and
a 429 waits (Retry-After if given) and tries again.
"""

import json
import time
from urllib.parse import quote

import requests

BASE_URL = "https://api.nhle.com/stats/rest/en/"
PAGE = 100
PAUSE = 0.5          # seconds between pages
RETRY_WAITS = (5, 15, 45)  # seconds to wait after each 429 before giving up


def report_url(report, season, key="playerId", start=0):
    """One page of `report` (e.g. "skater/summary") for the regular season `season` (e.g. "20262027")."""
    sort = json.dumps([{"property": key, "direction": "ASC"}], separators=(",", ":"))
    where = f"gameTypeId=2 and seasonId<={season} and seasonId>={season}"
    return (f"{BASE_URL}{report}?isAggregate=false&isGame=false&sort={quote(sort, safe='')}"
            f"&start={start}&limit={PAGE}&cayenneExp={quote(where, safe='')}")


def _get(url, get, timeout, sleep):
    for wait in (*RETRY_WAITS, None):
        response = get(url, timeout=timeout)
        if getattr(response, "status_code", 200) != 429 or wait is None:
            response.raise_for_status()
            return response.json()
        after = (getattr(response, "headers", None) or {}).get("Retry-After", "")
        sleep(int(after) if after.isdigit() else wait)


def fetch(report, season, key="playerId", get=None, timeout=60, sleep=time.sleep):
    """Every row of `report` for regular season `season`, page by page. `key` is the row's id: playerId or teamId."""
    get = get or requests.get
    rows = []
    while True:
        if rows:
            sleep(PAUSE)
        body = _get(report_url(report, season, key, start=len(rows)), get, timeout, sleep)
        page = body.get("data") or []
        rows += page
        if len(page) < PAGE or len(rows) >= (body.get("total") or 0):
            return rows

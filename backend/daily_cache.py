"""
Small in-process TTL cache for read endpoints whose data changes once a day
(the daily ingest runs at 06:00 UTC). Each API replica keeps its own copy.

- Entries expire after DAILY_CACHE_TTL_SECONDS (default 600 = 10 minutes).
- What only the nightly ingest writes (@nightly_cached) keeps longer: until the
  next ingest, at most NIGHTLY_CACHE_MAX_SECONDS (default 86400 = a day).
  Every miss wakes Neon for 5 minutes, which counts against the free plan's
  compute hours. While the ingest may be running it's the usual 10 minutes:
  it writes the standings first and the odds many minutes later, so a longer
  entry made in between would show yesterday's odds all morning.
- At most DAILY_CACHE_MAX_ENTRIES (default 512) entries, least recently used
  evicted first, so cycling query strings can't grow memory without bound.
- Thread safe: FastAPI runs sync endpoints in a thread pool, so all access
  goes through one lock. A miss computes outside the lock (two concurrent
  misses may both hit the DB once; the later result wins -- harmless).
- Only successful results are stored; an exception (404, DB error) is never
  cached.
- What only the ingest writes outlives its time (stale_ok): when the database
  can't be reached, the last copy is served instead of an error. Neon's free
  plan switched it off for a day on 2026-12-30.
- Player pages (@player_cached) have a shelf of their own, big enough for
  everyone and compressed (84 MB as Python objects, a few MB packed), because
  api.py prepares them all after the ingest.
- DAILY_CACHE_DISABLED=1 (or true/yes) turns it off: every call computes.
"""

import functools
import inspect
import os
import pickle
import threading
import time
import zlib
from collections import OrderedDict
from datetime import datetime, timedelta, timezone

import psycopg2
from starlette.requests import Request
from starlette.responses import Response


def _env_disabled():
    return (os.environ.get("DAILY_CACHE_DISABLED") or "").strip().lower() in ("1", "true", "yes", "on")


def database_down(exc):
    """Whether this is the database not answering, or an endpoint's HTTPException made from that."""
    down = (psycopg2.OperationalError, psycopg2.InterfaceError)
    return isinstance(exc, down) or isinstance(exc.__cause__, down)


def _pack(value):
    return zlib.compress(pickle.dumps(value, pickle.HIGHEST_PROTOCOL), 6)


def _unpack(data):
    return pickle.loads(zlib.decompress(data))  # only ever our own, from memory


class TTLCache:
    def __init__(self, ttl_seconds=600.0, max_entries=256, enabled=True, clock=time.monotonic, max_packed=3500):
        self.ttl_seconds = ttl_seconds
        self.max_entries = max_entries
        self.max_packed = max_packed
        self.enabled = enabled
        self._clock = clock
        self._data: OrderedDict = OrderedDict()  # key -> (expires_at, value)
        self._packed: OrderedDict = OrderedDict()  # the same, with packed values
        self._lock = threading.Lock()

    def get_or_compute(self, key, compute, ttl=None, stale_ok=False, packed=False):
        """
        `ttl`: a function giving this entry's seconds, called once it's computed (default: ttl_seconds).
        `stale_ok`: if the database is down, an expired value is better than none.
        """
        if not self.enabled:
            return compute()
        shelf, limit = (self._packed, self.max_packed) if packed else (self._data, self.max_entries)
        now = self._clock()
        with self._lock:
            hit = shelf.get(key)
            if hit is not None:
                if hit[0] > now or stale_ok:
                    shelf.move_to_end(key)
                else:
                    del shelf[key]
        if hit is not None and hit[0] > now:
            return _unpack(hit[1]) if packed else hit[1]
        try:
            value = compute()
        except Exception as exc:
            if hit is not None and stale_ok and database_down(exc):
                return _unpack(hit[1]) if packed else hit[1]
            raise
        entry = (self._clock() + (self.ttl_seconds if ttl is None else ttl()), _pack(value) if packed else value)
        with self._lock:
            shelf[key] = entry
            shelf.move_to_end(key)
            while len(shelf) > limit:
                shelf.popitem(last=False)
        return value

    def expire(self):
        """New data is in: everything is computed again when next asked for, and only kept in case the database goes down."""
        with self._lock:
            for shelf in (self._data, self._packed):
                for key, (_, value) in shelf.items():
                    shelf[key] = (float("-inf"), value)

    def clear(self):
        with self._lock:
            self._data.clear()
            self._packed.clear()

    def __len__(self):
        with self._lock:
            return len(self._data) + len(self._packed)


cache = TTLCache(
    ttl_seconds=float(os.environ.get("DAILY_CACHE_TTL_SECONDS") or "600"),
    max_entries=int(os.environ.get("DAILY_CACHE_MAX_ENTRIES") or "512"),
    enabled=not _env_disabled(),
)


INGEST_HOUR_UTC = 6
INGEST_DONE_UTC = 8  # the job gets 30 minutes, and one retry
NIGHTLY_MAX_SECONDS = float(os.environ.get("NIGHTLY_CACHE_MAX_SECONDS") or "86400")


def nightly_ttl(now=None):
    """Seconds to keep something only the nightly ingest changes: until it next runs, or briefly while it may be running."""
    now = now or datetime.now(timezone.utc)
    if INGEST_HOUR_UTC <= now.hour < INGEST_DONE_UTC:
        return cache.ttl_seconds
    ingest = now.replace(hour=INGEST_HOUR_UTC, minute=0, second=0, microsecond=0)
    if ingest <= now:
        ingest += timedelta(days=1)
    return min(NIGHTLY_MAX_SECONDS, (ingest - now).total_seconds())


def daily_cached(func, ttl=None, **how):
    """
    Cache an endpoint's result in `cache`, keyed by the endpoint and its
    arguments (a query parameter like ?view=table or ?sort_by=... gets its own
    entry; the Request object a rate-limited endpoint takes is left out of the
    key). Put it directly above the function, under @app.get and
    @limiter.limit, so rate limits still apply to cached responses.
    Exceptions propagate and are never cached. A Response the endpoint builds
    itself is stored as its parts and rebuilt per request, so no two requests
    share one Response object.
    """
    store = cache  # the object api.py imports, even if this module is reloaded later
    signature = inspect.signature(func)

    @functools.wraps(func)  # keeps the signature FastAPI reads for parameters
    def wrapper(*args, **kwargs):
        # By name, so api.py's own player_detail(8478402) is the same entry as a visitor's
        given = signature.bind(*args, **kwargs).arguments
        key = (func.__name__,) + tuple(sorted((k, v) for k, v in given.items() if not isinstance(v, Request)))
        value = store.get_or_compute(key, lambda: _storable(func(*args, **kwargs)), ttl, **how)
        return _servable(value)
    return wrapper


def nightly_cached(func):
    """daily_cached, kept until the next ingest. Only for data nothing but the nightly ingest writes."""
    return daily_cached(func, nightly_ttl, stale_ok=True)


def player_cached(func):
    """nightly_cached, for one player's page: on the packed shelf, which has room for every player."""
    return daily_cached(func, nightly_ttl, stale_ok=True, packed=True)


class _StoredResponse:
    __slots__ = ("body", "status_code", "media_type", "headers")

    def __init__(self, response):
        self.body = response.body
        self.status_code = response.status_code
        self.media_type = response.media_type
        self.headers = {k: v for k, v in response.headers.items() if k.lower() != "content-length"}


def _storable(value):
    return _StoredResponse(value) if isinstance(value, Response) else value


def _servable(value):
    if isinstance(value, _StoredResponse):
        return Response(content=value.body, status_code=value.status_code, media_type=value.media_type, headers=value.headers)
    return value

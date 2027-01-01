"""neon_usage: warning before the database's monthly allowance runs out."""

from datetime import datetime, timezone
from types import SimpleNamespace

import pytest

import neon_usage as nu

NOW = datetime(2027, 1, 11, 0, 0, tzinfo=timezone.utc)  # 10 days in


def project(hours=20.0, gigabytes=0.5):
    return {"consumption_period_start": "2027-01-01T00:00:00Z", "consumption_period_end": "2027-02-01T00:00:00Z",
            "compute_time_seconds": int(hours * 3600), "data_transfer_bytes": int(gigabytes * 1e9)}


def test_a_month_that_fits_says_nothing():
    assert nu.warnings(project(hours=32), NOW) == []  # 3.2 a day is 99 in 31 days


def test_the_pace_is_warned_about_long_before_the_limit():
    ((key, text),) = nu.warnings(project(hours=40), NOW)
    assert key == "neon:2027-01:compute_time_seconds:pace"
    assert text == "40.0 of 100 compute hours used. At this pace it runs out around Jan 25."


def test_one_busy_first_day_is_not_a_trend():
    assert nu.warnings(project(hours=10), datetime(2027, 1, 2, tzinfo=timezone.utc)) == []


@pytest.mark.parametrize("hours, level", [(76, "0.75"), (91, "0.9")])
def test_close_to_the_limit_even_if_it_lasts(hours, level):
    ((key, text),) = nu.warnings(project(hours=hours), datetime(2027, 1, 31, tzinfo=timezone.utc))
    assert key.endswith(level) and "lasts the month" in text


def test_transfer_counts_too():
    ((key, text),) = nu.warnings(project(gigabytes=4.6), NOW)
    assert "data_transfer_bytes" in key and text.startswith("4.6 of 5 GB")


class TestMain:
    @pytest.fixture
    def setup(self, monkeypatch):
        monkeypatch.setenv("NEON_API_KEY", "k")
        monkeypatch.setenv("NEON_PROJECT_ID", "p")
        state = SimpleNamespace(connected=0, pushed=[], claimed=set())

        class Conn:
            def __enter__(self): return self
            def __exit__(self, *a): return False
            def cursor(self): return self
            def commit(self): pass

        def connect(url):
            state.connected += 1
            return Conn()
        monkeypatch.setattr(nu.psycopg2, "connect", connect)
        monkeypatch.setattr(nu.nlg, "claim", lambda cur, keys: {k for k in keys if k not in state.claimed})
        monkeypatch.setattr(nu.nlg, "creators", lambda cur: ["phone"])
        monkeypatch.setattr(nu.nlg, "deliver", lambda cur, key, sub, payload, ttl: state.pushed.append(payload) or True)
        return state

    def answer(self, **kw):
        return lambda url, headers, timeout: SimpleNamespace(raise_for_status=lambda: None, json=lambda: {"project": project(**kw)})

    def test_a_quiet_morning_leaves_the_database_asleep(self, setup):
        assert nu.main(NOW, self.answer()) == 0 and setup.connected == 0

    def test_pushes_once(self, setup):
        assert nu.main(NOW, self.answer(hours=40)) == 1
        assert "runs out around Jan 25" in setup.pushed[0]["body"]
        setup.claimed.add("neon:2027-01:compute_time_seconds:pace")
        assert nu.main(NOW, self.answer(hours=41)) == 0

    def test_without_a_key_it_does_nothing(self, setup, monkeypatch):
        monkeypatch.delenv("NEON_API_KEY")
        assert nu.main(NOW, lambda *a, **k: pytest.fail("asked")) == 0

    def test_neon_being_unreachable_is_not_an_error(self, setup):
        def down(*args, **kwargs):
            raise nu.requests.ConnectionError
        assert nu.main(NOW, down) == 0

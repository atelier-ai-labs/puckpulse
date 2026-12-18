"""nhl_stats.py: the request shape the NHL's stats API accepts since 2026-12-18, and paging."""

from urllib.parse import parse_qsl, urlsplit

import nhl_stats


class Resp:
    def __init__(self, rows, total, status_code=200, headers=None):
        self.body = {"data": rows, "total": total}
        self.status_code, self.headers = status_code, headers or {}

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError(self.status_code)

    def json(self):
        return self.body


def test_url_has_the_nhl_sites_shape():
    url = nhl_stats.report_url("skater/summary", "20262027", start=200)
    assert url.startswith("https://api.nhle.com/stats/rest/en/skater/summary?")
    params = parse_qsl(urlsplit(url).query)
    # all six, in the NHL site's order; any other order or a missing one is "Unsupported request"
    assert [k for k, _ in params] == ["isAggregate", "isGame", "sort", "start", "limit", "cayenneExp"]
    p = dict(params)
    assert p["sort"] == '[{"property":"playerId","direction":"ASC"}]'
    assert (p["start"], p["limit"]) == ("200", "100")  # limit=-1 is refused now
    assert p["cayenneExp"] == "gameTypeId=2 and seasonId<=20262027 and seasonId>=20262027"
    assert " " not in url and "<" not in url


def test_team_reports_sort_by_team():
    assert "teamId" in nhl_stats.report_url("team/summary", 19851986, key="teamId")


def test_fetch_pages_until_total():
    seen = []

    def get(url, timeout):
        start = int(dict(parse_qsl(urlsplit(url).query))["start"])
        seen.append(start)
        return Resp([{"playerId": i} for i in range(start, min(start + 100, 250))], 250)

    rows = nhl_stats.fetch("skater/bios", "20262027", get=get, sleep=lambda s: None)
    assert [r["playerId"] for r in rows] == list(range(250)) and seen == [0, 100, 200]


def test_fetch_stops_on_an_exact_multiple_without_an_empty_page():
    seen = []

    def get(url, timeout):
        start = int(dict(parse_qsl(urlsplit(url).query))["start"])
        seen.append(start)
        return Resp([{"playerId": i} for i in range(start, start + 100)], 200)

    assert len(nhl_stats.fetch("skater/bios", "20262027", get=get, sleep=lambda s: None)) == 200 and seen == [0, 100]


def test_fetch_of_an_empty_season():
    assert nhl_stats.fetch("team/summary", 20042005, key="teamId", get=lambda url, timeout: Resp([], 0)) == []


def test_a_429_waits_and_tries_again():
    answers = [Resp([], 0, 429, {"Retry-After": "7"}), Resp([], 0, 429), Resp([{"teamId": 1}], 1)]
    waits = []
    rows = nhl_stats.fetch("team/summary", "20262027", key="teamId",
                           get=lambda url, timeout: answers.pop(0), sleep=waits.append)
    assert rows == [{"teamId": 1}] and waits == [7, nhl_stats.RETRY_WAITS[1]]


def test_a_429_that_never_clears_fails():
    import pytest
    with pytest.raises(RuntimeError):
        nhl_stats.fetch("team/summary", "20262027", key="teamId",
                        get=lambda url, timeout: Resp([], 0, 429), sleep=lambda s: None)

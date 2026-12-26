"""
Player impact relative to league and team peers (PP-023).

The one place the exploration's numbers are worked out. The API serves the
result unchanged (`GET /players/impact`), and both the plain-language path
and the exact-values table on /explore/player-impact read the same row, so
no figure is calculated twice. The player page's percentiles
(api._advanced_percentiles) use the same helpers and qualification floor.

Source: `player_advanced_stats` (ingest_advanced_stats.py), regular season,
5-on-5 only, skaters only:
  - icetime_seconds    NHL stats API 5-on-5 time on ice per game x games played
  - xgoals_for/against PuckPulse xG of every unblocked 5-on-5 shot for and against
                       while he was on the ice (shift charts), summed per game
  - individual_xgoals  PuckPulse xG of his own unblocked 5-on-5 shots
See docs/PP-023-player-impact.md for definitions, rules and limitations.

Every value is computed from unrounded season totals and returned unrounded:
rounding is for display only.
"""

FLOOR_SHARE_OF_MEDIAN = 1 / 3  # qualify with at least a third of the median skater's 5-on-5 minutes
MIN_LEAGUE_PEERS = 20  # fewer qualifying skaters in the position group: no league percentile
MIN_TEAM_PEERS = 3  # fewer qualifying teammates in the position group: no team rank
METRICS = ("xg_share", "ixg60")
GROUP_LABELS = {"F": "forwards", "D": "defensemen"}
SKATER_POSITIONS = {"C", "L", "R", "D", "F", "LW", "RW"}


def _num(value):
    return float(value) if value is not None else None


def xg_share(xgf, xga):
    """On-ice xG share, 0-100: 100 x xGF / (xGF + xGA). None without both totals or with no chances at all."""
    xgf, xga = _num(xgf), _num(xga)
    if xgf is None or xga is None or xgf + xga <= 0:
        return None
    return 100 * xgf / (xgf + xga)


def ixg_per_60(ixg, seconds):
    """Individual xG per 60 minutes: ixG x 3600 / seconds. None with no (or zero) ice time."""
    ixg = _num(ixg)
    if ixg is None or not seconds or seconds <= 0:
        return None
    return ixg * 3600 / seconds


def qualification_floor(seconds):
    """
    The 5-on-5 seconds a skater needs to be ranked: a third of the season's
    median, over every skater with any ice time (upper median for an even
    count, as the player page has always used). 0 with no skaters.
    """
    times = sorted(s for s in seconds if s and s > 0)
    return times[len(times) // 2] * FLOOR_SHARE_OF_MEDIAN if times else 0


def percentile(value, values):
    """Share of values below this one, ties counting half, 0-100 (unrounded). None without a value or peers."""
    values = [v for v in values if v is not None]
    if value is None or not values:
        return None
    below = sum(v < value for v in values)
    ties = sum(v == value for v in values)
    return 100 * (below + 0.5 * ties) / len(values)


def league_percentile(value, values):
    """Only rank metrics with a sufficiently large, measured peer group."""
    pool = [v for v in values if v is not None]
    return percentile(value, pool) if len(pool) >= MIN_LEAGUE_PEERS else None


def rank(value, values):
    """(rank, tied) best-first, ties sharing the better rank (1, 2, 2, 4). None without a value."""
    values = [v for v in values if v is not None]
    if value is None:
        return None, False
    return 1 + sum(v > value for v in values), sum(v == value for v in values) > 1


def group_of(position_code):
    return "D" if position_code == "D" else "F"


def build(rows, season_id):
    """
    The exploration for one season, from player_advanced_stats rows joined
    to players (player_id, first_name, last_name, team_abbrev, position_code,
    season_id, games_played, icetime_seconds, xgoals_for, xgoals_against,
    individual_xgoals, updated_at).

    Rows from another season and goalies are left out and counted, never
    mixed in. A skater under the floor keeps his values with
    sample "low_minutes"; his ranks are None, and he isn't in anyone's peer group.
    """
    excluded = {"other_season": 0, "goalies": 0, "unknown_position": 0}
    players = []
    for r in rows:
        if r.get("season_id") != season_id:
            excluded["other_season"] += 1
            continue
        if r.get("position_code") == "G":
            excluded["goalies"] += 1
            continue
        if r.get("position_code") not in SKATER_POSITIONS:
            excluded["unknown_position"] += 1
            continue
        seconds = r.get("icetime_seconds") or 0
        players.append({
            "player_id": r["player_id"],
            "name": f"{r.get('first_name', '')} {r.get('last_name', '')}".strip(),
            "team_abbrev": r.get("team_abbrev"),
            "position_code": r.get("position_code"),
            "group": group_of(r.get("position_code")),
            "season_id": season_id,
            "games_played": r.get("games_played"),
            "toi_seconds": seconds,
            "xgf": _num(r.get("xgoals_for")),
            "xga": _num(r.get("xgoals_against")),
            "ixg": _num(r.get("individual_xgoals")),
            "values": {
                "xg_share": xg_share(r.get("xgoals_for"), r.get("xgoals_against")),
                "ixg60": ixg_per_60(r.get("individual_xgoals"), seconds),
            },
        })

    floor = qualification_floor(p["toi_seconds"] for p in players)
    for p in players:
        p["qualified"] = p["toi_seconds"] > 0 and p["toi_seconds"] >= floor
        p["sample"] = "ok" if p["qualified"] else ("no_minutes" if p["toi_seconds"] <= 0 else "low_minutes")

    qualified = [p for p in players if p["qualified"]]
    pools = {
        (g, m): [p["values"][m] for p in qualified if p["group"] == g and p["values"][m] is not None]
        for g in GROUP_LABELS for m in METRICS
    }
    team_pools = {}
    for p in qualified:
        for m in METRICS:
            if p["team_abbrev"] and p["values"][m] is not None:
                team_pools.setdefault((p["team_abbrev"], p["group"], m), []).append(p["values"][m])

    for p in players:
        metrics = {}
        for m in METRICS:
            value = p["values"][m]
            league = pools[(p["group"], m)]
            team = team_pools.get((p["team_abbrev"], p["group"], m), [])
            ranked = p["qualified"] and value is not None
            team_ok = ranked and len(team) >= MIN_TEAM_PEERS
            team_rank, tied = rank(value, team) if team_ok else (None, False)
            metrics[m] = {
                "value": value,
                "league_percentile": league_percentile(value, league) if ranked else None,
                "league_peers": len(league),
                "team_rank": team_rank,
                "team_tied": tied,
                "team_peers": len(team),
            }
        p["metrics"] = metrics
        del p["values"]

    def order(p):
        share = p["metrics"]["xg_share"]["value"]
        return (not p["qualified"], share is None, -(share or 0), p["name"])

    players.sort(key=order)
    as_of = max((r.get("updated_at") for r in rows if r.get("updated_at") and r.get("season_id") == season_id), default=None)
    return {
        "season_id": season_id,
        "as_of": as_of.isoformat() if hasattr(as_of, "isoformat") else as_of,
        "rules": {
            "floor_seconds": floor,
            "floor_share_of_median": FLOOR_SHARE_OF_MEDIAN,
            "min_league_peers": MIN_LEAGUE_PEERS,
            "min_team_peers": MIN_TEAM_PEERS,
        },
        "groups": {
            g: {"label": label, "players": sum(p["group"] == g for p in players),
                "qualified": sum(p["group"] == g for p in qualified)}
            for g, label in GROUP_LABELS.items()
        },
        "excluded": excluded,
        "players": players,
    }

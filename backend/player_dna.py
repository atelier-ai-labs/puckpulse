"""
Player DNA (PP-031): matched linemate splits and individual shot locations,
both 5-on-5 and regular season. Calculations only; ingest_player_dna.py
stores the results nightly and GET /players/{id}/dna serves them.

Linemate splits
  One teammate's on-ice xG share with the selected player beside him, next to
  that same teammate's share without him, over the same games. The source is
  war_v2_games, where the nightly war.py step keeps every game's 5-on-5
  stints (rapm_stints.stints: the ten skaters, seconds, xG and unblocked
  attempts) and each dressed skater's club.

  - Matched game: both had 5-on-5 time for the same club in it. A traded pair
    gets one split per club, never a blend.
  - Manpower: a stint is five skaters and a goalie a side by the shift chart,
    and its shots are 5-on-5 by the play-by-play's situation code. Power
    plays, empty nets and 3-on-3 overtime are in neither half.
  - Shift boundaries: a player is on for start < t <= end, so a shot at a
    change belongs to the group that was out (rapm_stints).
  - Missing shifts: a game without a chart is left out, and so is one whose
    chart looks incomplete: a regulation period with no 5-on-5 time, or
    stints that hold under MIN_CAPTURE of the 5-on-5 unblocked attempts
    ingest_xg.py counted from the play-by-play alone (team_game_5v5).
  - Sample: MIN_ATTEMPTS unblocked attempts (both teams) in each half, or the
    split isn't served.

Shot locations
  His own unblocked 5-on-5 attempts, turned so he always attacks the net at
  x = +89. Same events and rink limits as GET /games/{id}/shot-map, which
  instead fixes the home team attacking right. An attempt without a usable
  location is kept with no coordinates, so it is counted but never placed.
"""

import math
from collections import Counter, defaultdict
from itertools import combinations

import player_impact
import xg_model as xm

FIVE_ON_FIVE = "1551"
REGULATION = {1, 2, 3}
MIN_ATTEMPTS = 35  # in each half: about 25 minutes of 5-on-5 (the approved prototype's rule)
MIN_CAPTURE = 0.90  # share of a game's 5-on-5 attempts its stints must hold
RULES = {"min_attempts": MIN_ATTEMPTS, "min_capture": MIN_CAPTURE}
SECONDS, XGF, XGA, ATTEMPTS, GAMES = range(5)


# --- linemate splits -------------------------------------------------------------

def _valid_stint(stint, club_of):
    """Five different skaters of one club against five of the other, for a positive length that matches its clock."""
    sides = (stint["home"], stint["away"])
    if stint["seconds"] <= 0 or stint["seconds"] != stint["end"] - stint["start"]:
        return False
    if any(len(side) != 5 or len(set(side)) != 5 for side in sides):
        return False
    home, away = ({club_of.get(pid) for pid in side} for side in sides)
    return len(home) == len(away) == 1 and None not in home | away and home != away


def usable_stints(stints, club_of, attempts):
    """
    (stints, None), or ([], why the game can't be used). `attempts` is the
    game's 5-on-5 unblocked attempts by both teams from the play-by-play;
    None (not stored) can't be checked, so the game is left out.
    """
    if not stints:
        return [], "missing_shifts"
    valid = [s for s in stints if _valid_stint(s, club_of)]
    placed = sum(s["home_shots"] + s["away_shots"] for s in valid)
    if not attempts or placed < MIN_CAPTURE * attempts or not REGULATION <= {s["period"] for s in valid}:
        return [], "incomplete_shifts"
    return valid, None


def _add(total, line):
    for i, value in enumerate(line):
        total[i] += value


def game_exposure(stints):
    """({player: totals}, {(a, b): totals together, a < b}), totals = [seconds, xGF, xGA, attempts]."""
    alone, pairs = defaultdict(lambda: [0, 0.0, 0.0, 0]), defaultdict(lambda: [0, 0.0, 0.0, 0])
    for s in stints:
        for side, other in (("home", "away"), ("away", "home")):
            line = (s["seconds"], s[f"{side}_xg"], s[f"{other}_xg"], s["home_shots"] + s["away_shots"])
            for pid in s[side]:
                _add(alone[pid], line)
            for pair in combinations(sorted(s[side]), 2):
                _add(pairs[pair], line)
    return alone, pairs


def _teammates(players):
    """Ordered pairs of the same club, from {player: club}."""
    clubs = defaultdict(list)
    for pid, club in players.items():
        clubs[club].append(pid)
    for club, pids in clubs.items():
        for player in pids:
            for mate in pids:
                if player != mate:
                    yield player, mate, club


def _half(total):
    # Stints carry xG to four places; rounding the sums there drops only float noise from the subtraction.
    xgf, xga = max(0.0, round(total[XGF], 4)), max(0.0, round(total[XGA], 4))
    return {"toi_seconds": total[SECONDS], "games": total[GAMES], "attempts": total[ATTEMPTS],
            "xgf": xgf, "xga": xga, "xg_share": player_impact.xg_share(xgf, xga)}


def linemates(games, attempts):
    """
    {player_id: payload} for a season. `games` yields (game_id, game date,
    war_v2.game_extract()) one at a time, since a season of stints doesn't
    fit in the ingest job's memory; `attempts` is {game_id: 5-on-5 unblocked
    attempts by both teams}.
    """
    together = defaultdict(lambda: [0, 0.0, 0.0, 0, 0])
    apart = defaultdict(lambda: [0, 0.0, 0.0, 0, 0])
    matched, unusable = Counter(), defaultdict(Counter)
    played = defaultdict(Counter)  # player -> {club: usable games with 5-on-5 time}
    dressed = defaultdict(Counter)  # player -> {"games", "missing_shifts", "incomplete_shifts"}
    names, groups, through = {}, {}, None

    for game_id, game_date, extract in games:
        through = max(through, game_date) if through else game_date
        roster = {int(pid): p for pid, p in extract["players"].items() if p.get("team")}
        club_of = {pid: p["team"] for pid, p in roster.items()}
        for pid, p in roster.items():
            names[pid], groups[pid] = p["name"], p["pos"]
            dressed[pid]["games"] += 1
        stints, problem = usable_stints(extract["stints"], club_of, attempts.get(game_id))
        if problem:
            for pid in roster:
                dressed[pid][problem] += 1
            for key in _teammates(club_of):
                unusable[key][problem] += 1
            continue
        alone, pairs = game_exposure(stints)
        for pid in alone:
            played[pid][club_of[pid]] += 1
        for key in _teammates({pid: club_of[pid] for pid in alone}):
            player, mate, _ = key
            both = pairs.get((min(player, mate), max(player, mate)), (0, 0.0, 0.0, 0))
            without = [a - b for a, b in zip(alone[mate], both)]
            _add(together[key], (*both, both[SECONDS] > 0))
            _add(apart[key], (*without, without[SECONDS] > 0))
            matched[key] += 1

    out = {}
    for pid, counts in dressed.items():
        out[pid] = {
            "through": through.isoformat() if hasattr(through, "isoformat") else through,
            "games": {"dressed": counts["games"], "missing_shifts": counts["missing_shifts"],
                      "incomplete_shifts": counts["incomplete_shifts"]},
            "splits": [], "below_sample": 0,
        }
    for key, games_matched in matched.items():
        player, mate, club = key
        if not together[key][SECONDS]:
            continue  # never on the ice together
        halves = _half(together[key]), _half(apart[key])
        if any(h["attempts"] < MIN_ATTEMPTS or h["xg_share"] is None for h in halves):
            out[player]["below_sample"] += 1
            continue
        out[player]["splits"].append({
            "teammate_id": mate, "teammate_name": names[mate], "position_group": groups[mate], "team_abbrev": club,
            "matched_games": games_matched, "together": halves[0], "apart": halves[1],
            "exclusions": {
                "missing_shifts": unusable[key]["missing_shifts"],
                "incomplete_shifts": unusable[key]["incomplete_shifts"],
                "player_out": played[mate][club] - games_matched,  # the teammate played, the selected player didn't
                "other_club": sum(n for other, n in played[mate].items() if other != club),
            },
        })
    for payload in out.values():
        payload["splits"].sort(key=lambda s: (-s["together"]["toi_seconds"], s["teammate_name"]))
    return out


# --- individual shot locations ---------------------------------------------------

def _shot_plays(pbp):
    """All unblocked shot plays before the shootout, including unlocated ones."""
    for play in pbp.get("plays", []):
        if (play.get("periodDescriptor") or {}).get("periodType") == "SO":
            return
        if play.get("typeDescKey") in xm.SHOT_EVENTS:
            yield play


def attacking_location(play, is_home):
    """(x, y) with the shooter attacking x = +89, or (None, None) without a known end or on-rink coordinates."""
    side = play.get("homeTeamDefendingSide")
    if side not in ("left", "right") or play.get("details", {}).get("xCoord") is None or play.get("details", {}).get("yCoord") is None:
        return None, None
    flip = 1 if (side == "left") == is_home else -1  # both axes turn, so his left stays his left
    x, y = float(play["details"]["xCoord"]) * flip, float(play["details"]["yCoord"]) * flip
    return (round(x, 2), round(y, 2)) if -100 <= x <= 100 and -42.5 <= y <= 42.5 else (None, None)


def game_shots(pbp, model):
    """Every skater's unblocked 5-on-5 attempts, retaining unlocated events."""
    clubs = {True: pbp["homeTeam"]["abbrev"], False: pbp["awayTeam"]["abbrev"]}
    skaters = {r["playerId"] for r in pbp.get("rosterSpots", []) if r.get("positionCode") != "G"}
    plays = list(_shot_plays(pbp))
    located = [p for p in plays if (p.get("details") or {}).get("xCoord") is not None and (p.get("details") or {}).get("yCoord") is not None]
    model_shots = xm.shots_from_game(pbp)
    if len(model_shots) != len(located):
        raise ValueError("shot play/model alignment changed")
    model_by_play = {id(play): shot for play, shot in zip(located, model_shots)}
    rows = []
    for number, play in enumerate(plays):
        details = play.get("details") or {}
        shot = model_by_play.get(id(play))
        shooter = (details.get("shootingPlayerId") or details.get("scoringPlayerId")) if shot is None else shot["shooter"]
        if str(play.get("situationCode") or "").zfill(4) != FIVE_ON_FIVE or shooter not in skaters:
            continue
        is_home = (details.get("eventOwnerTeamId") == pbp["homeTeam"]["id"]) if shot is None else shot["team_is_home"]
        x, y = attacking_location(play, is_home)
        rows.append({
            "shot_number": number, "player_id": shooter, "team_abbrev": clubs[is_home],
            "opponent": clubs[not is_home], "period": (shot["period"] if shot is not None else (play.get("periodDescriptor") or {}).get("number", 1)),
            "time_in_period": play.get("timeInPeriod"), "event": play["typeDescKey"], "shot_type": details.get("shotType"), "x": x, "y": y,
            "xg": round(xm.predict(shot, model), 5) if shot is not None else None,
        })
    return rows


# --- what the API serves ---------------------------------------------------------

def serve_linemates(payload):
    """The stored payload with its rules, or why there's nothing to compare."""
    base = {"rules": RULES, "splits": [], "below_sample": 0, "games": None, "through": None}
    if payload is None:
        return {**base, "available": False, "reason": "not_stored"}
    games = payload["games"]
    usable = games["dressed"] - games["missing_shifts"] - games["incomplete_shifts"]
    reason = None if payload["splits"] else "small_sample" if usable > 0 else "no_usable_shifts"
    return {**base, **payload, "available": reason is None, "reason": reason}


def serve_shots(rows, games_with_shots):
    """
    His stored shots with their totals. `games_with_shots` is how many games
    ingest_xg.py credited him with 5-on-5 xG of his own, so a map still
    missing games says so.
    """
    shots, unlocated = [], 0
    for r in rows:
        if r["x"] is None or r["y"] is None:
            unlocated += 1
            continue
        x, y = float(r["x"]), float(r["y"])
        shots.append({
            "id": f"{r['game_id']}-{r['shot_number']}", "game_id": r["game_id"], "game_date": r["game_date"],
            "team_abbrev": r["team_abbrev"], "opponent": r["opponent"], "period": r["period"], "time": r["time_in_period"],
            "event": r["event"], "goal": r["event"] == "goal", "shot_type": r["shot_type"], "x": x, "y": y,
            "distance": round(math.hypot(xm.NET_X - x, y), 1), "xg": float(r["xg"]) if r["xg"] is not None else None,
        })
    games = len({r["game_id"] for r in rows})
    reason = None if shots else "no_locations" if rows else "not_stored" if games_with_shots else "no_attempts"
    return {
        "available": reason is None, "reason": reason, "through": max((r["game_date"] for r in rows), default=None),
        "games_stored": games, "games_with_shots": max(games, games_with_shots),
        "attempts": len(rows), "goals": sum(r["event"] == "goal" for r in rows), "xg": sum(float(r["xg"]) for r in rows if r["xg"] is not None),
        "unlocated": unlocated, "shots": shots,
    }

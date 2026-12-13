"""Shot locations must stay paired with the right play and model output."""
import pytest

import api
import xg_model


def attempt(event_id, event="shot-on-goal", period=1, side="right", **fields):
    return {
        "eventId": event_id, "typeDescKey": event,
        "periodDescriptor": {"number": period, "periodType": "SO" if period == 5 else "OT" if period == 4 else "REG"},
        "homeTeamDefendingSide": side, "situationCode": "1551",
        "timeInPeriod": f"01:{event_id:02d}",
        "details": {"eventOwnerTeamId": 1, "xCoord": 71, "yCoord": -12, "shotType": "snap", **fields},
    }


def feed(plays):
    return {
        "gameState": "OFF", "id": 7, "awayTeam": {"id": 1, "abbrev": "NJD"},
        "homeTeam": {"id": 7, "abbrev": "BUF"}, "plays": plays,
        "rosterSpots": [{"playerId": 42, "firstName": {"default": "Stefan"}, "lastName": {"default": "Noesen"}}],
    }


def test_real_model_and_event_alignment(client, monkeypatch):
    game = feed([
        attempt(1, xCoord=None), attempt(2, "blocked-shot"),
        attempt(3, "goal", scoringPlayerId=42), attempt(4, "missed-shot", 2, "left", eventOwnerTeamId=7),
        attempt(5, period=4, side="left", xCoord=-78),
        attempt(6, "goal", 5),
    ])
    game["plays"][4]["situationCode"] = "1560"
    monkeypatch.setattr(api, "game_play_by_play", lambda game_id: game)
    result = client.get("/games/7/shot-map").json()
    assert result["available"]
    shots = result["shots"]
    assert [s["id"] for s in shots] == [3, 4, 5]
    goal, miss, overtime = shots
    assert (goal["x"], goal["y"], goal["player"], goal["team"]) == (-71, 12, "Stefan Noesen", "away")
    assert goal["goal"] and goal["time"] == "01:03"
    assert (miss["team"], miss["x"], miss["y"], miss["event"]) == ("home", 71, -12, "missed-shot")
    assert (overtime["period"], overtime["strength"]) == (4, "EN")
    model = xg_model.load_model()
    for row, shot in zip(shots, xg_model.shots_from_game(game), strict=True):
        assert row["xg"] == pytest.approx(xg_model.predict(shot, model), abs=1e-6)


def test_unavailable_locations_and_feed_errors(client, monkeypatch):
    for payload in ({"gameState": "FUT"}, feed([]), feed([attempt(1, side=None)]), feed([attempt(1, yCoord=90)])):
        monkeypatch.setattr(api, "game_play_by_play", lambda game_id: payload)
        assert client.get("/games/7/shot-map").json()["available"] is False

    def unavailable(game_id):
        raise api.NHLGamesUnavailable("temporarily unavailable")

    monkeypatch.setattr(api, "game_play_by_play", unavailable)
    assert client.get("/games/7/shot-map").status_code == 503
    assert client.get("/games/0/shot-map").status_code == 422

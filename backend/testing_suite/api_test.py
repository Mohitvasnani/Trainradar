"""Endpoint tests. RTT is faked, so no token or network is needed."""

from datetime import datetime

import pytest
from shapely.geometry import LineString

import rtt_client
import server
from api import routes
from services import auth, cache, state

NOW = datetime(2026, 8, 24, 10, 10)
RUN_DATE = "2026-08-24"

# A straight made-up track, so the expected positions are easy to check
TRACK = LineString([(-2.0, 53.0), (-2.2, 53.2)])


def _call(name, crs, arrival=None, departure=None):
    temporal = {}
    if arrival:
        temporal["arrival"] = {"scheduleAdvertised": f"{RUN_DATE}T{arrival}:00"}
    if departure:
        temporal["departure"] = {"scheduleAdvertised": f"{RUN_DATE}T{departure}:00"}
    return {
        "location": {"description": name, "shortCodes": [crs]},
        "temporalData": temporal,
    }


SERVICE = {
    "service": {
        "locations": [
            _call("Manchester Piccadilly", "MAN", departure="10:00"),
            _call("Stockport", "SPT", arrival="10:20"),
        ]
    }
}


def _end(name, key, time):
    return [{
        "location": {"description": name},
        "temporalData": {"scheduleAdvertised": f"{RUN_DATE}T{time}:00"},
    }]


BOARD = {
    "services": [{
        "scheduleMetadata": {
            "identity": "A12345",
            "departureDate": RUN_DATE,
            "trainReportingIdentity": "1A23",
            "operator": {"name": "Northern"},
        },
        "temporalData": {
            "departure": {"realtimeAdvertisedLateness": 4},
            "status": "DEPARTING",
        },
        "origin": _end("Manchester Piccadilly", "departure", "10:00"),
        "destination": _end("Stockport", "arrival", "10:20"),
    }]
}


class FrozenDatetime(datetime):
    @classmethod
    def now(cls, tz=None):
        return NOW.replace(tzinfo=tz)


def _rtt_down(*args, **kwargs):
    raise RuntimeError("RTT is down")


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(rtt_client, "get_location_board", lambda token, code: BOARD)
    monkeypatch.setattr(
        rtt_client, "get_service",
        lambda token, identity, departure_date: SERVICE,
    )
    monkeypatch.setattr(auth, "get_token", lambda: "test-token")
    monkeypatch.setattr(routes, "datetime", FrozenDatetime)

    # Fresh caches for every test, and never load the real rail graph
    monkeypatch.setattr(cache, "_board_cache", {})
    monkeypatch.setattr(cache, "_service_cache", {})
    monkeypatch.setattr(cache, "_route_cache", {("MAN", "SPT"): TRACK})
    monkeypatch.setattr(state, "last_good", [])
    monkeypatch.setattr(state, "_G", None)
    monkeypatch.setattr(state, "_graph_tried", True)

    return server.app.test_client()


def test_status(client):
    res = client.get("/api/status")
    assert res.status_code == 200
    assert res.get_json() == {
        "status": "ok",
        "graphLoaded": False,
        "routesCached": 1,
        "coverage": ["MAN"],
    }


def test_departures(client):
    res = client.get("/api/departures/man")
    assert res.status_code == 200
    assert res.get_json() == {
        "station": "MAN",
        "services": [{
            "uid": "A12345",
            "headcode": "1A23",
            "runDate": RUN_DATE,
            "operator": "Northern",
            "origin": "Manchester Piccadilly",
            "destination": "Stockport",
            "latenessMinutes": 4,
            "isCancelled": False,
            "status": "DEPARTING",
        }],
    }


def test_departures_when_rtt_fails(client, monkeypatch):
    monkeypatch.setattr(rtt_client, "get_location_board", _rtt_down)
    res = client.get("/api/departures/MAN")
    assert res.status_code == 502
    assert res.get_json() == {"error": "could not fetch departures for MAN"}


def test_trains(client):
    res = client.get("/api/trains")
    assert res.status_code == 200
    assert res.get_json() == {
        "coverage": ["MAN"],
        "count": 1,
        "stale": False,
        "trains": [{
            "uid": "A12345",
            "headcode": "1A23",
            "operator": "Northern",
            "runDate": RUN_DATE,
            "origin": "Manchester Piccadilly",
            "destination": "Stockport",
            "callingPoints": ["Manchester Piccadilly", "Stockport"],
            "legFrom": "Manchester Piccadilly",
            "legTo": "Stockport",
            "legFromCrs": "MAN",
            "legToCrs": "SPT",
            "lat": 53.1,
            "lon": -2.1,
            "latenessMinutes": 4,
            "status": "DEPARTING",
            "estimatedAt": "2026-08-24T10:10:00",
            "legElapsedSeconds": 600,
            "legSeconds": 1200,
            "isEstimate": True,
            "isApproximate": False,
        }],
    }


def test_trains_serves_last_good_when_rtt_fails(client, monkeypatch):
    first = client.get("/api/trains").get_json()
    monkeypatch.setattr(cache, "_board_cache", {})
    monkeypatch.setattr(rtt_client, "get_location_board", _rtt_down)

    second = client.get("/api/trains").get_json()
    assert second["stale"] is True
    assert second["trains"] == first["trains"]


def test_leg_reversed(client):
    res = client.get("/api/leg/spt/man")
    assert res.status_code == 200
    assert res.get_json() == {
        "from": "SPT",
        "to": "MAN",
        "coordinates": [[53.2, -2.2], [53.0, -2.0]],
    }


def test_leg_unknown(client):
    res = client.get("/api/leg/AAA/BBB")
    assert res.status_code == 404
    assert res.get_json() == {"error": "no track between AAA and BBB"}


def test_legs_empty_until_trains_fetched(client):
    assert client.get("/api/legs").get_json() == {"legs": []}

    client.get("/api/trains")
    assert client.get("/api/legs").get_json() == {
        "legs": [{
            "from": "MAN",
            "to": "SPT",
            "coordinates": [[53.0, -2.0], [53.2, -2.2]],
        }]
    }


def test_journey(client):
    res = client.get(f"/api/journey/A12345/{RUN_DATE}")
    assert res.status_code == 200
    data = res.get_json()
    assert data["uid"] == "A12345"
    assert data["runDate"] == RUN_DATE
    assert [s["crs"] for s in data["stops"]] == ["MAN", "SPT"]
    assert [s["passed"] for s in data["stops"]] == [True, False]
    assert len(data["legs"]) == 1
    assert data["legs"][0]["from"] == "MAN"
    assert data["legs"][0]["to"] == "SPT"


def test_journey_not_found(client, monkeypatch):
    monkeypatch.setattr(
        rtt_client, "get_service",
        lambda token, identity, departure_date: {"service": {"locations": []}},
    )
    res = client.get(f"/api/journey/A12345/{RUN_DATE}")
    assert res.status_code == 404


def test_journey_when_rtt_fails(client, monkeypatch):
    monkeypatch.setattr(rtt_client, "get_service", _rtt_down)
    res = client.get(f"/api/journey/A12345/{RUN_DATE}")
    assert res.status_code == 502
    assert res.get_json() == {"error": "unable to build A12345"}
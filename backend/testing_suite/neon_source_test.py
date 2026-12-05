from datetime import datetime

from app.find_current_leg import find_live_leg
from services.neon_source import NeonSource, to_service

# crs, arr_min, dep_min, pub_arr, pub_dep, platform
ROWS = [
    ("MAN", None, 1435, None, 1435, "5"),  # departs 23:55
    (None, 1438, 1439, None, None, None),  # no station code
    ("SPT", 1445, None, 1446, None, "2"),  # arrives after midnight
]


def test_shape_and_midnight():
    locations = to_service(ROWS, "2026-12-05")["service"]["locations"]

    assert [l["location"]["shortCodes"][0] for l in locations] == ["MAN", "SPT"]
    first, last = locations
    assert "arrival" not in first["temporalData"]
    assert first["temporalData"]["departure"]["scheduleAdvertised"] == "2026-12-05T23:55:00"
    assert last["temporalData"]["arrival"] == {
        "scheduleInternal": "2026-12-06T00:05:00",
        "scheduleAdvertised": "2026-12-06T00:06:00",
    }


def test_live_leg_is_found():
    service = to_service(ROWS, "2026-12-05")
    a, b = find_live_leg(service, datetime(2026, 12, 6, 0, 1))
    assert (a["crs"], b["crs"]) == ("MAN", "SPT")


def test_missing_train_gives_none():
    assert to_service([], "2026-12-05") is None



class FakeRtt:
    def get_service(self, token, identity, run_date, need_live=False):
        return "rtt"


def ask(source, need_live=False):
    return source.get_service("t", "A1", "2026-12-05", need_live)


def test_uses_database_when_it_has_the_train():
    source = NeonSource(FakeRtt(), load=lambda *a: "neon")
    assert ask(source) == "neon"
    assert source.counts == {"neon": 1}


def test_falls_back_when_live_needed_or_train_missing():
    source = NeonSource(FakeRtt(), load=lambda *a: None)
    assert ask(source, need_live=True) == "rtt"
    assert ask(source) == "rtt"
    assert source.counts == {"need_live": 1, "missing": 1}


def test_leaves_a_failing_database_alone():
    tries = []

    def broken(*a):
        tries.append(1)
        raise TimeoutError

    source = NeonSource(FakeRtt(), load=broken)
    assert ask(source) == "rtt"
    assert ask(source) == "rtt"
    assert len(tries) == 1
    assert source.counts == {"db_error": 1, "db_down": 1}


def test_second_request_comes_from_memory():
    reads = []
    source = NeonSource(FakeRtt(), load=lambda *a: reads.append(1) or "neon")
    assert ask(source) == "neon"
    assert ask(source) == "neon"
    assert len(reads) == 1
    assert source.counts == {"neon": 1, "memory": 1}
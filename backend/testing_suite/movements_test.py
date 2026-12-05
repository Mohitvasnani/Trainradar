from collections import Counter

from scripts.movements_trial import handle, uk_time

STATIONS = {"32000": "MAN"}


def message(kind, **body):
    return {"header": {"msg_type": kind}, "body": body}


def test_movement_is_matched_after_its_activation():
    trains, counts = {}, Counter()
    move = message("0003", train_id="T1", loc_stanox="32000",
                   event_type="ARRIVAL", actual_timestamp="1796486400000")

    assert handle(move, trains, STATIONS, counts) is None
    handle(message("0001", train_id="T1", train_uid="W33516",
                   tp_origin_timestamp="2026-12-05"), trains, STATIONS, counts)
    record = handle(move, trains, STATIONS, counts)

    assert (record["uid"], record["crs"], record["event"]) == ("W33516", "MAN", "ARRIVAL")
    assert counts["unmatched"] == 1


def test_uk_time():
    assert uk_time("1796486400000") == "2026-12-05T16:00:00"
    assert uk_time("") is None
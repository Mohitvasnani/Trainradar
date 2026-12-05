import json

from scripts.check_movements import gap_seconds, saved_at


def test_reads_movements_at_one_station(tmp_path):
    record = {"kind": "movement", "uid": "A1", "run_date": "2026-12-05",
              "crs": "MAN", "event": "ARRIVAL", "actual": "2026-12-05T17:00:30"}
    path = tmp_path / "t.jsonl"
    path.write_text(json.dumps(record) + "\n" + json.dumps({**record, "crs": "SPT"})
                    + "\n{half a li", encoding="utf-8")

    assert saved_at(path, "MAN") == {
        ("A1", "2026-12-05"): {"arrival": "2026-12-05T17:00:30"}}
    assert gap_seconds("2026-12-05T17:00:30", "2026-12-05T17:00:00") == 30
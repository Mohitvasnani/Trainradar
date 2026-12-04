from datetime import date

from scripts.load_schedule import build

MONDAY = date(2026, 12, 7)


def _schedule(stp, category="OO", locations=()):
    segment = {}
    if category:
        segment = {"CIF_train_category": category,
                   "schedule_location": list(locations)}
    return {
        "CIF_stp_indicator": stp,
        "schedule_start_date": "2026-12-01",
        "schedule_end_date": "2026-12-31",
        "schedule_days_runs": "1111100",
        "schedule_segment": segment,
    }


def test_overlay_beats_permanent():
    schedules = [_schedule("P", "OO"), _schedule("O", "XX")]
    services, _ = build({}, {"A1": schedules}, [MONDAY])
    assert [s[4] for s in services] == ["XX"]


def test_cancellation_removes_the_day():
    schedules = [_schedule("P"), _schedule("C", category=None)]
    assert build({}, {"A1": schedules}, [MONDAY]) == ([], [])


def test_midnight_and_passing_points():
    locations = [
        {"tiploc_code": "AAA", "departure": "2350"},
        {"tiploc_code": "JCT", "pass": "2358H"},
        {"tiploc_code": "BBB", "arrival": "0010"},
    ]
    schedules = [_schedule("P", locations=locations)]
    _, calls = build({"BBB": "BBB"}, {"A1": schedules}, [MONDAY])
    assert [c[3] for c in calls] == ["AAA", "BBB"]
    assert calls[0][6] == 1430
    assert calls[1][5] == 1450
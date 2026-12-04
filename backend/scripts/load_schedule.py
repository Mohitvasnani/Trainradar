"""
Loads a rolling window of the Network Rail SCHEDULE extract into Postgres.

    python scripts/load_schedule.py ../networkrail-data/schedule.json --dry-run
    python scripts/load_schedule.py ../networkrail-data/schedule.json

Takes the JSON full extract, plain or gzipped. Each run replaces what is there.
Join and split associations are not loaded.
"""

import argparse
import gzip
import json
import os
from datetime import date, timedelta

# Public passenger trains. Leaves out empty stock, staff and unadvertised trains
PASSENGER = {"OL", "OO", "OW", "XC", "XD", "XI", "XR", "XX", "XZ"}

SCHEMA = (
    """
    CREATE TABLE IF NOT EXISTS schedule_services (
        uid      text NOT NULL,
        run_date date NOT NULL,
        headcode text,
        operator text,
        category text NOT NULL,
        PRIMARY KEY (uid, run_date)
    )
    """,
   
    """
    CREATE TABLE IF NOT EXISTS schedule_calls (
        uid      text     NOT NULL,
        run_date date     NOT NULL,
        seq      smallint NOT NULL,
        tiploc   text     NOT NULL,
        crs      text,
        arr_min  smallint,
        dep_min  smallint,
        platform text,
        pub_arr  smallint,
        pub_dep  smallint,
        PRIMARY KEY (uid, run_date, seq)
    )
        """,
    "ALTER TABLE schedule_calls ADD COLUMN IF NOT EXISTS pub_arr smallint",
    "ALTER TABLE schedule_calls ADD COLUMN IF NOT EXISTS pub_dep smallint",
)


# Some stations have a second code for one set of platforms. RTT and
# stations.csv only know the main one
MAIN_CRS = {
    "ALE": "LPY", "GCL": "GLC", "GQL": "GLQ", "LIF": "LTV", "TAH": "TAM",
    "WPH": "WOP", "WJH": "WIJ", "WJL": "WIJ", "XRO": "RET", "RDZ": "RDG",
    "SPL": "STP", "SPX": "STP", "PDX": "PAD", "FDX": "ZFD", "LSX": "LST",
    "WHX": "ZLW", "LVL": "LIV", "XLV": "LVC", "HII": "HHY", "XHZ": "HHY",
}


def window_dates(start, days):
    return [start + timedelta(days=i) for i in range(days)]


def runs_on(schedule, day):
    return (
        schedule["schedule_start_date"] <= day.isoformat()
        <= schedule["schedule_end_date"]
        and schedule["schedule_days_runs"][day.weekday()] == "1"
    )


def read_extract(path, dates):
    """Returns TIPLOC to CRS, schedules touching the window, bad line count."""
    crs_by_tiploc = {}
    by_uid = {}
    bad = 0
    first, last = dates[0].isoformat(), dates[-1].isoformat()

    opener = gzip.open if path.endswith(".gz") else open
    with opener(path, "rb") as f:
        for line in f:
            is_tiploc = line.startswith(b'{"TiplocV1"')
            if not is_tiploc and not line.startswith(b'{"JsonScheduleV1"'):
                continue
            try:
                record = json.loads(line, strict=False)
            except ValueError:
                bad += 1
                continue

            if is_tiploc:
                t = record["TiplocV1"]
                crs = (t.get("crs_code") or "").strip()
                if crs:
                    crs_by_tiploc[t["tiploc_code"].strip()] = MAIN_CRS.get(crs, crs)
                continue
            s = record["JsonScheduleV1"]
            if s["schedule_start_date"] <= last and s["schedule_end_date"] >= first:
                by_uid.setdefault(s["CIF_train_uid"], []).append(s)

    return crs_by_tiploc, by_uid, bad


def pick_schedule(schedules, day):
    # STP indicators C, N, O, P: the lowest letter wins. C means cancelled.
    # Cancellations carry no category, so filter by category only after this
    live = [s for s in schedules if runs_on(s, day)]
    if not live:
        return None
    best = min(live, key=lambda s: s["CIF_stp_indicator"])
    return None if best["CIF_stp_indicator"] == "C" else best


def _minutes(value):
    # "0915" or "0915H" (half minute, dropped)
    if not value or not value.strip():
        return None
    return int(value[:2]) * 60 + int(value[2:4])


def _public(value, working):
    # The advertised time passengers see. "0000" or blank means none
    t = _minutes(value)
    if working is None or t is None or value.startswith("0000"):
        return None
    # Put it on the same day as the working time
    return t + 1440 * round((working - t) / 1440)


def calls_for(schedule, crs_by_tiploc):
    calls = []
    offset = 0
    previous = 0

    segment = schedule.get("schedule_segment") or {}
    for loc in segment.get("schedule_location", []):
        times = []
        for key in ("arrival", "pass", "departure"):
            t = _minutes(loc.get(key))
            if t is not None:
                # A big step backwards means the train crossed midnight
                if t + offset < previous - 720:
                    offset += 1440
                t += offset
                previous = t
            times.append(t)

        arr, _, dep = times
        if arr is None and dep is None:
            continue  # passing point

        tiploc = loc["tiploc_code"].strip()
        platform = (loc.get("platform") or "").strip() or None
        calls.append((
            tiploc, crs_by_tiploc.get(tiploc), arr, dep, platform,
            _public(loc.get("public_arrival"), arr),
            _public(loc.get("public_departure"), dep),
        ))

    return calls


def build(crs_by_tiploc, by_uid, dates):
    services, calls = [], []

    for uid, schedules in by_uid.items():
        for day in dates:
            s = pick_schedule(schedules, day)
            if s is None:
                continue
            segment = s.get("schedule_segment") or {}
            category = segment.get("CIF_train_category")
            if category not in PASSENGER:
                continue

            services.append((
                uid, day, (segment.get("signalling_id") or "").strip() or None,
                s.get("atoc_code"), category,
            ))
            for seq, call in enumerate(calls_for(s, crs_by_tiploc)):
                calls.append((uid, day, seq, *call))

    return services, calls


def save(url, services, calls):
    import psycopg

    with psycopg.connect(url, connect_timeout=30) as conn:
        with conn.cursor() as cur:
            for statement in SCHEMA:
                cur.execute(statement)
            # One transaction, so a failed load leaves the old data in place
            cur.execute("TRUNCATE schedule_services, schedule_calls")

            with cur.copy(
                "COPY schedule_services (uid, run_date, headcode, operator, "
                "category) FROM STDIN"
            ) as copy:
                for row in services:
                    copy.write_row(row)

            with cur.copy(
                "COPY schedule_calls (uid, run_date, seq, tiploc, crs, "
                "arr_min, dep_min, platform, pub_arr, pub_dep) FROM STDIN"
            ) as copy:
                for row in calls:
                    copy.write_row(row)

            cur.execute(
                "CREATE INDEX IF NOT EXISTS schedule_calls_board "
                "ON schedule_calls (crs, run_date)"
            )
            cur.execute("SELECT pg_size_pretty(pg_database_size(current_database()))")
            print(f"database size now {cur.fetchone()[0]}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("extract")
    parser.add_argument("--days", type=int, default=3)
    parser.add_argument(
        "--from", dest="start", type=date.fromisoformat,
        default=date.today() - timedelta(days=1),  # overnight trains
    )
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    dates = window_dates(args.start, args.days)
    crs_by_tiploc, by_uid, bad = read_extract(args.extract, dates)
    services, calls = build(crs_by_tiploc, by_uid, dates)

    no_crs = sum(1 for c in calls if c[4] is None)
    print(f"{dates[0]} to {dates[-1]}: {len(services)} services, "
          f"{len(calls)} calls, {no_crs} without CRS, {bad} unreadable lines")

    if args.dry_run:
        return
    if not services:
        raise SystemExit("nothing to load, keeping the old data")

    from dotenv import load_dotenv

    load_dotenv()
    save(os.environ["DATABASE_URL"], services, calls)
    print("loaded")


if __name__ == "__main__":
    main()
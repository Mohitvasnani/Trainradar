"""
Compares a few live trains from RTT with the timetable loaded in Postgres.

    python scripts/check_timetable.py MAN

Uses one board call and one service call per train, so keep --limit small.
"""

import argparse
import os
import sys
from datetime import date, datetime, timedelta
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(BASE), str(BASE / "app")]


def rtt_calls(locations):
    """(crs, advertised arrival, advertised departure) for each public call."""
    calls = []
    for loc in locations:
        crs = (loc.get("location", {}).get("shortCodes") or [None])[0]
        temporal = loc.get("temporalData") or {}
        times = []
        for key in ("arrival", "departure"):
            value = (temporal.get(key) or {}).get("scheduleAdvertised")
            times.append(datetime.fromisoformat(value).replace(tzinfo=None)
                         if value else None)
        if crs and any(times):
            calls.append((crs, *times))
    return calls


def db_calls(rows, run_date):
    midnight = datetime.combine(date.fromisoformat(run_date), datetime.min.time())

    def at(minutes):
        return None if minutes is None else midnight + timedelta(minutes=minutes)

    return [(crs, at(arr), at(dep)) for crs, arr, dep in rows
            if crs and (arr is not None or dep is not None)]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("station")
    parser.add_argument("--limit", type=int, default=8)
    args = parser.parse_args()

    import psycopg
    from services.source import source  # also loads .env

    token, _ = source.get_access_token()
    board = source.get_board(token, args.station.upper())
    matched = missing = different = 0

    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=30) as conn:
        for svc in board.get("services", [])[: args.limit]:
            meta = svc.get("scheduleMetadata", {})
            uid, run_date = meta.get("identity"), meta.get("departureDate")
            rows = conn.execute(
                "SELECT crs, pub_arr, pub_dep FROM schedule_calls "
                "WHERE uid = %s AND run_date = %s ORDER BY seq",
                (uid, run_date),
            ).fetchall()
            if not rows:
                missing += 1
                print(f"{uid} {run_date}: not in the database")
                continue

            data = source.get_service(token, uid, run_date)
            live = rtt_calls(data.get("service", {}).get("locations", []))
            stored = db_calls(rows, run_date)
            if live == stored:
                matched += 1
                print(f"{uid} {run_date}: match, {len(live)} calls")
            else:
                different += 1
                print(f"{uid} {run_date}: DIFFERENT")
                print("   only in RTT:", _show(set(live) - set(stored)))
                print("   only in DB: ", _show(set(stored) - set(live)))

    print(f"\n{matched} match, {different} differ, {missing} missing")


def _show(calls):
    def hm(t):
        return t.strftime("%H:%M") if t else "-"

    return [f"{c} {hm(a)}/{hm(d)}" for c, a, d in sorted(calls, key=str)][:6]


if __name__ == "__main__":
    main()
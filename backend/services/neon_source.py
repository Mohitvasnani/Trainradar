"""
Reads a train's timetable from Postgres and returns it in the shape RTT does,
so the rest of the app cannot tell the difference.

Timetable only: there are no actual times or lateness here.
"""

import csv
import os
import time
from collections import Counter
from datetime import date, datetime, timedelta
from pathlib import Path

STATIONS_CSV = Path(__file__).resolve().parent.parent / "data" / "stations.csv"

QUERY = """
    SELECT crs, arr_min, dep_min, pub_arr, pub_dep, platform
    FROM schedule_calls
    WHERE uid = %s AND run_date = %s
    ORDER BY seq
"""


def _load_names():
    with open(STATIONS_CSV, newline="", encoding="utf-8") as f:
        return {row["crsCode"]: row["stationName"] for row in csv.DictReader(f)}


NAMES = _load_names()


def _times(midnight, working, public):
    # Minutes after midnight of the run date. Over 1440 means the next day
    block = {}
    if working is not None:
        at = midnight + timedelta(minutes=working)
        block["scheduleInternal"] = at.isoformat()
    if public is not None:
        at = midnight + timedelta(minutes=public)
        block["scheduleAdvertised"] = at.isoformat()
    return block


def to_service(rows, run_date):
    """Turns database rows into RTT's service shape. None if there are none."""
    midnight = datetime.combine(date.fromisoformat(run_date), datetime.min.time())
    locations = []

    for crs, arr, dep, pub_arr, pub_dep, platform in rows:
        if not crs:
            continue  # no station code, nothing can be drawn there

        temporal = {}
        arrival = _times(midnight, arr, pub_arr)
        departure = _times(midnight, dep, pub_dep)
        if arrival:
            temporal["arrival"] = arrival
        if departure:
            temporal["departure"] = departure

        locations.append({
            "location": {"description": NAMES.get(crs, crs), "shortCodes": [crs]},
            "temporalData": temporal,
            "locationMetadata": {"platform": {"planned": platform}},
        })

    if not locations:
        return None
    return {"service": {"locations": locations}}


def load_service(identity, run_date):
    """One train from the database, or None if it is not there."""
    import psycopg

    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=5) as conn:
        # A slow query gives up too, not just a slow connection
        conn.execute("SET LOCAL statement_timeout = '3s'")
        rows = conn.execute(QUERY, (identity, run_date)).fetchall()
    return to_service(rows, run_date)


# After a failure, leave the database alone for this long, so every train
# does not wait on a timeout in turn
RETRY_AFTER = 60

# A timetable barely changes in a day. The limit stops memory growing for ever
KEEP_FOR = 1800
MAX_KEPT = 500


class NeonSource:
    """Timetable from Neon. Anything it cannot answer goes to the fallback."""

    def __init__(self, fallback, load=load_service):
        self.fallback = fallback
        self.load = load
        self.counts = Counter()
        self._down_until = 0
        self._memory = {}

    def get_access_token(self):
        return self.fallback.get_access_token()

    def get_board(self, token, crs):
        return self.fallback.get_board(token, crs)

    def get_service(self, token, identity, run_date, need_live=False):
        if need_live:
            return self._fall_back("need_live", token, identity, run_date)

        key = (identity, run_date)
        hit = self._memory.get(key)
        if hit and time.monotonic() - hit[0] < KEEP_FOR:
            self.counts["memory"] += 1
            return hit[1]

        if time.monotonic() < self._down_until:
            return self._fall_back("db_down", token, identity, run_date)

        try:
            service = self.load(identity, run_date)
        except Exception as e:
            self._down_until = time.monotonic() + RETRY_AFTER
            # Only the type: the message can include connection details
            print(f"timetable read failed: {type(e).__name__}")
            return self._fall_back("db_error", token, identity, run_date)

        if service is None:
            return self._fall_back("missing", token, identity, run_date)

        self.counts["neon"] += 1
        if len(self._memory) >= MAX_KEPT:
            self._memory.clear()
        self._memory[key] = (time.monotonic(), service)
        return service

    def _fall_back(self, reason, token, identity, run_date):
        self.counts[reason] += 1
        return self.fallback.get_service(token, identity, run_date, need_live=True)
"""
Compares times saved by movements_trial.py with RTT's actual times.

    python scripts/check_movements.py MAN

Uses one RTT service call per train, so keep --limit small.
"""

import argparse
import json
import sys
from datetime import datetime
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(BASE), str(BASE / "app")]

SAVED = BASE / "movements" / "trial.jsonl"
SIDES = {"ARRIVAL": "arrival", "DEPARTURE": "departure"}


def saved_at(path, station):
    """{(uid, run_date): {side: actual time}} for movements at one station."""
    trains = {}
    with open(path, encoding="utf-8") as f:
        for line in f:
            try:
                r = json.loads(line)
            except ValueError:
                continue  # the listener may be part way through a line
            side = SIDES.get(r.get("event"))
            if r.get("kind") == "movement" and r.get("crs") == station and side:
                trains.setdefault((r["uid"], r["run_date"]), {})[side] = r["actual"]
    return trains


def rtt_actuals(locations, station):
    for loc in locations:
        if station in (loc.get("location", {}).get("shortCodes") or []):
            temporal = loc.get("temporalData") or {}
            return {side: (temporal.get(side) or {}).get("realtimeActual")
                    for side in SIDES.values()}
    return {}


def gap_seconds(a, b):
    return abs((datetime.fromisoformat(a) - datetime.fromisoformat(b)).total_seconds())


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("station")
    parser.add_argument("--limit", type=int, default=8)
    args = parser.parse_args()
    station = args.station.upper()

    from services.source import RttSource  # also loads .env

    trains = saved_at(SAVED, station)
    print(f"{len(trains)} trains saved at {station}")
    if not trains:
        return

    rtt = RttSource()
    token, _ = rtt.get_access_token()
    counts = {"close": 0, "far": 0, "no RTT time": 0}

    # The newest ones first
    for (uid, run_date), sides in list(trains.items())[-args.limit:]:
        try:
            data = rtt.get_service(token, uid, run_date)
        except Exception as e:
            print(f"{uid}: RTT failed ({type(e).__name__})")
            continue
        live = rtt_actuals(data.get("service", {}).get("locations", []), station)

        for side, ours in sides.items():
            theirs = live.get(side)
            if not theirs or not ours:
                result = "no RTT time"
            else:
                result = "close" if gap_seconds(ours, theirs) <= 60 else "far"
            counts[result] += 1
            print(f"{uid} {side:<9} feed {ours}  RTT {theirs}  {result}")

    print(f"\n{counts}")


if __name__ == "__main__":
    main()
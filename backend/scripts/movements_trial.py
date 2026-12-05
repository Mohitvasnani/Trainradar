"""
Trial listener for the Network Rail Train Movements feed. Saves what it hears
to a local file. The app does not read it and nothing goes to the database.

    python scripts/movements_trial.py ../networkrail-data/schedule-new.gz

Asks for the Network Rail login each run. Stop with Ctrl+C.
"""

import argparse
import getpass
import gzip
import json
import sys
import time
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE))

from scripts.load_schedule import MAIN_CRS

HOST, PORT = "publicdatafeeds.networkrail.co.uk", 61618
TOPIC = "/topic/TRAIN_MVT_ALL_TOC"
OUT = BASE / "movements" / "trial.jsonl"

KINDS = {"0001": "activation", "0002": "cancellation", "0003": "movement",
         "0005": "reinstatement", "0007": "identity"}


def read_stanox(path):
    """STANOX to CRS, from the TIPLOC records at the top of SCHEDULE."""
    stations = {}
    opener = gzip.open if path.endswith(".gz") else open
    with opener(path, "rb") as f:
        for line in f:
            if line.startswith(b'{"JsonScheduleV1"'):
                break  # the TIPLOC records all come first
            if not line.startswith(b'{"TiplocV1"'):
                continue
            t = json.loads(line, strict=False)["TiplocV1"]
            stanox = (t.get("stanox") or "").strip()
            crs = (t.get("crs_code") or "").strip()
            if stanox and crs:
                stations[stanox] = MAIN_CRS.get(crs, crs)
    return stations


def uk_time(ms):
    # Milliseconds since 1970. In summer the feed runs an hour ahead of UTC,
    # which is UK clock time, so reading it as UTC is right all year
    if not ms:
        return None
    at = datetime.fromtimestamp(int(ms) / 1000, timezone.utc)
    return at.replace(tzinfo=None).isoformat()


def handle(message, trains, stations, counts):
    """One feed message in, one record to save out (or None)."""
    kind = KINDS.get(message.get("header", {}).get("msg_type"))
    body = message.get("body", {})
    train_id = body.get("train_id")
    if not kind or not train_id:
        return None
    counts[kind] += 1

    if kind == "activation":
        train = ((body.get("train_uid") or "").strip(),
                 body.get("tp_origin_timestamp"))
        trains[train_id] = train
        return {"kind": kind, "train_id": train_id,
                "uid": train[0], "run_date": train[1]}

    if kind == "identity":
        new_id = body.get("revised_train_id")
        if train_id in trains and new_id:
            trains[new_id] = trains[train_id]
            return {"kind": kind, "train_id": train_id, "new_id": new_id}
        return None

    crs = stations.get((body.get("loc_stanox") or "").strip())
    if train_id not in trains:
        counts["unmatched"] += 1  # activated before we started listening
        return None
    if not crs:
        counts["not_a_station"] += 1
        return None

    counts["saved_" + kind] += 1
    uid, run_date = trains[train_id]
    return {
        "kind": kind, "train_id": train_id, "uid": uid, "run_date": run_date,
        "crs": crs,
        "event": body.get("event_type"),
        "actual": uk_time(body.get("actual_timestamp")),
        "public": uk_time(body.get("gbtt_timestamp")),
        "cancelled_at": uk_time(body.get("canx_timestamp")),
        "cancel_type": body.get("canx_type"),
    }


def load_known(path):
    """Activations from an earlier run, so a restart does not lose them."""
    trains = {}
    if not path.exists():
        return trains
    with open(path, encoding="utf-8") as f:
        for line in f:
            r = json.loads(line)
            if r["kind"] == "activation":
                trains[r["train_id"]] = (r["uid"], r["run_date"])
            elif r["kind"] == "identity" and r["train_id"] in trains:
                trains[r["new_id"]] = trains[r["train_id"]]
    return trains


def listen(username, password, stations):
    import stomp

    OUT.parent.mkdir(exist_ok=True)
    trains, counts = load_known(OUT), Counter()

    class Listener(stomp.ConnectionListener):
        def on_message(self, frame):
            with open(OUT, "a", encoding="utf-8") as f:
                for message in json.loads(frame.body):
                    record = handle(message, trains, stations, counts)
                    if record:
                        f.write(json.dumps(record) + "\n")

        def on_error(self, frame):
            print("feed error:", frame.headers.get("message"))

    conn = stomp.Connection12([(HOST, PORT)], heartbeats=(15000, 15000))
    conn.set_listener("trial", Listener())
    wait = 5
    try:
        while True:
            if not conn.is_connected():
                try:
                    conn.connect(username, password, wait=True)
                    conn.subscribe(TOPIC, id="1", ack="auto")
                    print("connected")
                    wait = 5
                except Exception as e:
                    print(f"connect failed ({type(e).__name__}), "
                          f"retrying in {wait}s")
                    time.sleep(wait)
                    wait = min(wait * 2, 300)  # back off, up to 5 minutes
                    continue
            time.sleep(60)
            print(datetime.now().strftime("%H:%M"), dict(counts))
    except KeyboardInterrupt:
        print("stopped", dict(counts))
        if conn.is_connected():
            conn.disconnect()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("extract")
    args = parser.parse_args()

    stations = read_stanox(args.extract)
    print(f"{len(stations)} STANOX codes with a station")
    username = input("Network Rail email: ")
    password = getpass.getpass("Network Rail password: ")
    listen(username, password, stations)


if __name__ == "__main__":
    main()
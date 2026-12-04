"""
Logs what actually happened at each calling point, for the delay model.

Does nothing unless DATABASE_URL is set. Writes happen on a background
thread, so a slow or unreachable database never slows down or breaks the API.
"""

import os
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

# Times are UK local, as RTT sends them
SCHEMA = (
    """
    CREATE TABLE IF NOT EXISTS snapshots (
        uid              text        NOT NULL,
        run_date         date        NOT NULL,
        crs              text        NOT NULL,
        sched_key        timestamp   NOT NULL,
        from_crs         text,
        headcode         text,
        operator         text,
        sched_arr        timestamp,
        sched_dep        timestamp,
        actual_arr       timestamp,
        actual_dep       timestamp,
        lateness_minutes integer,
        cancelled        boolean     NOT NULL,
        captured_at      timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (uid, run_date, crs, sched_key)
    )
    """,
    # No policies, so Supabase's web API cannot read the table
    "ALTER TABLE snapshots ENABLE ROW LEVEL SECURITY",
)

COLUMNS = (
    "uid", "run_date", "crs", "sched_key", "from_crs", "headcode", "operator",
    "sched_arr", "sched_dep", "actual_arr", "actual_dep", "lateness_minutes",
    "cancelled",
)

# A later fetch can fill gaps, but a missing value never wipes a known one
UPSERT = f"""
    INSERT INTO snapshots ({", ".join(COLUMNS)})
    VALUES ({", ".join(["%s"] * len(COLUMNS))})
    ON CONFLICT (uid, run_date, crs, sched_key) DO UPDATE SET
        actual_arr = COALESCE(EXCLUDED.actual_arr, snapshots.actual_arr),
        actual_dep = COALESCE(EXCLUDED.actual_dep, snapshots.actual_dep),
        lateness_minutes = COALESCE(
            EXCLUDED.lateness_minutes, snapshots.lateness_minutes),
        cancelled = EXCLUDED.cancelled
"""

_executor = ThreadPoolExecutor(max_workers=1)
_saved = {}  # key -> row already written, to skip unchanged ones
_schema_ready = False


def _parse(value):
    return datetime.fromisoformat(value) if value else None


def _late(times):
    sched = _parse(times.get("scheduleAdvertised"))
    actual = _parse(times.get("realtimeActual"))
    if sched is None or actual is None:
        return None
    return round((actual - sched).total_seconds() / 60)


def build_rows(meta, run_date, locations):
    rows = []
    from_crs = None

    for loc in locations:
        crs = (loc.get("location", {}).get("shortCodes") or [None])[0]
        temporal = loc.get("temporalData") or {}
        arr = temporal.get("arrival") or {}
        dep = temporal.get("departure") or {}
        # Passing points have neither, so they are skipped
        if not crs or not (arr or dep):
            continue

        previous, from_crs = from_crs, crs

        sched_arr = _parse(arr.get("scheduleAdvertised") or arr.get("scheduleInternal"))
        sched_dep = _parse(dep.get("scheduleAdvertised") or dep.get("scheduleInternal"))
        actual_arr = _parse(arr.get("realtimeActual"))
        actual_dep = _parse(dep.get("realtimeActual"))
        cancelled = bool(arr.get("isCancelled") or dep.get("isCancelled"))

        sched_key = sched_arr or sched_dep
        if sched_key is None or not (actual_arr or actual_dep or cancelled):
            continue

        lateness = _late(dep)
        if lateness is None:
            lateness = _late(arr)  # stays None if unknown, never 0

        rows.append((
            meta.get("identity"), run_date, crs, sched_key, previous,
            meta.get("trainReportingIdentity"),
            (meta.get("operator") or {}).get("name"),
            sched_arr, sched_dep, actual_arr, actual_dep, lateness, cancelled,
        ))

    return rows


def _write(url, rows):
    global _schema_ready
    try:
        import psycopg

        with psycopg.connect(url, connect_timeout=10) as conn:
            with conn.cursor() as cur:
                if not _schema_ready:
                    for statement in SCHEMA:
                        cur.execute(statement)
                cur.executemany(UPSERT, rows)

        _schema_ready = True
        for row in rows:
            _saved[row[:4]] = row
    except Exception as e:
        # Only the type: the message can include connection details
        print(f"snapshot write failed: {type(e).__name__}")


def record(meta, run_date, locations):
    url = os.getenv("DATABASE_URL")
    if not url:
        return

    try:
        rows = [r for r in build_rows(meta, run_date, locations)
                if _saved.get(r[:4]) != r]
        if rows:
            _executor.submit(_write, url, rows)
    except Exception as e:
        print(f"snapshot build failed: {type(e).__name__}")
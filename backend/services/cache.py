import time

from services.source import source

from services.state import coords, get_graph
import json
import os
from shapely.geometry import LineString

ROUTE_CACHE_PATH = os.path.join(
    os.path.dirname(__file__), "..", "data", "route_cache.json"
)


_board_cache = {}
BOARD_TTL = 120


def get_board_cached(token, crs):
    # Check if we already have this board cached
    hit = _board_cache.get(crs)
    if hit and time.time() - hit[0] < BOARD_TTL:
        return hit[1]

    data = source.get_board(token, crs)
    _board_cache[crs] = (time.time(), data)
    return data


_service_cache = {}
SERVICE_TTL = 300


def get_service_cached(token, identity, run_date, need_live=False):
    # A live answer can serve a timetable request, never the other way round
    keys = [(identity, run_date, True)]
    if not need_live:
        keys.append((identity, run_date, False))
    for key in keys:
        hit = _service_cache.get(key)
        if hit and time.time() - hit[0] < SERVICE_TTL:
            return hit[1]

    data = source.get_service(token, identity, run_date, need_live)
    _service_cache[(identity, run_date, need_live)] = (time.time(), data)
    return data


_route_cache = {}


def get_route(crs_a, crs_b):
    key = (crs_a, crs_b)
    if key in _route_cache:
        return _route_cache[key]

    # Cache keys are written alphabetically by the warming job, because the
    # adjacency list is undirected. Lookups are not: a train running MCV to
    # MCO would miss a cache holding MCO-MCV, which is about half of all
    # journeys. Reversing the coordinates matters, since estimate_position
    # interpolates a fraction from a to b and a backwards track puts the
    # train at the wrong end of the leg.
    rev = (crs_b, crs_a)
    if rev in _route_cache:
        track = _route_cache[rev]
        if track is not None:
            track = LineString(list(track.coords)[::-1])
        _route_cache[key] = track
        return track

    G = get_graph()
    if G is None:
        return None

    from app.route_leg import route_leg
    track, snap_a, snap_b = route_leg(G, coords, crs_a, crs_b)
    _route_cache[key] = track
    return track
def route_cache_size():
    return len(_route_cache)
def save_route_cache(path=ROUTE_CACHE_PATH):
    out = {}
    skipped = []

    for (crs_a, crs_b), track in _route_cache.items():
        if track is None:
            continue
        if track.geom_type != "LineString":
            skipped.append(f"{crs_a}-{crs_b} ({track.geom_type})")
            continue
        out[f"{crs_a}-{crs_b}"] = [
            [round(x, 6), round(y, 6)] for x, y in track.coords
        ]

    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w") as f:
        json.dump(out, f)
    os.replace(tmp, path)

    if skipped:
        print(f"skipped {len(skipped)} non-LineString legs: {skipped}")
    print(f"saved {len(out)} legs to {path}")
    return len(out)


def load_route_cache(path=ROUTE_CACHE_PATH):
    if not os.path.exists(path):
        print(f"no route cache at {path}")
        return 0

    with open(path) as f:
        data = json.load(f)

    for key, points in data.items():
        crs_a, crs_b = key.split("-")
        _route_cache[(crs_a, crs_b)] = LineString(points)

    print(f"loaded {len(data)} legs from route cache")
    return len(data)
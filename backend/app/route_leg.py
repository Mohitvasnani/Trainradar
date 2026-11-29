import heapq
import math

from scipy.spatial import cKDTree
import networkx as nx
import numpy as np

from track_builder import build_route_track
from services.geometry import haversine_m

# A train cannot turn sharply where two tracks meet. Real switches diverge by
# a few degrees, so anything past this is a double back or a jump onto a
# crossing line.
MAX_TURN_DEG = 60

# A metre of snapping (station coordinate to track) costs this many metres of
# track, so the router cannot shorten a route by starting away from the station.
SNAP_WEIGHT = 2

# Only used when a station has no track at all within max_snap_m
FAR_SNAP_M = 600

_undirected_cache = {}
_kdtree_cache = {}


def _get_undirected(G):
    # MultiGraph, not Graph: build_route_track reads edge keys.
    # nx.MultiGraph(G) shallow-references the existing attribute dicts,
    # so this is seconds, unlike G.to_undirected() which deepcopies.
    key = id(G)
    if key not in _undirected_cache:
        _undirected_cache[key] = nx.MultiGraph(G)
    return _undirected_cache[key]


def _get_kdtree(G):
    key = id(G)
    if key not in _kdtree_cache:
        node_ids = list(G.nodes)
        xs = [G.nodes[n]["x"] for n in node_ids]
        ys = [G.nodes[n]["y"] for n in node_ids]
        tree = cKDTree(np.column_stack([xs, ys]))
        _kdtree_cache[key] = (node_ids, tree)
    return _kdtree_cache[key]


def _snap_candidates(G, lat, lon, max_snap_m):
    # Every track node near the station as {node: distance in metres}, so all
    # platforms are considered. Also returns the closest distance seen.
    node_ids, tree = _get_kdtree(G)

    def dist(n):
        return haversine_m(lat, lon, G.nodes[n]["y"], G.nodes[n]["x"])

    _, nearest = tree.query([lon, lat], k=1)
    closest = dist(node_ids[int(nearest)])
    radius = max_snap_m if closest <= max_snap_m else FAR_SNAP_M

    # The tree is in degrees. A degree of longitude is about 60 to 70 km here
    found = tree.query_ball_point([lon, lat], radius / 55000)
    snaps = {}
    for i in found:
        d = dist(node_ids[i])
        if d <= radius:
            snaps[node_ids[i]] = d
    return snaps, closest


def _turn_deg(G, a, b, c):
    # Change of heading when travelling a -> b -> c
    scale = math.cos(math.radians(G.nodes[b]["y"]))
    h1 = math.atan2(G.nodes[b]["y"] - G.nodes[a]["y"],
                    (G.nodes[b]["x"] - G.nodes[a]["x"]) * scale)
    h2 = math.atan2(G.nodes[c]["y"] - G.nodes[b]["y"],
                    (G.nodes[c]["x"] - G.nodes[b]["x"]) * scale)
    return abs((math.degrees(h2 - h1) + 180) % 360 - 180)


def has_double_back(points):
    # points are (lon, lat). Used to audit routes that are already saved
    nodes = [points[0]]
    for p in points[1:]:
        if haversine_m(nodes[-1][1], nodes[-1][0], p[1], p[0]) > 1:
            nodes.append(p)
    for a, b, c in zip(nodes, nodes[1:], nodes[2:]):
        scale = math.cos(math.radians(b[1]))
        h1 = math.atan2(b[1] - a[1], (b[0] - a[0]) * scale)
        h2 = math.atan2(c[1] - b[1], (c[0] - b[0]) * scale)
        if abs((math.degrees(h2 - h1) + 180) % 360 - 180) > MAX_TURN_DEG:
            return True
    return False


def _search(G, sources, targets, goal, max_length):
    # A* from any source node to any target node that never turns sharply.
    # The state is (node, previous node), because whether a turn is allowed
    # depends on which way the train arrived.
    goal_lat, goal_lon = goal
    estimates = {}

    def estimate(n):
        if n not in estimates:
            estimates[n] = haversine_m(G.nodes[n]["y"], G.nodes[n]["x"], goal_lat, goal_lon)
        return estimates[n]

    queue = []
    best_cost = {}
    parents = {}
    for n, snap in sources.items():
        state = (n, None)
        best_cost[state] = snap * SNAP_WEIGHT
        parents[state] = None
        heapq.heappush(queue, (best_cost[state] + estimate(n), best_cost[state], 0.0, n, -1))

    best_total = float("inf")
    best_end = None

    while queue:
        priority, cost, length, node, prev = heapq.heappop(queue)
        if priority >= best_total:
            break
        state = (node, None if prev == -1 else prev)
        if cost > best_cost[state]:
            continue

        if node in targets and prev != -1:
            total = cost + targets[node] * SNAP_WEIGHT
            if total < best_total:
                best_total = total
                best_end = state

        for nxt, edges in G[node].items():
            if nxt == node or nxt == prev:
                continue
            if prev != -1 and _turn_deg(G, prev, node, nxt) > MAX_TURN_DEG:
                continue
            step = min(e["length"] for e in edges.values())
            new_length = length + step
            if max_length and new_length > max_length:
                continue
            new_cost = cost + step
            new_state = (nxt, node)
            if new_cost < best_cost.get(new_state, float("inf")):
                best_cost[new_state] = new_cost
                parents[new_state] = state
                heapq.heappush(queue, (new_cost + estimate(nxt), new_cost, new_length, nxt, node))

    if best_end is None:
        return None

    path = []
    state = best_end
    while state is not None:
        path.append(state[0])
        state = parents[state]
    return path[::-1]


def route_leg(G, coords, crs_a, crs_b, max_snap_m=300, max_ratio=1.6):

    if crs_a not in coords or crs_b not in coords:
        return None, None, None

    a_lat, a_lon = coords[crs_a]
    b_lat, b_lon = coords[crs_b]

    G_u = _get_undirected(G)

    a_snaps, closest_a = _snap_candidates(G_u, a_lat, a_lon, max_snap_m)
    b_snaps, closest_b = _snap_candidates(G_u, b_lat, b_lon, max_snap_m)
    if not a_snaps or not b_snaps:
        return None, closest_a, closest_b

    straight = haversine_m(a_lat, a_lon, b_lat, b_lon)

    # Anything longer than MAX_ROUTE_RATIO is discarded as implausible
    # anyway, so there is no reason to search past it.
    max_length = straight * max_ratio if straight > 0 else None

    route = _search(G_u, a_snaps, b_snaps, (b_lat, b_lon), max_length)

    # A repeated node means the path went round in a loop
    if not route or len(route) < 2 or len(set(route)) != len(route):
        return None, closest_a, closest_b

    track = build_route_track(G_u, route)
    return track, a_snaps[route[0]], b_snaps[route[-1]]

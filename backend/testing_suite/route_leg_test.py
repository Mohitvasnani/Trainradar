import networkx as nx

from route_leg import route_leg, has_double_back

# Roughly 70 m per 0.001 degrees of longitude at this latitude
LAT = 53.0
COORDS = {"AAA": (LAT, -2.000), "BBB": (LAT, -1.990)}


def graph(nodes, edges):
    G = nx.MultiDiGraph()
    for n, (lon, lat) in nodes.items():
        G.add_node(n, x=lon, y=lat)
    for a, b, length in edges:
        G.add_edge(a, b, length=length)
    return G


def test_routes_along_plain_track():
    G = graph(
        {1: (-2.000, LAT), 2: (-1.995, LAT), 3: (-1.990, LAT)},
        [(1, 2, 335), (2, 3, 335)],
    )
    track, _, _ = route_leg(G, COORDS, "AAA", "BBB")
    assert list(track.coords)[0] == (-2.000, LAT)
    assert list(track.coords)[-1] == (-1.990, LAT)


def test_will_not_reverse_at_a_junction():
    # The only way through runs out to node 3 and comes back almost on itself
    G = graph(
        {1: (-2.000, LAT), 3: (-1.980, LAT), 4: (-1.990, LAT + 0.002),
         5: (-1.985, LAT + 0.006)},
        [(1, 3, 1340), (3, 4, 710), (4, 5, 560)],
    )
    coords = {"AAA": (LAT, -2.000), "BBB": (LAT + 0.006, -1.985)}
    track, _, _ = route_leg(G, coords, "AAA", "BBB", max_ratio=10)
    assert track is None


def test_spots_a_saved_route_that_doubles_back():
    assert has_double_back([(-2.0, LAT), (-1.994, LAT), (-1.997, LAT + 0.0004)])
    assert not has_double_back([(-2.0, LAT), (-1.995, LAT), (-1.990, LAT + 0.0002)])

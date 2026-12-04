# TrainRadar

TrainRadar shows estimated live positions of GB passenger trains on a web map.

- Live map: https://trainradar-uk.vercel.app
- API: https://trainradar-223v.onrender.com

UK rail feeds don't publish GPS, so positions have to be inferred. The pipeline
takes the last reported passing point for a service, works out which leg the
train is on, looks up the routed track geometry for that leg, and interpolates
a position along the line using scheduled times.

Every position on the map is an estimate from schedule data. There is no GPS
or telemetry anywhere in the pipeline.

## Coverage

Geometry is precomputed nationally from OpenStreetMap and committed as
`backend/data/route_cache.json`.

| | |
|---|---|
| Station pairs from the national timetable | 4,972 |
| Pairs with routed geometry | 4,863 (97.8%) |
| Saved routes that double back on themselves | 0 |
| Rail graph | 471,278 nodes, 954,614 edges |
| Route cache | 6.48 MB, simplified at 5 m |

Weighted by how often each pair actually runs in the timetable rather than
counting pairs equally, coverage is 98.8%.

A leg with no usable geometry is not dropped. The train is still shown, marked
as approximate, with no track line drawn.

## How a leg is routed

`app/route_leg.py` runs an A* search over the rail graph that refuses any turn
over 60 degrees, so a route cannot reverse at a junction. Every track node
within 300 m of a station is a candidate end point (600 m only where a station
has no track within 300 m). A route much longer than the straight line between
its stations is rejected.

A route with no reversal can still follow the wrong line where two lines join
the same pair of stations. Routing through the junctions listed in the
timetable is the planned fix.

## Map interface

Dark and light themes, a collapsible train list, a train panel with calling
points and progress that can be minimised to a pill, delayed and operator
filters, "A to B" search (Ctrl K), follow mode, and up to five saved trains
kept in the browser.

Each train is an arrow pointing along its track, coloured by lateness: green
on time, amber late, red 10 minutes or more, grey with no report. A train with
approximate geometry is a dashed ring, since it has no known direction. The
track a selected train has already travelled is green until the train was
late at a stop, then takes that lateness colour. Markers and lines resize with
the zoom level, and the interface scales up on very large screens (4K monitors,
TVs, 1440p and ultrawide) so it stays readable.

Train markers move along the track between the 60 second updates. This is an
estimate at constant speed along each leg; trains with approximate geometry, or
shown from stale data, do not creep along. Selecting a train replays its
route from the origin station to its current position.

If the selected train drops out of the live data, its panel stays open. It says
"Arrived" once the last stop's arrival time has passed, with a pop-up, and "Not in
the latest data" before that. The selected train is in the address as
`?train=<uid>`, and a button in the panel copies the link.
## Requirements

- Python 3.13 (3.11+ should work)
- Node.js 20+ with npm
- A Realtime Trains API account for a personal refresh token (api.rtt.io)

Rebuilding the rail graph needs considerably more: see that section below.

## Quick start

The route geometry is committed, so neither the OSM graph nor osmnx is needed
to run the app. This is the normal path.

### Backend

From `backend/`:

    python -m venv .venv
    .venv\Scripts\activate        # Windows
    source .venv/bin/activate     # macOS or Linux

    pip install -r requirements.txt

`requirements.txt` is the runtime set only. The graph-building and analysis
dependencies (osmnx, networkx, scipy, matplotlib) are in
`requirements-dev.txt`, and are only needed to regenerate geometry.

Copy `.env.example` to `.env` and add your Realtime Trains refresh token:

    RTT_REFRESH_TOKEN=your_refresh_token_here
    RTT_BASE_URL=https://data.rtt.io

No token is included in the repository. Without one the backend won't fetch
live data.

    python server.py

Flask runs on http://127.0.0.1:5000. `GET /api/status` reports cache size and
station coverage.

### Frontend

From `frontend/`:

    npm install

Copy `.env.example` to `.env`:

    VITE_API_BASE=http://127.0.0.1:5000

Basemap tiles are CARTO Positron and Dark Matter. CARTO needs an API key on
these tiles; the app reads it from `VITE_CARTO_KEY`.

    npm run dev

Vite runs on http://localhost:5173.

`VITE_` variables are inlined at build time, not read at runtime, so they have
to be set before the build runs.

## Rebuilding the rail graph and route cache

Only needed to regenerate geometry, for example to widen coverage or pick up
newer OpenStreetMap data. Needs `requirements-dev.txt` installed, the
`osmium-tool` command line program, roughly 3 GB of free disk, and a Network
Rail Open Data account for the SCHEDULE and CORPUS feeds.

The graph is **not** downloaded automatically. Overpass cannot serve a request
this size, so the source is a prebuilt Geofabrik extract filtered locally.

### 1. OSM extract

    conda install -c conda-forge osmium-tool

    curl.exe -L -o great-britain-latest.osm.pbf https://download.geofabrik.de/europe/great-britain-latest.osm.pbf

    osmium tags-filter -o gb-rail.osm.pbf great-britain-latest.osm.pbf w/railway=rail
    osmium tags-filter -i -o gb-rail-main.osm.pbf gb-rail.osm.pbf w/service=yard w/service=siding w/service=spur w/service=crossover w/usage=industrial
    osmium cat -o gb-rail.osm gb-rail-main.osm.pbf

Pass one keeps railway ways plus every node they reference. Pass two drops
yard, siding, spur, crossover and industrial track. Put the output in
`osm-data/`, which is gitignored.

### 2. Build the graph

From `backend/`:

    python -c "from app.osm_graph import _download_graph; _download_graph()"

Reads `osm-data/gb-rail.osm`, removes orphan nodes left behind by the second
osmium pass, and writes `backend/data/rail_graph.graphml` (395 MB, gitignored).
Three minutes or so.

`STITCH_ENABLED` in `app/osm_graph.py` optionally joins disconnected track
ends. It is off: measured at 20 m it added 105 connectors and zero routable
legs.

### 3. Adjacency, diagnostics and warming

From `backend/scripts/`:

    python build_adjacency.py <schedule.json> <corpus.json> adjacency.json
    python filter_adjacency.py
    python diagnose_routing.py
    python warm_route_cache.py

`build_adjacency.py` streams the SCHEDULE extract (3.6 GB, never loaded whole)
and records consecutive calling points as station pairs.
`filter_adjacency.py` drops junction codes, merges South Parkway's second code
(`ALE`) into `LPY`, and splits resolved from unresolved. `diagnose_routing.py` routes every pair and buckets the results.
`warm_route_cache.py` writes `backend/data/route_cache.json`. It keeps saved
routes that do not double back and routes the rest; use `--fresh` to reroute
everything, for example after rebuilding the graph.

`split_no_path.py`, `casualty_ratios.py` and `stitch_report.py` are analysis
scripts for the legs that fail.

## API endpoints

| Endpoint | Returns |
|---|---|
| `GET /api/status` | Health check: cached routes, station coverage |
| `GET /api/trains` | Running services with estimated positions |
| `GET /api/departures/<crs>` | Departure board for a station, by CRS code |
| `GET /api/leg/<crs_a>/<crs_b>` | Routed track geometry between two stations |
| `GET /api/legs` | Geometry for every leg currently occupied |
| `GET /api/journey/<uid>/<run_date>` | Full calling pattern for one service |

## Tests

From `backend/`:

    pytest testing_suite

Unit tests for the estimation pipeline: schedule parsing (including the
lateness fallback), leg selection, position interpolation, geometry helpers,
route plausibility, and the no double back routing rule. Tests use
fixture data and don't hit the live API, so no token is needed. CI runs the
same command on every push.

## Reproducing the evaluation

`evaluation/measure_error.py` is the accuracy harness. It samples running
services, computes an estimated position for a point in a journey where the
true reporting-point position later becomes known, and records the distance
between the two.

    cd backend
    python evaluation/measure_error.py

Each run appends to a CSV of per-sample errors. The runs used in the
dissertation are in `evaluation/results/`:

| File | Collection window |
|---|---|
| `morning.csv` | Morning peak |
| `error_results.csv` | Afternoon |
| `evening.csv` | Evening peak |
| `quiet_time.csv` | Off-peak, full day |

Since the harness samples whatever is running at the time, a fresh run won't
reproduce these rows exactly. The included CSVs are the data behind the
figures and statistics in Chapter 5. They were collected before the routing
changes of November 2026.

## Deployment

Backend on Render via `render.yaml`: `rootDir` is `backend`, served by
waitress, with `ALLOWED_ORIGINS`, `RTT_REFRESH_TOKEN` and `RTT_BASE_URL` set
in the dashboard. A `Dockerfile` is included as an alternative. Both install
`requirements.txt` only, which is why the graph must not be a runtime
dependency.

Frontend on Vercel with root directory `frontend`. Set `VITE_API_BASE` before the build runs.

## Project layout

    backend/
      server.py              Flask entry point
      api/routes.py          HTTP endpoints
      app/                   Core estimation pipeline
        rtt_client.py        Realtime Trains API client
        osm_graph.py         Rail graph build, orphan removal, stitching
        stations.py          CRS code to coordinate lookup
        find_current_leg.py  Which leg a train is on
        route_leg.py         Routing over the rail graph
        track_builder.py     Routed geometry assembly
        estimate.py          Position interpolation
      services/              Application services
        auth.py              Access token lifecycle
        cache.py             Route and departure board caching
        estimation.py        Pipeline orchestration
        geometry.py          Distance, plausibility, straight-line fallback
        state.py             Shared graph and last-known-good state
      data/
        stations.csv         Station coordinates
        route_cache.json     Precomputed national leg geometry
      scripts/               Geometry pipeline and analysis
      testing_suite/         Unit tests
      make_fragmentation_figure.py   Network fragmentation figure
      dev_diagnostics/       Dev scripts that render Folium maps
      evaluation/            Accuracy harness and collected results

    frontend/
      src/
        App.jsx              Root component
        api/                 Backend client
        components/          Map, sidebar, search, train detail panel
        hooks/               Data fetching and selection state
        lib/                 Lateness status, colours, motion and heading,
                             zoom and screen sizing, train filtering,
                             arrival state, share links
        css/                 Per-component styles

`dev_diagnostics/` holds scripts written during development to render single
journeys and routed legs to standalone HTML maps. They were used to debug the
geometry layer and are kept as a record of how the pipeline was verified, not
as part of the running app.

## Data sources and licensing

The licence in `LICENSE` covers this repository's source code. The data has
its own terms:

- **Rail network geometry**: OpenStreetMap, via a Geofabrik extract.
  © OpenStreetMap contributors, licensed under the Open Database Licence
  (ODbL). `backend/data/route_cache.json` is a derived database and carries
  the same obligations.
- **Timetable adjacency**: derived from Network Rail SCHEDULE and CORPUS open
  data feeds, used under the Network Rail open data terms.
  `backend/scripts/adjacency_*.json` is derived from them.
- **Live reporting data**: Realtime Trains API (api.rtt.io), used under a
  personal developer account. Not redistributed here.
- **Station coordinates**: publicly published UK station data.
- **Map tiles**: CARTO basemaps, rendered with Leaflet and react-leaflet.

Libraries: OSMnx, NetworkX, Shapely, GeoPy, SciPy, Flask, React, Leaflet.

## Scope and accuracy

- The hosted demo polls the departure board for Manchester Piccadilly only, so
  it shows services calling there rather than the whole GB network. The
  geometry underneath it is national. `CORRIDOR_STATIONS` in
  `backend/services/state.py` sets which boards are polled.
- The backend runs on a free Render instance that sleeps when idle, so the
  first request after a quiet period can take up to a minute to return.
- Positions are estimates derived from schedule data, not observations. Error
  correlates more strongly with leg duration than with lateness.
- Lateness is the figure the departure board gives. Where the board gives none,
  it is worked out from the last stop with an actual time. A train with
  neither shows "No report" rather than "on time".
- 98% of station pairs have routed track geometry. The rest are shown as
  approximate, positioned between their two stations with no track line drawn,
  rather than hidden from the map.
- Which trains appear is set by the station departure boards polled, not by
  geometry coverage.
- Underground, metro, light rail and tram networks are out of scope. They are
  excluded from both the OSM filter and the national timetable feed.

## Licence

See `LICENSE`.

# TrainRadar frontend

React and Leaflet map client for the TrainRadar API. See the
[repository README](../README.md) for the project as a whole, the estimation
pipeline, and the coverage figures.

## Running locally

    npm install
    cp .env.example .env
    npm run dev

Vite serves on http://localhost:5173. `VITE_API_BASE` must point at a running
backend, `http://127.0.0.1:5000` by default.

`VITE_` variables are inlined at build time rather than read at runtime, so
they have to be set before `npm run build` runs, not after.

## Layout

    src/
      App.jsx          Root component, owns selection and pin state
      api/             Backend client
      components/      Map, sidebar, search, legend, train panel and pill
      hooks/           Data fetching, journey and leg geometry, pinning
      lib/             Lateness status, colours, motion and heading, sizing,
                       train filtering, arrival state,
                       share links
      css/             Per-component styles
      theme.css        Light and dark custom properties

Basemaps are CARTO Positron (light theme) and Dark Matter (dark theme). CARTO
needs an API key, read from `VITE_CARTO_KEY`.

## Behaviour worth knowing

- The theme, whether the train list is collapsed, and saved trains (up to five)
  are kept in `localStorage`.
- Ctrl K focuses search. "A to B" searches by origin and destination.
- Map line and marker colours are literal values in `lib/status.js`, because
  CSS variables do not resolve inside Leaflet path options.
- Markers are moved by `lib/motion.js` with `setLatLng`, not through React
  state. Leg geometry comes from `/api/leg/<a>/<b>`, fetched once per leg.
- Markers are arrows (`TrainMarker.jsx`). The heading is worked out in the
  browser by `headingAt` in `lib/motion.js` from the nearest piece of the
  leg's track, so the backend sends no bearing. A plain dot shows until the
  track has loaded, and approximate trains are a dashed ring.
- The track a selected train has travelled is coloured by `travelledColours`
  in `lib/status.js`: green until the train was late at a stop, then that
  stop's lateness colour.
- `lib/sizes.js` sets marker and line sizes by zoom level, and `useUiScale`
  scales the interface up at 2400x1200 (1.25) and 3400x1800 (1.75), so phones
  and laptops are never affected.
- Opening a train replays its route (`ZoomToTrain.jsx`).
- A selected train that drops out of `/api/trains` is kept in the panel. `lib/arrival.js`
  says "Arrived" once the last stop's arrival time has passed (the real time if
  reported, otherwise timetable plus last known lateness), and "Not in the latest data"
  before that, because a train also goes missing while stopped at a station.
  A pop-up appears on arrival.
- The selected train is in the address as `?train=<uid>`, and the panel has a copy-link
  button (`lib/link.js`). Opening a link to a train that is not in the feed shows a
  "Train not found" note. Station links wait for the station board.

## Scripts

| Command | Does |
|---|---|
| `npm run dev` | Dev server with HMR |
| `npm run build` | Production build to `dist/` |
| `npm run preview` | Serve the built output |
| `npm run lint` | ESLint |

## Deployment

Vercel, with root directory `frontend` and `VITE_API_BASE` set to the deployed
API origin before the build runs.

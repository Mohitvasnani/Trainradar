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
      lib/             Lateness status, colours, train filtering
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
- Opening a train replays its route (`ZoomToTrain.jsx`).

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

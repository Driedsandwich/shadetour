# Walking Shade

Walking Shade compares pedestrian routes by length, estimated walking time, and metres in direct sun. The browser app, TypeScript engine, and CLI use a bundled Midtown Manhattan street and building extract. There are no runtime packages, credentials, paid services, or telemetry.

## Browser app

With Node 22, run these commands to build and preview the production site.

```sh
npm ci
npm run build
npm run preview
```

Publish the entire build output to a static server. The default Vite output directory is `dist`. The page works in a sub-folder and needs its HTML and JavaScript on initial load. Route changes, shadows, examples, and the licence work without a connection after that. Use `npm run dev` for local development.

The page opens with a computed summer example. Choose endpoints with the street-corner lists or use **Set on map** and click a map position. Change the date or move the time slider with the arrow keys to recalculate. Time is shown in New York local time from 06:00 through 20:00 in 15-minute steps. **Show building shadows** displays the current shadow polygons. The route table compares distance, estimated walking minutes, and modeled direct-sun metres, with any applicable estimate and snapping warnings.

The reference page uses a framework-free controller. Create it with a Web Worker factory and dispatch `initialize` to prepare the map and load the first example. `getState()` returns the current JSON-serialisable snapshot. `subscribe(listener)` emits that snapshot immediately and returns an unsubscribe function. `dispatch(action)` accepts the typed actions. The snapshot exposes the map, corners, examples, selected inputs, calculation status, time, shadow polygons, and any route comparison. Route pieces are contiguous metre offsets in travel order. Map points use local east and north metres.

The corner list uses names joined to existing OpenStreetMap way IDs. Corners are shared in-bounds nodes of ways with two or more distinct names. For repeated labels, the lowest node ID in text order supplies the point. The first example uses the first routable, nonzero pair in alphabetical order at noon on July 21, 2026. Pair selection looks at connectivity and length before evaluating direct sun. [Result and verification](RESULT.md)

## Run with Node 22

The CLI runs directly on Node 22. Installing the development packages is needed for typechecking and tests.

```sh
npm run --silent shade -- stats --json
npm run --silent shade -- route --from 40.7535,-73.9882 --to 40.7559,-73.9834 --utc 2026-07-21T16:00:00Z --json
npm run --silent shade -- route --from 40.7535,-73.9882 --to 40.7559,-73.9834 --utc 2026-01-21T17:00:00Z --mode winter --json
```

The coordinates are decimal `latitude,longitude`. Supply a UTC date and time ending in `Z` in years 0001 through 3000. `--area FILE` selects another version 1 extract. `--json` writes one JSON object to stdout, including for request errors. Without it, the CLI prints a short human-readable result.

| Exit code | Meaning |
| --- | --- |
| 0 | Route comparison, area statistics, or help returned |
| 1 | Area data could not be loaded or processed |
| 2 | Invalid command, flags, coordinates, mode, or UTC instant |
| 3 | No route because a point is outside the bounds or too far from an edge, or the snapped endpoints are disconnected |

Each successful comparison includes the snapped endpoints, solar position, shortest route, and a list of alternatives undominated among the sampled routes. The route entries contain length and sun in metres, duration at 1.3 m/s, geographic geometry, and edge ranges. The `warnings` array is also shown in the human result and in the browser comparison. Snap offsets are reported separately from route totals. At night all direct-sun distances are zero. In shade mode, the engine explicitly reports when the shortest route already minimizes modeled direct sun and when a shadier modeled route exists beyond the sampled results.

## Use the core

Import from `src/core/index.ts` in TypeScript or a Vite project.

```ts
import { buildNetwork, compareRoutes, exposureAt, loadArea } from './src/core/index.ts';

const network = buildNetwork(loadArea(areaJson));
const exposure = exposureAt(network, new Date('2026-07-21T16:00:00Z'));
const result = compareRoutes(
  exposure,
  { lat: 40.7535, lon: -73.9882 },
  { lat: 40.7559, lon: -73.9834 },
);
```

Reuse a network across instants and an exposure snapshot across endpoint pairs. The snapshot contains pieces of at most 5 m for each edge, with the original way ID and side on the network edge. A mapped sidewalk has its own way geometry. Sidewalks tagged only on the street way use separate modeled left and right geometries where tagged. `sun(lat, lon, utc)` returns degrees clockwise from true north and degrees above the geometric horizon.

The shade cost is `length × (1 + k × sunFraction)`. Winter uses `length × (1 − k × sunFraction)` with `0 ≤ k < 1`. The defaults sample seven weights per mode, including the shortest route at zero. Among equal shortest distances, the baseline prefers the mode's exposure goal within a tolerance of `1e-8` m for roundoff. The frontier filters equal or dominated results from the sampled weights. Shade mode also runs a minimum-sun search to establish whether the shortest route already has the least modeled direct sun.

## Data and verification

The bundled `data/area.json` covers roughly 1.2 × 1.2 km. It records the fetch and source snapshot timestamps, geographic bounds, and attribution. It is derived from a single usable public Overpass response. The extract keeps building footprint rings with heights, way/node topology, and the tags needed for walk access and exposure. The conversion script accepts a saved Overpass response, its UTC fetch timestamp, and a new destination file. It performs no network requests.

**Data attribution** © OpenStreetMap contributors, ODbL. The extract is available under the [Open Database License 1.0](data/ODbL-1.0.txt). Code is available under [0BSD](LICENSE).

```sh
npm ci
npm run typecheck
npm test
npm run --silent evaluate
npm run build
npx playwright install --with-deps --only-shell chromium
npm run test:browser
```

See [LIMITS.md](LIMITS.md) for modeling assumptions, [RESULT.md](RESULT.md) for the measured July comparison and verification, and [REVIEW.md](REVIEW.md) for the audit inputs and observed results.

# Walking Shade

Walking Shade compares pedestrian routes by length, estimated walking time, and metres in direct sun. The TypeScript engine and CLI run offline against a bundled Midtown Manhattan street and building extract. There are no runtime packages, credentials, paid services, or telemetry.

## Run with Node 22

The CLI runs directly on Node 22. Installing the development packages is needed for typechecking and tests.

```sh
npm run --silent shade -- stats --json
npm run --silent shade -- route --from 40.7535,-73.9882 --to 40.7559,-73.9834 --utc 2026-07-21T16:00:00Z --json
npm run --silent shade -- route --from 40.7535,-73.9882 --to 40.7559,-73.9834 --utc 2026-01-21T17:00:00Z --mode winter --json
```

The coordinates are `latitude,longitude`. Supply a UTC date and time ending in `Z`. `--area FILE` selects another version 1 extract. `--json` writes one JSON object to stdout, including for request errors. Without it, the CLI prints a short human-readable result.

| Exit code | Meaning |
| --- | --- |
| 0 | Route comparison, area statistics, or help returned |
| 1 | Area data could not be loaded or processed |
| 2 | Invalid command, flags, coordinates, mode, or UTC instant |
| 3 | No route because a point is outside the bounds or too far from an edge, or the snapped endpoints are disconnected |

Each successful comparison includes the snapped endpoints, solar position, shortest route, and a list of undominated alternatives. The route entries contain length and sun in metres, duration at 1.3 m/s, geographic geometry, and edge ranges. Snap offsets are reported separately. At night all direct-sun distances are zero. In shade mode, the engine explicitly reports when the shortest route already minimizes modeled direct sun.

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

The shade cost is `length × (1 + k × sunFraction)`. Winter uses `length × (1 − k × sunFraction)` with `0 ≤ k < 1`. The defaults sample seven weights per mode, including the shortest route at zero. The frontier filters equal or dominated results from the sampled weights. Shade mode also runs a minimum-sun search to establish whether the shortest route is already shadiest.

## Data and verification

The bundled `data/area.json` covers roughly 1.2 × 1.2 km. It records the fetch and source snapshot timestamps, geographic bounds, and attribution. It is derived from a single usable public Overpass response. The extract keeps building footprint rings with heights, way/node topology, and the tags needed for walk access and exposure. The conversion script accepts a saved Overpass response, its UTC fetch timestamp, and a new destination file. It performs no network requests.

**Data attribution** © OpenStreetMap contributors, ODbL. The extract is available under the [Open Database License 1.0](data/ODbL-1.0.txt). Code is available under [0BSD](LICENSE).

```sh
npm ci
npm run typecheck
npm test
npm run --silent evaluate
```

See [LIMITS.md](LIMITS.md) for modeling assumptions and [RESULT.md](RESULT.md) for the measured July comparison and verification.

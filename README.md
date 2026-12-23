# Shadetour

Walk 36 metres further and skip 877 metres of sun.

**Try it in your browser: https://driedsandwich.github.io/shadetour/** (no account, nothing to install)

Built during GenHacks 2026.

Shadetour compares pedestrian routes by length, estimated walking time, and metres in direct sun. The browser app, TypeScript engine, and CLI use a bundled Midtown Manhattan street and building extract. There are no runtime packages, credentials, paid services, or telemetry.

## Browser app

With Node 22, run these commands to build and preview the production site.

```sh
npm ci
npm run build
npm run preview
```

Publish the entire build output to a static server. The default Vite output directory is `dist`. The page works in a sub-folder and needs its HTML and JavaScript on initial load. Route changes, shadows, examples, and the licence work without a connection after that. Use `npm run dev` for local development.

The page opens with a computed summer example. Choose endpoints with the street-corner lists or use **Set on map** and click a map position. Change the date or move the time slider with the arrow keys to recalculate. Time is shown in New York local time from 06:00 through 20:00 in 15-minute steps. **Show building shadows** displays the current shadow polygons. The page shows the map's building-height coverage, the UTC instant, local time, and the sun's altitude and compass bearing. The route table reports distance, walking minutes, modeled direct sun, street-centreline distance, and distance inside footprints, including the share with unverified cover.

The reference page uses a framework-free controller. Create it with a Web Worker factory and dispatch `initialize` to prepare the map and load the first example. `getState()` returns the current JSON-serialisable snapshot. `subscribe(listener)` emits that snapshot immediately and returns an unsubscribe function. `dispatch(action)` accepts the typed actions. The snapshot exposes the map and its height counts, corners, examples, selected inputs, calculation status, solar context, shadow polygons, and any route comparison. Route pieces are contiguous metre offsets in travel order. Map points use local east and north metres.

The corner list uses names joined to existing OpenStreetMap way IDs. Corners are shared in-bounds nodes of ways with two or more distinct names. For repeated labels, the lowest node ID in text order supplies the point. The first example uses the first routable, nonzero pair in alphabetical order at noon on July 21, 2026. Pair selection looks at connectivity and length before evaluating direct sun. [Result and verification](RESULT.md)

## Run with Node 22

The CLI runs directly on Node 22. Installing the development packages is needed for typechecking and tests.

```sh
npm run --silent shade -- --json stats
npm run --silent shade -- route --from=40.7535,-73.9882 --to 40.7559,-73.9834 --utc 2026-07-21T12:00:00-04:00 --json
npm run --silent shade -- route --from 40.7535,-73.9882 --to 40.7559,-73.9834 --utc 2026-01-21T17:00:00Z --mode winter --json
```

The coordinates are decimal `latitude,longitude`. Supply an ISO instant with `Z` or a numeric offset such as `-04:00`. The resulting UTC instant must be in years 0001 through 3000. `--area FILE` selects a version 1 extract. It can declare a named `timeZone` for local-time output. An omitted `osmBaseAt` is read as null. Use `--json` before or after the command to write one JSON object to stdout, including for request errors. Value options accept both `--option value` and `--option=value`.

| Exit code | Meaning |
| --- | --- |
| 0 | Route comparison, area statistics, or help returned |
| 1 | The area file is missing, unreadable, invalid JSON or has an invalid field |
| 2 | Invalid command, flags, coordinates, mode, or ISO instant |
| 3 | No comparison because the map has no usable building heights, or no route exists for the requested endpoints |

Route results include the instant in UTC, local time if a zone is declared, and solar altitude and azimuth with a compass direction. A successful comparison includes the snapped endpoints, shortest route and alternatives undominated among the sampled routes. Each route gives length, walking time at 1.3 m/s, modeled sun, geographic geometry, edge ranges, and metres on street centrelines or inside footprints. `unverifiedFootprintM` is the portion inside footprints without a full-cover or indoor tag. At night all direct-sun distances are zero. The text result and page display the snap offsets when applicable. Route totals exclude those offsets.

The result gives the number of buildings with missing heights along with the counts of explicit heights and level-based estimates. Comparisons use buildings with known heights and tagged cover. Areas with no usable building heights return `no-comparison` with reason `no-known-heights`.

## Use the core

Import from `src/core/index.ts` in TypeScript or a Vite project.

```ts
import { buildNetwork, compareRoutes, exposureAt } from './src/core/index.ts';

const network = buildNetwork(areaJson);
const exposure = exposureAt(network, new Date('2026-07-21T16:00:00Z'));
const result = compareRoutes(
  exposure,
  { lat: 40.7535, lon: -73.9882 },
  { lat: 40.7559, lon: -73.9834 },
);
```

Reuse a network across instants and an exposure snapshot across endpoint pairs. The snapshot contains pieces of at most 5 m for each edge, with the original way ID and side on the network edge. A mapped sidewalk has its own way geometry. Sidewalks tagged only on the street use modeled left and right geometries. Sidewalks on the same physical side join across consecutive ways. Footprints can reduce the offset or move a modeled sidewalk to the centreline. An accessible pedestrian area contributes its mapped perimeter edges. The interior is outside the walking model. `sun(lat, lon, utc)` returns degrees clockwise from true north and degrees above the geometric horizon.

`buildNetwork` validates parsed extracts and reports invalid field paths. When the closest pair of snap points is disconnected, the engine looks for a connected pair within the snap limit and chooses the smallest combined snap offset.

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

### Shadow cross-check

A separate Python program recomputes sun or shade with [astral](https://pypi.org/project/astral/) for the sun position and [shapely](https://pypi.org/project/shapely/) for the buildings. It agreed at all 384 sampled street points at each of four times. Both programs read the same map data, so this does not test the building heights.

```sh
python3 -m pip install astral==3.2 shapely==2.2.0
node scripts/crosscheck/sample.ts > points.json
python3 scripts/crosscheck/crosscheck.py points.json
```

## Evaluation on July 21, 2026

The 200 seeded endpoint pairs were drawn from the largest connected component and compared at each local time. The table lists the previously published values followed by the rerun. Distances are Q1, median and Q3 in metres. Each alternative could add up to 10% to the shortest distance, the same limit the page uses for its second bar.

| New York time | Sun avoided, old → new | Extra distance, old → new | No gain, old → new |
| --- | --- | --- | ---: |
| 09:00 | 0.0 / 35.7 / 87.0 → 10.8 / 40.4 / 107.3 | 0.0 / 3.8 / 25.8 → 0.7 / 3.9 / 29.4 | 64 → 41 |
| 12:00 | 18.7 / 159.3 / 341.0 → 21.1 / 142.5 / 319.1 | 1.8 / 14.9 / 34.0 → 1.7 / 10.9 / 35.2 | 40 → 35 |
| 15:00 | 23.6 / 119.9 / 259.7 → 19.0 / 101.2 / 223.8 | 1.9 / 16.8 / 38.8 → 0.9 / 13.2 / 34.1 | 35 → 36 |
| 17:00 | 6.1 / 52.3 / 120.1 → 0.0 / 46.5 / 114.8 | 0.2 / 6.6 / 32.6 → 0.0 / 8.5 / 31.9 | 46 → 52 |

Joining same-side sidewalks changed the graph from 2,391 to 2,381 vertices, from 2,781 to 2,769 edges, and from 2,322 to 2,312 vertices in its largest component. That changed the seeded sample. Avoiding footprints changed some sidewalk distances and sun estimates at 09:00, 12:00 and 15:00. All 800 comparisons routed. The step-by-step reruns identify which values changed with each fix. [Evaluation and verification](RESULT.md)

The page opens at 12:00 EDT on July 21, 2026, from **6th Avenue & West 45th Street** to **East 36th Street & Park Avenue**. The shortest route is 1,337 m with 1,153 m in modeled direct sun. The route shown beside it is 1,373 m with 276 m in sun.

An earlier browser example runs at 12:00 EDT on July 21, 2026, from **41st Street & 5th Avenue** to **5th Avenue & East 34th Street & West 34th Street**. Its shortest route is **559.5 m** with **159.4 m** in modeled direct sun, the same as the previous run. The sampled weights found no shadier route for this pair. [Corner example verification](RESULT.md)

See [LIMITS.md](LIMITS.md) for modeling assumptions and [REVIEW.md](REVIEW.md) for the footprint audit.

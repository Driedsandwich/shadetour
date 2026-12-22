# Result

The offline TypeScript engine and JSON CLI are complete, and the unstyled browser app uses the same engine. The bundled Midtown Manhattan extract covers 40.7480° to 40.7588° N and 73.9925° to 73.9783° W, about 1.2 × 1.2 km. It was fetched at 2026-12-22 03:07:56 UTC from an OpenStreetMap snapshot dated 2026-12-22 03:06:44 UTC. The first public Overpass request returned a server-side error document. The second supplied the full extract. The data was trimmed once and is available under the [Open Database License 1.0](data/ODbL-1.0.txt). © OpenStreetMap contributors, ODbL.

| Building height provenance | Count |
| --- | ---: |
| Explicit height tag | 1,013 |
| Estimated from levels | 16 |
| Unknown | 141 |
| Total | 1,170 |

**86.6%** of buildings have a usable explicit height tag. The clipped walk network has 2,391 vertices and 2,781 edges. Its largest weakly connected component contains 2,322 vertices.

## 21 July 2026 evaluation

The same 200 seeded random start/end pairs were used at each time, drawn from distinct vertices in the largest weakly connected component with seed `20260721`. The year was set to 2026 and local time was New York daylight time (UTC−04:00). Each comparison chose the sampled alternative with the smallest direct-sun distance among those adding at most 10% to the shortest distance. This 10% cap is an evaluation choice. Routes with no qualifying improvement contribute zero to both measurements. Quartiles are linearly interpolated and shown in Q1, median, Q3 order.

| Local time | Sun avoided Q1 / median / Q3 (m) | Extra distance Q1 / median / Q3 (m) | No gain | Unroutable |
| --- | ---: | ---: | ---: | ---: |
| 09:00 | 0.0 / 35.7 / 87.0 | 0.0 / 3.8 / 25.8 | 64 | 0 |
| 12:00 | 18.7 / 159.3 / 341.0 | 1.8 / 14.9 / 34.0 | 40 | 0 |
| 15:00 | 23.6 / 119.9 / 259.7 | 1.9 / 16.8 / 38.8 | 35 | 0 |
| 17:00 | 6.1 / 52.3 / 120.1 | 0.2 / 6.6 / 32.6 | 46 | 0 |

All 800 route comparisons completed. These are modeled exposures on the bundled extract.

## Performance

Each timed run recalculated the shadow index and every edge's exposure, snapped one pair, and ran the full shade-mode route comparison. Parsing the area and building the static network were outside the timer. The benchmark used Node 22.24.0 on Linux x64 with an Intel N100 and 12 warm-up runs, then timed 80 runs cycling through the four July instants.

| Median | 95th percentile | Maximum | Under 300 ms |
| ---: | ---: | ---: | ---: |
| 12.1 ms | 23.8 ms | 31.2 ms | 80 / 80 |

A separate laptop benchmark remains unverified. The timings above are from the available test machine.

## Browser example and source data

The browser joins 245 named OpenStreetMap ways retrieved on December 22, 2026, to the existing way IDs. The join leaves the geometry, routing tags, and core extract intact. In-bounds shared nodes with distinct street names yield 86 selectable labels after keeping the lowest node ID in text order for each repeated label.

The default pair is the first pair in label order that produces a connected, nonzero shortest route. Corner labels are ordered by text. Starting at each label in turn, the rule tries the later labels in order. The pair is selected by connectivity and nonzero distance before any comparison of sunlight. The fixed summer date and time are July 21, 2026 at 12:00 in New York. The second example reverses that pair at 18:00 on January 21, 2026.

The default run went from 41st Street & 5th Avenue to 5th Avenue & East 34th Street & West 34th Street. The shortest route measured **559.5 m**, **7.2 min**, and **159.4 m in direct sun**. The sampled routes found no shadier alternative. The winter example reported night and zero direct-sun metres.

## Browser time steps

Headless Chromium 161 ran through all 57 time steps from 06:00 through 20:00 on the summer example date with the building shadow overlay visible. Each step ran from committed slider input through the updated SVG and result state. The 95th percentile uses the nearest rank.

| Measured work | Median | 95th percentile | Maximum |
| --- | ---: | ---: | ---: |
| Generate building shadow polygons in the worker | 0.30 ms | 1.00 ms | 2.30 ms |
| Complete worker calculation | 6.30 ms | 17.20 ms | 19.40 ms |
| Input dispatch through DOM update | 28.50 ms | 37.80 ms | 45.50 ms |

The worker total includes building shadows, street exposure, and the route comparison. Dispatch through DOM update includes worker messaging and the SVG update. Screen paint is outside the measurement. Playwright attaches the 57 individual measurements as `time-steps.csv`.

## Verification

Commands run with Node 22.24.0 and npm 11.20.0.

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run test:browser
npm run --silent shade -- stats --json
npm run --silent evaluate
npm audit
```

| Checks | Pass | Fail | Skip |
| --- | ---: | ---: | ---: |
| Existing unit and CLI tests | 21 | 0 | 0 |
| Browser-layer unit tests | 42 | 0 | 0 |
| Playwright production tests | 2 | 0 | 0 |
| Seeded July route comparisons | 800 | 0 | 0 |

- Strict TypeScript checking returned zero diagnostics. CI installs the dependencies, checks types, runs unit tests, builds the production site, and runs the browser tests.
- The sub-folder smoke test recorded two initial HTTP requests for the HTML and JavaScript. Subsequent example loads, keyboard and map changes, time changes, worker replacement, and the licence produced zero HTTP requests and zero WebSocket connections. The test blocked network access during those actions.
- Vite produced a single 830.63 kB JavaScript asset, 164.29 kB gzipped, and emitted its chunk-size warning. The bundled map and inline worker account for most of the payload.
- The CLI statistics and the July evaluation reproduced the existing graph and route results. The original reference check matched both geometric solar angles within 0.01° against the published worked example, and the original extract regeneration produced identical bytes.
- The dependency audit reported zero known vulnerabilities. The install emitted an informational warning about the esbuild development dependency's install script.

The reference page is unstyled for the later visual design. Browser verification covered headless Chromium. Firefox and Safari remain unverified. [Model and coverage limits](LIMITS.md)

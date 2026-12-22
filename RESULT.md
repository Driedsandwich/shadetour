# Result

The bundled Midtown Manhattan extract covers 40.7480° to 40.7588° N and 73.9925° to 73.9783° W, about 1.2 × 1.2 km. It was fetched at 2026-12-22 03:07:56 UTC from an OpenStreetMap snapshot dated 2026-12-22 03:06:44 UTC. © OpenStreetMap contributors, ODbL. [Open Database License 1.0](data/ODbL-1.0.txt)

| Building height provenance | Count |
| --- | ---: |
| Explicit height tag | 1,013 |
| Estimated from levels | 16 |
| Unknown | 141 |
| Total | 1,170 |

**86.6%** of buildings have a usable explicit height tag. The clipped walk network has 2,391 vertices and 2,781 edges. Its largest weakly connected component contains 2,322 vertices.

## Audit findings

- A continuous way through two coincident nodes previously lost its connection. The test walk took a 28.284 m bypass in place of its 20 m shortest path. The graph now retains zero-length connections between distinct consecutive nodes.
- Floating-point roundoff picked the wrong exposure among equal-length shortest routes. Exhaustive enumeration on 64 small graphs checked 384 comparisons against 2,790 simple paths. It found 17 baseline tie discrepancies before the fix and zero afterwards. An exact snap limit and the evaluation's exact 10% cap now include their boundary cases within roundoff tolerance.
- Explicit arcade, colonnade and booth cover is now honored by the model. The height converter now handles unambiguous cm, mm, standalone inches, leading-dot decimals and Unicode feet/inches marks instead of falling back to levels. A source conversion check reported 2.5 m explicit for a 250 cm tag that previously produced 12.8 m from levels.
- The CLI validates decimal coordinates and exits 2 for a hexadecimal latitude. The engine, CLI and page accept solar calculations over UTC years 0001 through 3000. The page now identifies a zero-distance same-point route even at night. At exactly overhead sun, the engine and overlay now keep the shadow on the footprint even for an extreme finite height.
- Core comparisons provide warnings for low sun, excluded snap offsets, sampled exposure, uncertain partial cover, and the limits of sampled alternatives. The CLI and page display these warnings. The shade-mode message now states when the minimum-sun search found an improvement that the sampled weights missed.

The audited 10%-detour example still omits a better capped candidate. Brute force gives 90 m sun on the 110 m route, while the only listed alternative is 123.902 m and falls outside the cap. An exhaustive frontier or constrained search would change the search contract and performance. The comparison now states the limit. Midpoint sampling also still misses sufficiently narrow shadows, and missing heights or parts still limit modeled coverage. [Audit inputs and observed output](REVIEW.md) · [Model limits](LIMITS.md)

UTC normalization, the March and November New York offset changes, the historical ambiguous local time, geometric sunrise and sunset, ordinary courtyard shadows, night, partial-edge walking, supported tunnels and building passages, and outside or disconnected endpoints reproduced the expected values or refusals. The CLI exit-code checks reproduced the documented outcomes. See C04–C17, C21–C25, G03 and G05–G08, K05–K08, S02 and S05–S10, T1–T10 and P07–P10. [Audit inputs and observed output](REVIEW.md)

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

Each timed run recalculated the shadow index and every edge's exposure, snapped one pair, and ran the full shade-mode route comparison. Parsing the area and building the static network were outside the timer. The audit used Node 22.24.0 and 12 warm-up runs, then timed 80 runs cycling through the four July instants.

| Median | 95th percentile | Maximum | Under 300 ms |
| ---: | ---: | ---: | ---: |
| 10.6 ms | 20.6 ms | 35.8 ms | 80 / 80 |

## Browser example and source data

The browser joins 245 named OpenStreetMap ways retrieved on December 22, 2026, to the existing way IDs. The join leaves the geometry, routing tags, and core extract intact. In-bounds shared nodes with distinct street names yield 86 selectable labels after keeping the lowest node ID in text order for each repeated label.

The default pair is the first pair in label order that produces a connected, nonzero shortest route. Corner labels are ordered by text. Starting at each label in turn, the rule tries the later labels in order. The pair is selected by connectivity and nonzero distance before any comparison of sunlight. The fixed summer date and time are July 21, 2026 at 12:00 in New York. The second example reverses that pair at 18:00 on January 21, 2026.

The default run went from 41st Street & 5th Avenue to 5th Avenue & East 34th Street & West 34th Street. The shortest route measured **559.5 m**, **7.2 min**, and **159.4 m in direct sun**. The sampled routes found no shadier alternative. The winter example reported night and zero direct-sun metres.

## Browser time steps

Headless Chromium 161 ran through all 57 time steps from 06:00 through 20:00 on the summer example date with the building shadow overlay visible. Each step ran from committed slider input through the updated SVG and result state. The 95th percentile uses the nearest rank.

| Measured work | Median | 95th percentile | Maximum |
| --- | ---: | ---: | ---: |
| Generate building shadow polygons in the worker | 0.30 ms | 1.00 ms | 6.90 ms |
| Complete worker calculation | 8.30 ms | 24.30 ms | 30.50 ms |
| Input dispatch through DOM update | 36.10 ms | 50.80 ms | 61.50 ms |

The worker total includes building shadows, street exposure, and the route comparison. Dispatch through DOM update includes worker messaging and the SVG update. Screen paint is outside the measurement. Playwright attaches the 57 individual measurements as `time-steps.csv`.

## Verification

Commands run with Node 22.24.0 and npm 11.20.0.

```sh
npm ci
npm run typecheck
npm test
npm run build
npx playwright install --only-shell chromium
npm run test:browser
npm run --silent shade -- stats --json
npm run --silent evaluate
```

| Checks | Pass | Fail | Skip |
| --- | ---: | ---: | ---: |
| Strict TypeScript check | 1 | 0 | 0 |
| Unit and CLI tests across six files | 85 | 0 | 0 |
| Production build | 1 | 0 | 0 |
| Playwright production tests | 5 | 0 | 0 |
| Seeded July route comparisons | 800 | 0 | 0 |
| Small-graph oracle comparisons | 384 | 0 | 0 |

- Strict TypeScript checking returned zero diagnostics. CI installs the dependencies, checks types, runs unit tests, builds the production site, and runs the browser tests.
- The sub-folder smoke test recorded two initial HTTP requests for the HTML and JavaScript. Subsequent example loads, keyboard and map changes, time changes, worker replacement, and the licence produced zero HTTP requests and zero WebSocket connections. The test blocked network access during those actions.
- Vite produced a single 832.57 kB JavaScript asset, 165.08 kB gzipped, and emitted its chunk-size warning. The bundled map and inline worker account for most of the payload.
- The CLI statistics, the July evaluation and the browser example reproduced the published exposure and distance figures. The unit test also matched both geometric solar angles within 0.01° against the published worked example.
- The original 63 unit tests passed. The 19 initial regression cases failed against the original behavior. The partial-cover warning and exactly overhead cases also failed before their fixes. All 21 audit tests pass, along with the controller suite's generated case for the new solar date rejection.
- The initial browser launch failed both original tests because the requested Chromium executable was missing. Installing the Playwright browser yielded two original passes and three new tests that reproduced missing low-sun text, nightly same-point masking and the far-future date answer. After the fixes, the production suite passed all five tests.

Two pre-existing assertions were updated for intentional behavior changes. “Reports no alternatives when all edges are sunlit or at night” now expects the message to specify modeled direct sun. “Opens the computed example under a subfolder and remains functional with zero later requests” now expects a same-point message when the start and end coincide at night. The fake worker comparison fixture also carries the new warning field.

The reference page is unstyled for the later visual design. Browser verification covered headless Chromium. Firefox and Safari remain unverified. [Model and coverage limits](LIMITS.md)

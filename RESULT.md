# Result

## Shadetour page

The bars and map routes use saturated amber for sun and hatched deep blue for shade. The map takes 40 percent of the desktop comparison and opens around both routes. A whole-area toggle gives the wider view. Light grey buildings and softened blue shadows leave the solid and dashed route traces prominent.

The time slider keeps the last completed comparison visible while the worker updates the map and bars together. Playback runs from 10:00 to 16:00 in about six seconds. With reduced motion, it advances in hourly steps without animation.

### Verification

| Check | Passed | Failed |
| --- | ---: | ---: |
| Strict TypeScript check | 1 | 0 |
| Unit tests across eight files | 106 | 0 |
| Production build | 1 | 0 |
| Chromium browser tests | 11 | 0 |

The Chromium suite exercised all 57 slider positions and observed zero network requests after loading. It also checked the whole-area toggle, exposure colours and route geometry, updates during a held drag, keyboard focus across redraws, forced colours and both playback modes. All seven existing browser tests passed alongside four new tests. The build emitted its JavaScript chunk-size advisory.

### Screenshot review

The first captures left a wide blank strip beside the mapped area and pushed the time controls below the desktop first view. The revised map frame limits space outside the data, and tighter vertical spacing brings the slider, playback button and help into view. The mobile map title and whole-area toggle fit on one line.

| Capture | Dimensions |
| --- | --- |
| `first-view-1280x720.png` | 1280 × 720 |
| `full-page-1280.png` | 1280 × 847 |
| `full-page-390.png` | 390 × 1589 |
| `15-00-bar-highlight.png` | 1280 × 720 |

At 15:00 the interaction capture highlights the same shade section on the alternative bar and the map, from 400.4 m to 479.3 m along the walk.

### Figures used in the project description

These come from the page's corner list and the engine at 12:00 EDT on July 21, 2026.

| Walk | Shortest: length / sun | Alternatives found: length / sun |
| --- | --- | --- |
| 6th Avenue & West 45th Street to East 36th Street & Park Avenue | 1,336.8 / 1,152.6 m | 1,354.6 / 356.2 m and 1,372.9 / 275.8 m |
| 6th Avenue & West 36th Street to 6th Avenue & West 45th Street | 730.7 / 441.7 m | 1,086.2 / 244.3 m, beyond the 10% limit of 803.8 m |

## Earlier engine and command-line results

The bundled Midtown Manhattan extract covers 40.7480° to 40.7588° N and 73.9925° to 73.9783° W, about 1.2 × 1.2 km. It was fetched at 2026-12-22 03:07:56 UTC from an OpenStreetMap snapshot dated 2026-12-22 03:06:44 UTC. © OpenStreetMap contributors, ODbL. [Open Database License 1.0](data/ODbL-1.0.txt)

| Building height provenance | Count |
| --- | ---: |
| Explicit height tag | 1,013 |
| Estimated from levels | 16 |
| Unknown | 141 |
| Total | 1,170 |

**86.6%** of buildings have a usable explicit height tag. The clipped walk network now has **2,381 vertices, 2,769 edges and 2,312 vertices in the largest weakly connected component**. The published counts were 2,391, 2,781 and 2,322. Joining same-side sidewalks removed the redundant junction geometry.

## Follow-up regressions

The focused suite ran against the original code before the fixes and finished with **0 passes and 15 failures**. A supplemental way-order case then failed on the first implementation of sidewalk clearance. After making the reductions independent of way order, the focused suite finished with **16 passes and 0 failures**. The original page also failed the new coverage assertion in Chromium. All eleven requested behaviors reproduced.

| Item | Failing input and observed behavior | Passing check |
| --- | --- | --- |
| 1 | A 200 m road with one building of unknown height returned a normal comparison. | The core and CLI refuse the comparison and report 1 of 1 buildings without height. The worker carries the count to the page. Mixed coverage qualifies the finding and reports the actual count. |
| 2 | The CLI rejected `2026-08-01T09:00:00-04:00`. | JSON and text identify 13:00 UTC, 09:00 in the declared New York zone, altitude and azimuth east. An impossible calendar date remains invalid. |
| 3 | Two 100 m ways with `sidewalk=both` charged 208 m along one straight side. | The same-side walk measures 200 m, including when one way's node order is reversed. Exhaustive traversal verifies 363 ordered vertex comparisons across the original, junction-split and bend-split graphs. A spur crossing still costs 8 m, and the 90° corner crossing costs 11.314 m. |
| 4 | A 6 m street with buildings alongside both modelled sidewalks gave 0 m of sun with overhead light. | The 200 m route has 200 m of modeled sun, and the sidewalk stays outside both buildings even when their heights are unknown. Reordering obstructed split ways now keeps the same 40 m length in the supplemental case. |
| 5 | An endpoint beside a 20 m isolated path could not reach the destination on the adjacent road. | The start snaps 8 m to the connected road, the route is 200 m, and the text displays the snap offset. |
| 6 | A partially traversed edge through overlapping footprints reported no footprint length. | The route reports 7 m inside the union and 7 m with unverified cover. With the passage tag, the unverified portion becomes zero. The bundled midpoint totals reproduce against footprints with usable heights. [Tag breakdown](REVIEW.md) |
| 7 | Missing files, invalid JSON and an unknown way node got the same CLI error. Omitting `osmBaseAt` failed validation. | The CLI distinguishes the causes, including the exact invalid field `ways[0].nodes[1]`. Missing `osmBaseAt` becomes null. |
| 8 | A square pedestrian area had no routable edge. | A 20 m square gives a 40 m corner-to-corner perimeter walk and warns that interiors are not modeled. |
| 9 | `--json stats` and `--from=LAT,LON` produced usage errors. | Both forms return successful JSON. |
| 10 | A 190 m partial walk along a street without sidewalk tags had no centreline count. | The route reports 190 m of centreline distance. A mapped sidewalk reports zero street-centreline metres. |
| 11 | A raw object passed to `buildNetwork` caused an incidental TypeError. | A missing version and a dangling way node give field-specific validation messages. |

## Prior audit findings

- A continuous way through two coincident nodes previously lost its connection. The test walk took a 28.284 m bypass in place of its 20 m shortest path. The graph now retains zero-length connections between distinct consecutive nodes.
- Floating-point roundoff picked the wrong exposure among equal-length shortest routes. Exhaustive enumeration on 64 small graphs checked 384 comparisons against 2,790 simple paths. It found 17 baseline tie discrepancies before the fix and zero afterwards. An exact snap limit and the evaluation's exact 10% cap now include their boundary cases within roundoff tolerance.
- Explicit arcade, colonnade and booth cover is now honored by the model. The height converter now handles unambiguous cm, mm, standalone inches, leading-dot decimals and Unicode feet/inches marks instead of falling back to levels. A source conversion check reported 2.5 m explicit for a 250 cm tag that previously produced 12.8 m from levels.
- The CLI validates decimal coordinates and exits 2 for a hexadecimal latitude. The engine, CLI and page accept solar calculations over UTC years 0001 through 3000. The page now identifies a zero-distance same-point route even at night. At exactly overhead sun, the engine and overlay now keep the shadow on the footprint even for an extreme finite height.
- Core comparisons provide warnings for low sun, excluded snap offsets, sampled exposure, uncertain partial cover, and the limits of sampled alternatives. The CLI and page display these warnings. The shade-mode message now states when the minimum-sun search found an improvement that the sampled weights missed.

The audited 10%-detour example still omits a better capped candidate. Brute force gives 90 m sun on the 110 m route, while the only listed alternative is 123.902 m and falls outside the cap. An exhaustive frontier or constrained search would change the search contract and performance. The comparison now states the limit. Midpoint sampling also still misses sufficiently narrow shadows, and missing heights or parts still limit modeled coverage. [Audit inputs and observed output](REVIEW.md) · [Model limits](LIMITS.md)

UTC normalization, the March and November New York offset changes, the historical ambiguous local time, geometric sunrise and sunset, ordinary courtyard shadows, night, partial-edge walking, supported tunnels and building passages, and outside or disconnected endpoints reproduced the expected values or refusals. The CLI exit-code checks reproduced the documented outcomes. See C04–C17, C21–C25, G03 and G05–G08, K05–K08, S02 and S05–S10, T1–T10 and P07–P10. [Audit inputs and observed output](REVIEW.md)

## 21 July 2026 evaluation

The same 200 seeded random start/end pairs were used at each time within a run. The published evaluation samples distinct vertices in the largest weakly connected component using seed `20260721`, with local time in New York (UTC−04:00). Each comparison chooses the sampled alternative with the smallest direct-sun distance among routes adding at most 10% to the shortest distance. Routes with no qualifying improvement contribute zero to both measures. Quartiles are linearly interpolated.

| Local time | Sun avoided Q1 / median / Q3 (m) | Extra distance Q1 / median / Q3 (m) | No gain | Unroutable |
| --- | ---: | ---: | ---: | ---: |
| 09:00 | 10.8 / 40.4 / 107.3 | 0.7 / 3.9 / 29.4 | 41 | 0 |
| 12:00 | 21.1 / 142.5 / 319.1 | 1.7 / 10.9 / 35.2 | 35 | 0 |
| 15:00 | 19.0 / 101.2 / 223.8 | 0.9 / 13.2 / 34.1 | 36 | 0 |
| 17:00 | 0.0 / 46.5 / 114.8 | 0.0 / 8.5 / 31.9 | 52 | 0 |

At 12:00 the two largest savings were 652.6 and 894.3 m. The page's first example saves 877 m, so one pair in 200 did as well.

All 800 route comparisons completed. The baseline rerun reproduced every previously published quartile and route count. The complete old and new values are listed together in the README. [Evaluation changes](README.md#evaluation-on-july-21-2026)

The intermediate run with same-side joining alone changed the graph and the list of vertices used by the seeded sampler. Its numbers below isolate that step. Enabling footprint avoidance on top of joining then altered the listed cells at 09:00, 12:00 and 15:00. At 15:00 the extra-distance Q1 changed from 0.8 to 0.9 m and the no-gain count fell from 37 to 36. At 17:00 the sidewalk joining step accounts for every change. The run with both geometry fixes and the original nearest-pair policy produced the same results as the final run, so the connected-snap retry did not change these seeded figures.

| Local time | Sun avoided after joining only (m) | Extra distance after joining only (m) | No gain after joining only |
| --- | ---: | ---: | ---: |
| 09:00 | 11.7 / 40.4 / 107.3 | 0.7 / 3.9 / 29.4 | 41 |
| 12:00 | 24.9 / 142.5 / 319.1 | 1.9 / 12.2 / 35.6 | 34 |
| 15:00 | 19.0 / 101.2 / 223.8 | 0.8 / 13.2 / 34.1 | 37 |
| 17:00 | 0.0 / 46.5 / 114.8 | 0.0 / 8.5 / 31.9 | 52 |

The snap retry did change a separate published boundary probe. The C24 request, previously disconnected, now snaps 24.6 m from the start and 8.2 m from the end. Its shortest route is 1,319.8 m with 1,186.9 m in modeled sun. [Original boundary probe](REVIEW.md#cli)

## Performance

The published benchmark recalculates the shadow index and every edge's exposure, snaps one pair, and runs a full shade comparison. Static network construction is outside the timer. Both runs used Node 22.24.0, 12 warm-up runs and 80 timed runs. These timings vary by run and by the sampled endpoint pairs.

| Measurement | Previously published | Rerun |
| --- | ---: | ---: |
| Median | 10.6 ms | 8.6 ms |
| 95th percentile | 20.6 ms | 15.9 ms |
| Maximum | 35.8 ms | 19.0 ms |
| Under 300 ms | 80 / 80 | 80 / 80 |

## Browser example and source data

The browser joins 245 named OpenStreetMap ways retrieved on December 22, 2026, to the existing way IDs. The join leaves the geometry, routing tags, and core extract intact. In-bounds shared nodes with distinct street names yield 86 selectable labels after keeping the lowest node ID in text order for each repeated label.

The default pair is the first pair in label order that produces a connected, nonzero shortest route. Corner labels are ordered by text. Starting at each label in turn, the rule tries the later labels in order. The pair is selected by connectivity and nonzero distance before any comparison of sunlight. The fixed summer date and time are July 21, 2026 at 12:00 in New York. The second example reverses that pair at 18:00 on January 21, 2026.

At **12:00 EDT on July 21, 2026** (16:00 UTC), the documented browser example went from **41st Street & 5th Avenue** to **5th Avenue & East 34th Street & West 34th Street**. Before and after, its shortest route measured **559.5 m**, **7.2 min**, and **159.4 m in modeled direct sun**. It reported 0.0 m on street centrelines and 0.0 m inside footprints. The sampled weights returned no shadier alternative. The sun was at 65.68° altitude and 142.26° azimuth (SE). The winter example reported night and zero direct-sun metres.

The separate reported pair of figures, **1,344 m with 927 m in sun** and **1,351 m with 507 m in sun**, could not be tied to a route in the supplied snapshot. The checked-in example gives the 559.5 m result above. The verification tested all 7,310 ordered distinct pairs of the 86 selectable corners on the original graph at 12:00 EDT on July 21, 2026. No shortest route and sampled alternative matched the reported figures to the nearest metre. The check also considered repeated corner labels that the page normally deduplicates. The original corner labels, coordinates or command are needed to recompute that particular comparison.

## Earlier browser time steps

Headless Chromium 161 ran through all 57 time steps from 06:00 through 20:00 on the summer example date with the building shadow overlay visible. Each step ran from committed slider input through the updated SVG and result state. The 95th percentile uses the nearest rank.

| Measured work | Published median / p95 / max (ms) | Rerun median / p95 / max (ms) |
| --- | ---: | ---: |
| Generate building shadow polygons in the worker | 0.30 / 1.00 / 6.90 | 0.30 / 1.30 / 2.30 |
| Complete worker calculation | 8.30 / 24.30 / 30.50 | 7.60 / 16.50 / 33.90 |
| Input dispatch through DOM update | 36.10 / 50.80 / 61.50 | 31.20 / 47.40 / 86.80 |

The worker total includes building shadows, street exposure, and the route comparison. Dispatch through DOM update includes worker messaging and the SVG update. Screen paint is outside the measurement. Playwright attaches the 57 individual measurements as `time-steps.csv`.

## Earlier verification

Commands ran with Node 22.24.0 and npm 11.20.0. Chromium 161 was installed with Playwright before the browser tests.

```sh
npm ci
npm run typecheck
npm test
npm run build
npx playwright install --only-shell chromium
npm run test:browser
npm run --silent shade -- --json stats
npm run --silent evaluate
```

| Checks | Pass | Fail | Skip |
| --- | ---: | ---: | ---: |
| Strict TypeScript check | 1 | 0 | 0 |
| Unit and CLI tests across eight files | 105 | 0 | 0 |
| Production build | 1 | 0 | 0 |
| Playwright production tests | 6 | 0 | 0 |
| Seeded July route comparisons | 800 | 0 | 0 |
| Small-graph oracle comparisons across the two suites | 747 | 0 | 0 |

- The unit count changed from 85 to 105. The browser count changed from 5 to 6. The original small-graph oracle passed 384 comparisons and the sidewalk split oracle passed 363.
- The subfolder smoke test still saw two initial requests for HTML and JavaScript and zero later requests or sockets. It exercised the date, slider, map, examples and worker replacement while blocking further network access. The page remains unstyled.
- Vite produced one 842.10 kB JavaScript asset, 168.59 kB gzipped, up from 832.57 kB and 165.08 kB. The asset includes the new graph, reporting and validation code and the area time zone. Vite emitted its chunk-size warning again.
- The first browser baseline attempt hit a missing Chromium executable. After installation, the new plain-page test failed on the original bundle because the height count was absent. The final production suite passed all six tests.

Existing assertions adjusted for intentional changes:

- “reports no alternatives when all edges are sunlit or at night” now expects the known-height and mapped-cover qualification.
- “does not connect geometric crossings without shared nodes or walk through foot=no” now uses a 5 m snap limit to isolate the original topology assertion. With the default limit the new rule can snap both endpoints to one component.
- “snaps inside a way, charges only traversed pieces, and respects one-way directions,” the crossing test, and “includes a point lying exactly on the maximum snap distance” assert the expanded refusal object with the original status and reason plus solar and height metadata.
- The shared synthetic fixture provides a remote known-height building when a test supplies no buildings, so the existing route tests still exercise valid comparisons. The all-unknown and empty-building cases have explicit refusal tests. The worker and controller fixtures carry the new fields.

Firefox and Safari remain unverified. [Model and coverage limits](LIMITS.md)

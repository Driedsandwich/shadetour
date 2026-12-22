# Engine and command-line review

## Footprint overlap on the bundled map

The pre-fix graph reproduces the reported **2,014.7 m** of centreline edges and **295.7 m** of mapped sidewalk edges by summing the full length of each pre-fix graph edge whose midpoint falls inside a footprint with a usable height. A building's courtyard holes are excluded. Each edge is counted once even if several footprints overlap. The graph's `centre` category also includes pedestrian-only paths with their mapped geometry. The metre totals describe the midpoint-selected edges and are distinct from the intersecting metres reported per route.

| Way tags at the midpoint-selected edges | Centreline edges | Centreline m | Mapped sidewalk edges | Mapped sidewalk m |
| --- | ---: | ---: | ---: | ---: |
| `tunnel=building_passage` | 5 | 308.3 | 2 | 222.5 |
| Other tunnel tags | 37 | 1,563.3 | 0 | 0.0 |
| Full `covered` tag without a tunnel tag | 17 | 78.7 | 6 | 56.1 |
| Indoor | 0 | 0.0 | 0 | 0.0 |
| Overlap without a full-cover or indoor tag | 4 | 64.4 | 5 | 17.1 |
| Total | 63 | 2,014.7 | 13 | 295.7 |

Classify a building passage before other tunnels, then fully covered ways, then overlaps without those tags. The extract contains no positive indoor-tagged routing ways. Its converter excludes `indoor=yes` and `highway=corridor`, so zero in the table reflects the extract's routing scope. The unverified centreline overlap is service way `w1425797050`. The mapped sidewalk overlaps are on `w833665322`, `w1121582598` and `w1121582601`. Their tags do not establish overhead cover.

Including footprints with missing heights gives **4,046.5 m** of centreline edges and **2,504.4 m** of mapped sidewalk edges by the same midpoint rule. The unverified portions of those midpoint-selected edges total **1,931.7 m** and **2,225.8 m**, respectively. Buildings without usable heights contribute no building shadow. With the sidewalk fix, two offset edges of way `w1049920716` whose midpoints were inside footprints use centreline fallback. No remaining left/right offset edge intersects a footprint in the rerun.

To reproduce the midpoint audit, build the graph, project the building rings, and test the midpoint of each `centre` or `mapped` edge against the union of the projected footprints. Repeat with and without buildings whose `heightM` is null. Look up each edge's `wayId`, group it by the tags above, and sum the full edge lengths. The route readout uses segment/footprint intersection intervals instead. It clips them to the used edge ranges and reports both total inside-footprint metres and the subset with unverified cover. A modelled prism can shade that subset, so the result explicitly marks cover as unverified. [Model limits](LIMITS.md)

## Previous audit

The tables below retain the previous audit's before-and-after observations. Its output predates this follow-up. The CLI now accepts C13's numeric offset and identifies C15 as a missing file. The current results and test runs are recorded separately. [Follow-up results](RESULT.md)

Route triples are length in metres, minutes and modeled direct-sun metres. Numeric display is rounded in the tables. JSON summaries retain the fields needed to evaluate each result.

## CLI

Run each row's arguments after `node --disable-warning=ExperimentalWarning --experimental-strip-types src/cli.ts`. Exit status is recorded independently from stdout. The synthetic inputs named below are defined under [reproduction commands](#reproduction-commands).

| Input and command | Expected | Actual before changes | Finding | Final result |
| --- | --- | --- | --- | --- |
| C01 `stats --json` | Exit 0 with height counts and explicit share. | Exit 0. 1170 total, 1013 explicit, 16 estimated, 141 unknown, 86.581197% explicit. | Fine | Fine on rerun. |
| C02 `route --from 40.7535,-73.9882 --to 40.7559,-73.9834 --utc 2026-07-21T16:00:00Z --json` | Model distance and time agree at 1.3 m/s. Shade alternatives have fewer sun metres. | Exit 0. day, altitude 65.679°. Shortest 663.174 / 8.502 / 648.409. Alternatives k=0.35 727.181 / 9.323 / 253.158, k=3 811.593 / 10.405 / 208.532. Snap offsets 13.867 and 8.229 m. | Fine | Fine on rerun. |
| C03 `route --from 40.7535,-73.9882 --to 40.7559,-73.9834 --utc 2026-01-21T17:00:00Z --mode winter --json` | Winter route prefers more direct sun. At 12:00 EST the sun is above the horizon. | Exit 0. day, altitude 29.435°. Shortest 663.174 / 8.502 / 215.940. Alternatives k=0.45 682.409 / 8.749 / 278.940. | Fine | Fine on rerun. |
| C04 `route --from 40.7535,-73.9882 --to 40.7559,-73.9834 --utc 2026-12-21T05:00:00Z --json` | December night gives zero sun. | Exit 0. night, altitude -72.635°. Shortest 663.174 / 8.502 / 0.000. No alternatives. | Fine | Fine on rerun. |
| C05 `route --from 40.7535,-73.9882 --to 40.7559,-73.9834 --utc 2026-07-21T09:45:00Z --json` | Just before geometric sunrise. Night and zero sun. | Exit 0. night, altitude -0.422°. Shortest 663.174 / 8.502 / 0.000. No alternatives. | Fine | Fine on rerun. |
| C06 `route --from 40.7535,-73.9882 --to 40.7559,-73.9834 --utc 2026-07-21T09:50:00Z --json` | Just after geometric sunrise. Positive altitude and low-sun flag. | Exit 0. low-sun, altitude 0.418°. Shortest 663.174 / 8.502 / 0.000. No alternatives. | Fine | No numeric change. The JSON now also carries the low-sun warning. |
| C07 `route --from 40.7535,-73.9882 --to 40.7559,-73.9834 --utc 2026-07-22T00:16:00Z --json` | Just before geometric sunset. Positive altitude and low-sun flag. | Exit 0. low-sun, altitude 0.136°. Shortest 663.174 / 8.502 / 81.633. Alternatives k=1.5 724.744 / 9.292 / 39.820. | Fine | No numeric change. The JSON now also carries the low-sun warning. |
| C08 `route --from 40.7535,-73.9882 --to 40.7559,-73.9834 --utc 2026-07-22T00:24:00Z --json` | Just after geometric sunset. Night and zero sun. | Exit 0. night, altitude -1.205°. Shortest 663.174 / 8.502 / 0.000. No alternatives. | Fine | Fine on rerun. |
| C09 `route --from 40.7535,-73.9882 --to 40.7535,-73.9882 --utc 2026-07-21T16:00:00Z --json` | Same input point gives zero metres, minutes and sun. | Exit 0. day, altitude 65.679°. Shortest 0.000 / 0.000 / 0.000. No alternatives. Start and end snap to the same point. | Fine | No numeric change. The excluded snap offsets are now displayed. |
| C10 `route --from 0,0 --to 40.7559,-73.9834 --utc 2026-07-21T16:00:00Z --json` | Exit 3 with start outside. | Exit 3. `start-outside` | Fine | Fine on rerun. |
| C11 `route --from 40.7535,-73.9882 --to 40.7589,-73.9834 --utc 2026-07-21T16:00:00Z --json` | Exit 3 with end outside. | Exit 3. `end-outside` | Fine | Fine on rerun. |
| C12 `route --from 40.7535,-73.9882 --to 40.7559,-73.9834 --utc 2026-02-29T16:00:00Z --json` | Exit 2 for a non-leap-day date. | Exit 2. usage. Invalid UTC calendar date or time. | Fine | Fine on rerun. |
| C13 `route --from 40.7535,-73.9882 --to 40.7559,-73.9834 --utc 2026-07-21T12:00:00-04:00 --json` | Exit 2 for an offset in place of UTC Z, per CLI contract. | Exit 2. usage. Use an ISO UTC instant ending in Z. | Fine | Fine on rerun. |
| C14 `route --from 40.7535,-73.9882 --to 40.7559,-73.9834 --utc 2026-07-21T16:00:00Z --mode invalid --json` | Exit 2 for an invalid mode. | Exit 2. usage. Mode must be shade or winter. | Fine | Fine on rerun. |
| C15 `stats --area missing-area.json --json` | Exit 1 for an unreadable extract. | Exit 1. data. The area could not be loaded or processed. | Fine | Fine on rerun. |
| C16 `go --json` | Exit 2 for an unknown command. | Exit 2. usage. Expected stats or route. Use --help for usage. | Fine | Fine on rerun. |
| C17 `help --json` | Exit 0 with usage. | Exit 0. `shade stats [--area FILE] [--json]` / `shade route --from LAT,LON --to LAT,LON --utc YYYY-MM-DDTHH:mm:ssZ` / `[--mode shade\\|winter] [--area FILE] [--json]` | Fine | Fine on rerun. |
| C18 `route --from 0x28,-73.9882 --to 40.7559,-73.9834 --utc 2026-07-21T16:00:00Z --json` | Exit 2 for a hexadecimal rather than decimal latitude. | Exit 3. `start-outside` | Fault | Fixed. Exit 2. usage. Expected LAT,LON coordinates in decimal degrees. |
| C19 `route --from 40.7535,-73.9882 --to 40.7559,-73.9834 --utc 9999-07-21T16:00Z --json` | Refuse a date outside the chosen model interval. | Exit 0. day, altitude 63.177°. Shortest 663.174 / 8.502 / 639.051. Alternatives k=0.35 727.181 / 9.323 / 248.504, k=3 811.593 / 10.405 / 202.449. Exposure trade-offs found. | Fault | Fixed. Exit 2. usage. Choose a UTC date in years 0001 through 3000 for the solar model. |
| C20 `route --from 40.7535,-73.9882 --to 40.7559,-73.9834 --utc 2026-07-21T09:50Z` | The text result warns about low sun. | Exit 0. The shortest route is already the shadiest. / k=0  663.2 m  8.5 min  0.0 m in sun / © OpenStreetMap contributors, ODbL | Documented limit, missing text warning | Fixed. Exit 0. The shortest route already has the least modeled direct sun. / k=0  663.2 m  8.5 min  0.0 m in sun / Low sun. Small errors in the map or solar position can move long shadows substantially. / Snap offsets of 13.9 m at the start and 8.2 m at the end are excluded from route distance, time and exposure. / Access inside or under buildings depends on the map. Walking time assumes 1.3 m/s with no waiting. / Direct sun is modeled at one instant using solid building footprints and fully shaded tagged cover. Sampling can miss short gaps and shift shadow edges. The estimate omits building parts and shadows from missing buildings or heights. / © OpenStreetMap contributors, ODbL |
| C21 `route --from 40.7535,-73.9882 --to 40.7559,-73.9834 --utc 2026-03-20T16:00:00Z --json` | March midday is above the horizon, with lower altitude than July. | Exit 0. day, altitude 46.807°. Shortest 663.174 / 8.502 / 445.997. Alternatives k=0.35 727.349 / 9.325 / 131.152, k=0.75 769.040 / 9.859 / 64.480. | Fine | Fine on rerun. |
| C22 `route --from 40.7535,-73.9882 --to 40.7559,-73.9834 --utc 2026-07-21T16:00:00.25Z --json` | Fractional UTC is accepted and retained. | Exit 0. day, altitude 65.679°. Shortest 663.174 / 8.502 / 648.409. Alternatives k=0.35 727.181 / 9.323 / 253.158, k=3 811.593 / 10.405 / 208.532. `2026-07-21T16:00:00.250Z`. | Fine | Fine on rerun. |
| C23 `route --from 40.7535,-73.9882 --to 40.7559,-73.9834 --utc 2026-07-21T16:00:00Z --from 40.7535,-73.9882 --json` | Exit 2 for a duplicate value option. | Exit 2. usage. Invalid or duplicate option. | Fine | Fine on rerun. |
| C24 `route --from 40.7480,-73.9783 --to 40.7559,-73.9834 --utc 2026-07-21T16:00:00Z --json` | A boundary point either routes on its snapped component or yields a clear refusal. | Exit 3. `disconnected` | Fine | Fine on rerun. |
| C25 `route --from 40.7535,-73.9882 --to 40.7535,-73.9882 --utc 2026-01-21T23:00:00Z --json` | At night, the same-point message still explains the zero distance. | Exit 0. night, altitude -11.389°. Shortest 0.000 / 0.000 / 0.000. No alternatives. Start and end snap to the same point. | Fine | No numeric change. The excluded snap offsets are now displayed. |
| C26 `route --from 0x28,-74.0001 --to 40,-74 --utc 2026-07-21T16:00Z --area decimal-area.json --json` | Reject a hexadecimal latitude even when it resolves to a routable position. | Exit 0, shortest 8.539 / 0.109 / 8.539. | Fault | Fixed. Exit 2, “Expected LAT,LON coordinates in decimal degrees.” |

## Small graphs, cover, geometry and time

Run the core probe block below with `TZ=Asia/Tokyo`. The same block with `TZ=America/New_York` produced byte-identical output after the changes. Graph coordinates in these rows are local metres. The geographic input is obtained using the fixture projection.

| Input and command | Expected | Actual before changes | Finding | Final result |
| --- | --- | --- | --- | --- |
| G01 Consecutive nodes at (10,0), with a bypass via (10,10) | 20 m via the direct way and 20/78 min. | 28.284271 / 0.362619 / 28.284271 via the bypass. | Fault | Fixed. 20.000000 / 0.256410 / 20.000000 via the direct way. |
| G02 Equal mirrored routes at y=2.3, shade mode | Zero-sun shortest and no spurious alternative. | 43.081318 / 0.552325 / 43.081318 as shortest, plus a zero-sun route at the same distance to 8 decimals. | Fault | Fixed. 43.081318 / 0.552325 / 0.000000, no alternative. |
| G03 Equal mirrored routes at y=2.3, winter mode | Sunlit shortest and no unnecessary alternative. | 43.081318 / 0.552325 / 43.081318, no alternative. | Fine | Fine on rerun. |
| G04 Snap cap exactly 49.999999999748205 m, equal to measured offset | Admit the boundary point. | `start-unmatched`. | Snap boundary fault | Fixed. 40.000000 / 0.512821 / 40.000000. |
| G05 Same point, cap 0.001 m below measured offset | Refuse the snap. | `start-unmatched`. | Fine | Fine on rerun. |
| G06 (5,2) to (17,-1) on a 40 m horizontal way | 12 route metres and warn that offsets are excluded. | 12.000000 / 0.153846 / 12.000000, offsets 2 m and 1 m in the core result. No exclusion warning. | Documented limit, missing warning | Warning added. Distance, time and sun exclude both offsets. |
| G07 Start 55 m from the only way, default 50 m cap | Refuse the snap. | `start-unmatched`. | Fine | Fine on rerun. |
| G08 (17,-1) to (5,2) against a forward-only way | Refuse the reverse walk. | `disconnected`. | Fine | Fine on rerun. |
| K01 20 m walk tagged `covered=arcade` | 0 sun metres for mapped full cover. | 20.000000 / 0.256410 / 20.000000. | Fault | Fixed. 20.000000 / 0.256410 / 0.000000. |
| K02 20 m walk tagged `covered=colonnade` | 0 sun metres for mapped full cover. | 20.000000 / 0.256410 / 20.000000. | Fault | Fixed. 20.000000 / 0.256410 / 0.000000. |
| K03 20 m walk tagged `covered=booth` | 0 sun metres for mapped full cover. | 20.000000 / 0.256410 / 20.000000. | Fault | Fixed. 20.000000 / 0.256410 / 0.000000. |
| K04 20 m walk tagged `covered=partial` | Warn that partial cover has unspecified geometry. | 20.000000 / 0.256410 / 20.000000. | Coverage limit, missing warning | Warning added. Unspecified partial coverage remains unquantified. |
| K05 20 m walk tagged `covered=yes` | 0 sun metres for mapped full cover. | 20.000000 / 0.256410 / 0.000000. | Fine | Fine on rerun. |
| K06 20 m walk tagged `tunnel=building_passage` | 0 sun metres for mapped full cover. | 20.000000 / 0.256410 / 0.000000. | Fine | Fine on rerun. |
| K07 20 m walk tagged `tunnel=yes` | 0 sun metres for mapped full cover. | 20.000000 / 0.256410 / 0.000000. | Fine | Fine on rerun. |
| K08 20 m walk tagged `tunnel=no` | 20 sun metres on the open way. | 20.000000 / 0.256410 / 20.000000. | Fine | Fine on rerun. |
| S01 20 m way crossing a 2 m solid footprint strip at x=4–6 | 18 m continuous sun. Midpoints can miss the strip, so disclose the limit. | 20.000000 / 0.256410 / 20.000000 with no sampling caveat. | Documented limit, missing warning | Warning added. Midpoint estimate stays 20 m. |
| S02 20 m way with a building shadow over x=0–9 | Two shaded pieces and 10 m modeled sun. Continuous sun is 11 m. | 20.000000 / 0.256410 / 10.000000. | Fine within documented sampling | Fine on rerun. |
| S03 6 m way wholly inside a known-height footprint, altitude 90° | All pieces shaded by the solid prism. Map needs to establish access. | 6.000000 / 0.076923 / 0.000000 with no access caveat. | Documented limit, missing warning | The result now flags modeled access and cover. |
| S04 Same interior way, unknown height, altitude 90° | No modeled shadow from this footprint. Flag the omitted cover. | 6.000000 / 0.076923 / 6.000000 with no coverage caveat. | Documented limit, missing warning | The result now explains that missing heights can omit shadows. |
| S05 20 m inside a courtyard, east sun at 45° | 10 m continuous sun. The midpoint on the shadow boundary counts as shaded. | 20.000000 / 0.256410 / 8.000000. | Fine within documented sampling | Fine on rerun. |
| S06 Same courtyard, altitude 90° | The hole remains sunlit with sun directly overhead. | 20.000000 / 0.256410 / 20.000000. | Fine | Fine on rerun. |
| S07 Sun at 1e-12°, east caster beyond query, sample on and off its scanline | Low sun, shaded on scanline only. | `["low-sun", true, false]`. | Fine | Fine on rerun. |
| S08 Same caster and samples, altitude 0° | Night and no active shadow geometry. | `["night", false, false]`. | Fine | Fine on rerun. |
| S09 Same caster and samples, altitude −1° | Night and no active shadow geometry. | `["night", false, false]`. | Fine | Fine on rerun. |
| S10 Same caster and samples, altitude 90° | Day and no displaced shadow. | `["day", false, false]`. | Fine | Fine on rerun. |
| S11 `npm test -- test/audit.test.ts -t "exactly overhead"`, altitude 90° and extreme finite height 10¹⁸ m | Shade at (5,5) inside the footprint only. The overlay has one polygon. | The index shaded (−30,5) outside the footprint and the overlay emitted three polygons. | Fault | Fixed. Outside point sunlit and only the footprint polygon emitted. |
| H01 `height=12.5 m` | 12.5 m explicit. | 12.5 m (`height`). | Fine | Fine on rerun. |
| H02 `height=10 ft` | 3.048 m explicit. | 3.048 m (`height`). | Fine | Fine on rerun. |
| H03 `height=7'4"` | 2.2352 m explicit. | 2.2352 m (`height`). | Fine | Fine on rerun. |
| H04 `height=24 in` and four tagged levels | 0.6096 m explicit. | 12.8 m (`levels`). | Fault | Fixed. 0.6096 m (`height`). |
| H05 `height=250 cm` and four tagged levels | 2.5 m explicit. | 12.8 m (`levels`). | Fault | Fixed. 2.5 m (`height`). |
| H06 `height=500 mm` and four tagged levels | 0.5 m explicit. | 12.8 m (`levels`). | Fault | Fixed. 0.5 m (`height`). |
| H07 `height=.5 m` and four tagged levels | 0.5 m explicit. | 12.8 m (`levels`). | Fault | Fixed. 0.5 m (`height`). |
| H08 `height=5′ 6″` and four tagged levels | 1.6764 m explicit. | 12.8 m (`levels`). | Fault | Fixed. 1.6764 m (`height`). |
| H09 `height=0` | Unknown height. | null (`unknown`). | Fine | Fine on rerun. |
| H10 `height=-4 m` | Unknown height. | null (`unknown`). | Fine | Fine on rerun. |
| H11 `height=12;20` | Unknown height. | null (`unknown`). | Fine | Fine on rerun. |
| H12 `height=none` and four tagged levels | 12.8 m from four levels. | 12.8 m (`levels`). | Fine | Fine on rerun. |
| T1 New York 2026-03-07 06:00 | UTC−05:00. | `2026-03-07T11:00:00.000Z`. | Fine | Fine in both process time zones. |
| T2 New York 2026-03-08 06:00 | UTC−04:00. | `2026-03-08T10:00:00.000Z`. | Fine | Fine in both process time zones. |
| T3 New York 2026-10-31 06:00 | UTC−04:00. | `2026-10-31T10:00:00.000Z`. | Fine | Fine in both process time zones. |
| T4 New York 2026-11-01 06:00 | UTC−05:00. | `2026-11-01T11:00:00.000Z`. | Fine | Fine in both process time zones. |
| T5 New York 2026-01-21 20:00 | UTC−05:00 with UTC day rollover. | `2026-01-22T01:00:00.000Z`. | Fine | Fine in both process time zones. |
| T6 New York 2026-07-21 20:00 | UTC−04:00 with UTC day rollover. | `2026-07-22T00:00:00.000Z`. | Fine | Fine in both process time zones. |
| T7 New York 1883-11-18 12:00 | Clearly refuse an ambiguous historical wall time. | `local-time`. | Fine | Fine in both process time zones. |
| T8 New York 2026-03-08 02:30 | Refuse a time outside the 06:00–20:00 slider. | `time`. | Fine | Fine in both process time zones. |
| T9 New York 2026-11-01 01:30 | Refuse a time outside the 06:00–20:00 slider. | `time`. | Fine | Fine in both process time zones. |
| T10 New York 2027-02-29 12:00 | Refuse an invalid date. | `date`. | Fine | Fine in both process time zones. |
| B01 Three exhaustive paths, 10% over a 100 m baseline | Within the cap, 110 m / 90 m sun beats the 100 m / 100 m sun baseline. | Enumeration found (100 m, 100 m sun), (110 m, 90 m sun) and (123.902 m, 10 m sun). The only listed alternative was 123.902 m. | Documented search limit, missing warning | Warning added. Exact capped search remains a design decision. |
| B02 Exhaustive 40 m direct and 43.081 m covered paths, weight 0.0001 | Disclose the known improvement even with no sampled alternative. | Enumeration found 40 m sun and 0 m sun. The list was empty and shortestAlreadyBestExposure was false. “The sampled weights found no route with better exposure.” | Documented search limit, incomplete message | Fixed message. “A route with less modeled direct sun exists. The sampled weights missed it.” |
| B03 Brute-force enumeration on 64 seeded seven-node directed/mixed graphs | Shortest lengths and tie preferences match the oracle. Each returned alternative improves exposure, has optimal weighted cost and is globally undominated on these graphs. | 384 comparisons against 2,790 simple paths. Six clear disconnected results, 136 alternatives, 17 shortest tie discrepancies. No dominated or non-improving alternatives among the discrepancies. | Tie fault | Fixed. 384 comparisons, six disconnected results, 119 alternatives, zero discrepancies. |
| B04 `npm test -- test/audit.test.ts -t "exactly capped"` with lengths 109.99, 110.0000000002 and 110.00001 m | From a 100 m baseline at +10%, select the second route with 80 m sun. The third is beyond the cap. | Selected 109.99 m and 90 m sun. | Fault | Fixed. Selected 110.0000000002 m and 80 m sun. |
| D01 Convert a source with explicit 250 cm height and four levels | Use 2.5 m explicit. | Converted building height 12.8 m from levels. | Fault | Fixed. Converted height 2.5 m with explicit provenance. |
| D02 Same conversion, second footprint only has building:part=yes and height=100 | Omit the part from the flat-footprint model and disclose that omission in route output. | One building kept, the building part omitted. Daytime route output had no part caveat. | Documented limit, missing warning | Warning added. The converter still produced one building. |

## Production browser and published figures

Run `npm run build` followed by `npm run test:browser` for the browser rows. The per-case selectors are the Playwright test names in `e2e/browser.pw.ts`. Run `npm run --silent evaluate` for the July rows.

| Input and command | Expected | Actual before changes | Finding | Final result |
| --- | --- | --- | --- | --- |
| P01 Browser summer example at 12:00 New York time | Known example at 16:00 UTC with measured totals. | 559.5 / 7.2 / 159.4 at `2026-07-21T16:00:00.000Z`. | Fine | Same values read from the production page. |
| P02 Browser winter example at 18:00 New York time | 23:00 UTC, night, and zero direct sun. | Night message, 0.0 m sun, empty shadow overlay. | Fine | Production smoke test passed. |
| P03 All 57 browser time steps with shadows visible | Commit each New York step as its UTC equivalent. | 57 steps committed with shadows. Browser timing CSV produced. | Fine | 57 steps committed again. |
| P04 Browser at 06:00 New York time on July 21 | 10:00 UTC and a visible low-sun warning. | 10:00 UTC rendered. No text matching “Low sun.” | Documented limit, missing warning | Fixed. Warning visible with route totals. |
| P05 Set winter example end equal to its start | The same-point message explains the 0.0 m shortest route. | “It is night in New York. All routes have zero metres in direct sun.” | Fault | Fixed. Same-point message and 0.0 m confirmed. |
| P06 Browser date 9999-07-21 | Clear date range refusal and no route table. | “This comparison found no sampled route with less direct sun. Try another time or pair of corners.” | Fault | Fixed. Message gives the supported date range and the route row is hidden. |
| P07 Browser 2026-03-07 at 06:00 New York time | 11:00 UTC before the DST transition. | `2026-03-07T11:00:00.000Z`, 559.5 / 7.2 / 0.0. | Fine | Same observed output. |
| P08 Browser 2026-03-08 at 06:00 New York time | 10:00 UTC after the DST transition. | `2026-03-08T10:00:00.000Z`, 559.5 / 7.2 / 0.0. | Fine | Same observed output. |
| P09 Browser 2026-10-31 at 06:00 New York time | 10:00 UTC before the return to standard time. | `2026-10-31T10:00:00.000Z`, 559.5 / 7.2 / 0.0. | Fine | Same observed output. |
| P10 Browser 2026-11-01 at 06:00 New York time | 11:00 UTC after the return to standard time. | `2026-11-01T11:00:00.000Z`, 559.5 / 7.2 / 0.0. | Fine | Same observed output. |
| E01 July 21 evaluation at 09:00 | 200 pairs reproduce the published quartiles. | Sun 0.0 / 35.7 / 87.0. Detour 0.0 / 3.8 / 25.8. 64 no gain, 0 unroutable. | Fine | Same measured figures. |
| E02 July 21 evaluation at 12:00 | 200 pairs reproduce the published quartiles. | Sun 18.7 / 159.3 / 341.0. Detour 1.8 / 14.9 / 34.0. 40 no gain, 0 unroutable. | Fine | Same measured figures. |
| E03 July 21 evaluation at 15:00 | 200 pairs reproduce the published quartiles. | Sun 23.6 / 119.9 / 259.7. Detour 1.9 / 16.8 / 38.8. 35 no gain, 0 unroutable. | Fine | Same measured figures. |
| E04 July 21 evaluation at 17:00 | 200 pairs reproduce the published quartiles. | Sun 6.1 / 52.3 / 120.1. Detour 0.2 / 6.6 / 32.6. 46 no gain, 0 unroutable. | Fine | Same measured figures. |

## Reproduction commands

The following command runs the core rows G01–G08, K01–K08, S01–S10, H01–H12, T1–T10 and B01–B03. Case B04 and the individual failure assertions are in the unit suite. Run this block from the repository root.

```sh
TZ=Asia/Tokyo node --disable-warning=ExperimentalWarning --experimental-strip-types --input-type=module <<'JS'
import { buildNetwork, buildShadowIndex, compareRoutes, exposureForSun } from './src/core/index.ts';
import { osmHeight } from './src/core/area.ts';
import { newYorkInstant } from './src/app/time.ts';
import { area, boxRing, building, coordinate, daylight, position, way } from './test/fixtures.ts';

const f = (x) => Number(x.toFixed(9));
const out = (id, value) => console.log(id + '\t' + JSON.stringify(value));
const path = (x = [0, 0], y = [20, 0], tags = {}, buildings = []) =>
  buildNetwork(area({a: x, b: y}, [way('p', ['a','b'], tags)], buildings));
const read = (result) => result.status === 'no-route' ? result : {
  shortest: [f(result.shortest.lengthM), f(result.shortest.minutes), f(result.shortest.sunM)],
  alternatives: result.alternatives.map((r) => [f(r.lengthM), f(r.minutes), f(r.sunM)]),
  legs: result.shortest.legs.map((l) => l.wayId), offsets: [f(result.start.offsetM), f(result.end.offsetM)],
  message: result.message, warnings: result.warnings, shortestAlreadyBest: result.shortestAlreadyBestExposure,
};
const run = (graph, x, y, solar = daylight, options = {}) =>
  read(compareRoutes(exposureForSun(graph, solar), coordinate(x), coordinate(y), options));
const rect = (id, x0, y0, x1, y1, h) => building(id, boxRing(x0, y0, x1, y1), h);
const direct = (tags, buildings) => run(path([0,0], [20,0], tags, buildings), [0,0], [20,0]);

out('G01', run(buildNetwork(area({a:[0,0],b:[10,0],c:[10,0],d:[20,0],e:[10,10]},
  [way('direct',['a','b','c','d']),way('bypass',['a','e','d'])])), [0,0],[20,0]));
const ties = buildNetwork(area({a:[0,2.3],b:[20,-5.7],c:[20,10.3],d:[40,2.3]},
  [way('sun',['a','b','d']),way('shade',['a','c','d'],{covered:'yes'})]));
out('G02',run(ties,[0,2.3],[40,2.3]));
out('G03',run(ties,[0,2.3],[40,2.3],daylight,{mode:'winter'}));
const snapGraph = path([0,0], [40,0]);
const cap = snapGraph.projection.project(coordinate([0,50])).y;
out('G04', {cap, exact:run(snapGraph,[0,50],[40,0],daylight,{maxSnapM:cap})});
out('G05',run(snapGraph,[0,50],[40,0],daylight,{maxSnapM:cap-0.001}));
out('G06',run(snapGraph,[5,2],[17,-1]));
out('G07',run(snapGraph,[0,55],[40,0]));
const forward = path([0,0],[40,0],{'oneway:foot':'yes'});
out('G08',run(forward,[17,-1],[5,2]));
for (const [idx, tags] of [
  {covered:'arcade'}, {covered:'colonnade'}, {covered:'booth'}, {covered:'partial'},
  {covered:'yes'}, {tunnel:'building_passage'}, {tunnel:'yes'}, {tunnel:'no'},
].entries()) out('K0' + (idx+1),direct(tags,[]));
out('S01', direct({},[rect('thin',4,-1,6,1,5)]));
out('S02', direct({},[rect('wide',-2,-1,9,1,5)]));
out('S03',run(path([2,0],[8,0],{},[rect('solid',0,-2,10,2,5)]),[2,0],[8,0],{azimuth:123,altitude:90}));
out('S04',run(path([2,0],[8,0],{},[rect('unknown',0,-2,10,2,null)]),[2,0],[8,0],{azimuth:123,altitude:90}));
const courtyard = { ...rect('courtyard',0,0,40,40,10), polygons:[{
  outer: boxRing(0,0,40,40).map(({x,y}) => position([x,y])),
  holes:[boxRing(5,5,35,35).map(({x,y}) => position([x,y]))],
}] };
out('S05',run(path([15,20],[35,20],{},[courtyard]),[15,20],[35,20],{azimuth:90,altitude:45}));
out('S06',run(path([15,20],[35,20],{},[courtyard]),[15,20],[35,20],{azimuth:90,altitude:90}));
const long = [{heightM:10,rings:[boxRing(120,-10,135,10)]}];
for (const [id, altitude] of [['S07', 1e-12],['S08',0],['S09',-1],['S10',90]]) {
  const i = buildShadowIndex(long,{minX:-100,minY:-100,maxX:100,maxY:100},{azimuth:90,altitude});
  out(id,[i.daylight,i.isShaded({x:-99,y:0}),i.isShaded({x:-99,y:20})]);
}
for (const [index, height] of ['12.5 m','10 ft',`7'4"`,'24 in','250 cm','500 mm','.5 m','5′ 6″','0','-4 m','12;20','none'].entries()) {
  out('H'+String(index+1).padStart(2,'0'),osmHeight(index>=3&&index<=7 || index===11 ? {height,'building:levels':'4'} : {height}));
}
for (const [i,date,minute] of [
  [1,'2026-03-07',360],[2,'2026-03-08',360],
  [3,'2026-10-31',360],[4,'2026-11-01',360],
  [5,'2026-01-21',1200],[6,'2026-07-21',1200],
  [7,'1883-11-18',720],[8,'2026-03-08',150],
  [9,'2026-11-01',90],[10,'2027-02-29',720],
]) out('T'+i,newYorkInstant(date,minute));

function routes(snapshot,start,end) {
  const list = [];
  function walk(node, seen, length, sun) {
    if (node === end) { list.push([length,sun]); return; }
    for (const {edge,to} of snapshot.network.outgoing[node]) {
      if (!seen.has(to)) walk(to,new Set([...seen,to]),length + edge.lengthM,sun + snapshot.edges[edge.id].sunM);
    }
  }
  walk(start,new Set([start]),0,0);
  return list;
}
const middle = buildNetwork(area({
  a:[0,0],z:[100,0],b:[90,0],c:[95,Math.sqrt(75)],
  d:[0,10],e:[50,5-Math.sqrt(57**2-50**2-5**2)],
},[way('direct',['a','z']),way('midSun',['a','b']),way('midShade',['b','c','z'],{covered:'yes'}),
  way('longSun',['a','d']),way('longShade',['d','e','z'],{covered:'yes'})]));
out('B01',{paths:routes(exposureForSun(middle,daylight),0,1).map((row)=>row.map(f)), actual:run(middle,[0,0],[100,0])});
const noWeights = buildNetwork(area({a:[0,0],b:[40,0],c:[20,8]},
  [way('direct',['a','b']),way('undercover',['a','c','b'],{covered:'yes'})]));
out('B02',{paths:routes(exposureForSun(noWeights,daylight),0,1).map((row)=>row.map(f)),
  actual:run(noWeights,[0,0],[40,0],daylight,{weights:[0.0001]})});

let seed = 427301;
function random() {
  seed = (Math.imul(seed,1664525)+1013904223)>>>0;
  return seed/2**32;
}
const totals = {graphs:64, comparisons:0, paths:0, noRoute:0, alternatives:0, wrong:0, examples:[]};
for (let sample=0;sample<totals.graphs;sample++) {
  const pos = Array.from({length:7},(_,i)=>[Math.cos(i)*50,Math.sin(i)*50]);
  const ways = [];
  for(let i=0;i<7;i++) for(let j=i+1;j<7;j++) if(j===i+1||random()<0.45) {
    const one = random();
    ways.push(way(i+'-'+j,[String(i),String(j)],{
      covered:random()<0.4?'yes':'no','oneway:foot':one<0.15?'yes':one<0.3?'-1':'no',
    }));
  }
  const graph = buildNetwork(area(Object.fromEntries(pos.map((p,i)=>[String(i),p])),ways));
  const snapshot = exposureForSun(graph,daylight);
  for(const [start,end] of [[0,6],[1,5],[6,0]]) {
    const startNode = graph.nodes.findIndex((p)=>p.x===graph.projection.project(coordinate(pos[start])).x
      && p.y===graph.projection.project(coordinate(pos[start])).y);
    const endNode = graph.nodes.findIndex((p)=>p.x===graph.projection.project(coordinate(pos[end])).x
      && p.y===graph.projection.project(coordinate(pos[end])).y);
    const all = routes(snapshot,startNode,endNode);
    totals.paths+=all.length;
    for(const mode of ['shade','winter']) {
      totals.comparisons++;
      const res = compareRoutes(snapshot,coordinate(pos[start]),coordinate(pos[end]),{mode});
      if (res.status==='no-route') totals.noRoute++;
      const pref = mode==='shade'?1:-1;
      function wrong(label) {
        totals.wrong++;
        if(totals.examples.length<3) totals.examples.push([sample,start,end,mode,label]);
      }
      if (res.status==='no-route') { if(all.length) wrong('no route'); continue; }
      if (!all.length) { wrong('unexpected route'); continue; }
      const shortest = Math.min(...all.map(([length])=>length));
      const bestTie = Math.min(...all.filter(([length])=>length<=shortest+1e-8).map(([,sun])=>pref*sun));
      if (Math.abs(res.shortest.lengthM-shortest)>1e-8 || Math.abs(pref*res.shortest.sunM-bestTie)>1e-8) wrong('shortest');
      if (mode==='shade' && res.shortestAlreadyBestExposure!==all.every(([,sun])=>sun>=res.shortest.sunM-1e-8)) wrong('minimum sun');
      for (const item of res.alternatives) {
        totals.alternatives++;
        if(pref*item.sunM>=pref*res.shortest.sunM-1e-8) wrong('no exposure gain');
        if (all.some(([len,sun])=>len<=item.lengthM+1e-8 && pref*sun<=pref*item.sunM+1e-8
          && (len<item.lengthM-1e-8 || pref*sun<pref*item.sunM-1e-8))) wrong('dominated');
        if (all.some(([len,sun])=>len+pref*item.k*sun<item.lengthM+pref*item.k*item.sunM-1e-8)) wrong('weighted cost');
      }
    }
  }
}
out('B03',totals);
JS
```

For P01 and P07–P10, run `npm run build` and start `npm run preview -- --base /verification/walking-shade/` in another shell. Then run the browser probe from the repository root.

```sh
node --disable-warning=ExperimentalWarning --experimental-strip-types --input-type=module <<'JS'
import { chromium } from 'playwright';
import config from './playwright.config.ts';

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ timezoneId: 'Asia/Tokyo' });
  await page.goto(config.use.baseURL);
  await page.locator('#utc').waitFor({ state: 'visible' });
  const shortest = page.getByRole('row', { name: /^Shortest route/ });
  console.log('P01', await shortest.getByRole('cell').allTextContents(), await page.locator('#utc').textContent());
  await page.getByRole('slider', { name: 'Time in New York' }).fill('360');
  for (const [date, time] of [
    ['2026-03-07', '11:00'], ['2026-03-08', '10:00'],
    ['2026-10-31', '10:00'], ['2026-11-01', '11:00'],
  ]) {
    await page.getByLabel('Date in New York').fill(date);
    await page.waitForFunction((utc) =>
      document.querySelector('#utc').textContent.includes(utc)
      && !document.querySelector('#timing').hidden, date + 'T' + time + ':00.000Z');
    console.log(date, await page.locator('#utc').textContent(), await shortest.getByRole('cell').allTextContents());
  }
} finally {
  await browser.close();
}
JS
```

For C26, create `decimal-area.json` with the following fixture and use `--area` to point the command to it.

```json
{"version":1,"source":"synthetic","label":"Decimal degrees fixture","attribution":"Synthetic","bbox":{"south":39.99,"north":40.01,"west":-74.01,"east":-73.99},"fetchedAt":null,"osmBaseAt":null,"buildings":[],"nodes":[{"id":"a","point":[-74.0001,40]},{"id":"b","point":[-74,40]}],"ways":[{"id":"path","nodes":["a","b"],"tags":{"highway":"footway"}}]}
```

For D01 and D02, save the fixture as `raw.json`. The converter requires a fresh output filename.

```sh
node --disable-warning=ExperimentalWarning --experimental-strip-types scripts/trim-overpass.ts raw.json 2026-01-01T00:00:00Z trimmed.json
node -e 'console.log(require("./trimmed.json").buildings.map(({id,heightM,heightSource})=>({id,heightM,heightSource})))'
```

```json
{"osm3s":{"timestamp_osm_base":"2026-01-01T00:00:00Z"},"elements":[
{"id":1,"type":"way","tags":{"building":"yes","height":"250 cm","building:levels":"4"},"geometry":[{"lat":40.7534,"lon":-73.9854},{"lat":40.7534,"lon":-73.9853},{"lat":40.7535,"lon":-73.9853},{"lat":40.7534,"lon":-73.9854}]},
{"id":2,"type":"way","tags":{"building:part":"yes","height":"100"},"geometry":[{"lat":40.7534,"lon":-73.9853},{"lat":40.7534,"lon":-73.9851},{"lat":40.7535,"lon":-73.9851},{"lat":40.7534,"lon":-73.9853}]},
{"id":3,"type":"way","tags":{"highway":"footway"},"nodes":[1,2],"geometry":[{"lat":40.7536,"lon":-73.9855},{"lat":40.7536,"lon":-73.985}]}
]}
```

The oracle enumerates simple paths independently of the priority queue. The B01 middle route cannot win a linear shade-weight comparison. It needs a weight near or above 1 to beat the direct path, and a weight below 0.174 to beat the long path. A full Pareto or resource-constrained search requires a product decision about search cost and the meaning of the cap. The user-facing result now explicitly warns about omitted capped routes.

Tag and date-range references. [OpenStreetMap cover tags](https://wiki.openstreetmap.org/wiki/Key:covered) · [OpenStreetMap heights and units](https://wiki.openstreetmap.org/wiki/Key:height) · [NOAA solar calculation details](https://www.gml.noaa.gov/grad/solcalc/calcdetails.html)

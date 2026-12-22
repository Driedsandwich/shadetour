# Result

The offline TypeScript engine and JSON CLI are complete. The bundled Midtown Manhattan extract covers 40.7480° to 40.7588° N and 73.9925° to 73.9783° W, about 1.2 × 1.2 km. It was fetched at 2026-12-22 03:07:56 UTC from an OpenStreetMap snapshot dated 2026-12-22 03:06:44 UTC. The first public Overpass request returned a server-side error document. The second supplied the full extract. The data was trimmed once and is available under the [Open Database License 1.0](data/ODbL-1.0.txt). © OpenStreetMap contributors, ODbL.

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
| 8.1 ms | 17.7 ms | 30.0 ms | 80 / 80 |

A separate laptop benchmark remains unverified. The timings above are from the available test machine.

## Verification

Commands run with Node 22.24.0 and npm 11.20.0.

```sh
node --version
npm --version
npm ci
npm run typecheck
npm test
npm run --silent shade -- stats --json
npm run --silent evaluate
node --input-type=module -e 'import { build } from "vite"; await build({ configFile: false, build: { write: false, lib: { entry: "src/core/index.ts", formats: ["es"] } } })'
```

- `npm ci` succeeded. npm emitted an informational warning about the esbuild development dependency's install script.
- Strict typecheck passed with zero diagnostics.
- Vitest passed **21 tests in 3 files**, with **0 failures and 0 skips**. Tests cover negative controls, CLI exit codes, separate sidewalk exposure, an independent ray test on the bundled extract at three instants, and exhaustive route checks on a small graph.
- The geometric solar altitude and azimuth matched the worked example in the **NREL Solar Position Algorithm report TP-560-34302, Table A5.1** within 0.01° each. The reference geometric altitude was derived from the published topocentric declination and local hour angle.
- The CLI statistics command returned the coverage above. Regenerating the trimmed extract from the saved response produced identical bytes.
- Vite 7.3.8 bundled the public core entry in memory as an ES module.

No core feature remains unfinished. [LIMITS.md](LIMITS.md) describes the model and coverage limits.

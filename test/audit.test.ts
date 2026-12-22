import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';
import { osmHeight } from '../src/core/area.ts';
import { buildNetwork, buildShadowIndex, compareRoutes, exposureForSun } from '../src/core/index.ts';
import type { ExposureSnapshot, WalkingRoute } from '../src/core/index.ts';
import { orientPolygon, shadowPolygons } from '../src/app/shadow-polygons.ts';
import { selectWithinDetour } from '../scripts/evaluation-selection.ts';
import { area, boxRing, building, coordinate, daylight, noRoute, way } from './fixtures.ts';

function comparison(...args: Parameters<typeof compareRoutes>) {
  const result = compareRoutes(...args);
  if (result.status !== 'ok') throw new Error(result.reason);
  return result;
}

function simplePaths(snapshot: ExposureSnapshot, start: number, end: number) {
  const paths: { lengthM: number; sunM: number }[] = [];
  function walk(node: number, seen: ReadonlySet<number>, lengthM: number, sunM: number) {
    if (node === end) {
      paths.push({ lengthM, sunM });
      return;
    }
    for (const { to, edge } of snapshot.network.outgoing[node]) {
      if (!seen.has(to)) walk(to, new Set([...seen, to]), lengthM + edge.lengthM, sunM + snapshot.edges[edge.id].sunM);
    }
  }
  walk(start, new Set([start]), 0, 0);
  return paths;
}

it('keeps the shorter path through consecutive coincident way nodes', () => {
  const graph = buildNetwork(area({ a: [0, 0], b: [10, 0], c: [10, 0], d: [20, 0], e: [10, 10] },
    [way('direct', ['a', 'b', 'c', 'd']), way('bypass', ['a', 'e', 'd'])]));
  const result = comparison(exposureForSun(graph, daylight), coordinate([0, 0]), coordinate([20, 0]));
  expect(result.shortest.lengthM).toBeCloseTo(20, 7);
  expect(result.shortest.minutes).toBeCloseTo(20 / 78, 8);
  expect(result.shortest.sunM).toBeCloseTo(20, 7);
  expect(result.shortest.legs.map(({ wayId }) => wayId)).toEqual(['direct', 'direct']);
});

it('uses the preferred exposure when two geometrically equal shortest routes differ by projection roundoff', () => {
  const graph = buildNetwork(area({ a: [0, 2.3], b: [20, -5.7], c: [20, 10.3], d: [40, 2.3] },
    [way('sun', ['a', 'b', 'd']), way('shade', ['a', 'c', 'd'], { covered: 'yes' })]));
  const snapshot = exposureForSun(graph, daylight);
  const paths = simplePaths(snapshot, 0, 2);
  expect(paths).toHaveLength(2);
  expect(paths.every((path) => Math.abs(path.lengthM - 2 * Math.hypot(20, 8)) < 1e-8)).toBe(true);
  const result = comparison(snapshot, coordinate([0, 2.3]), coordinate([40, 2.3]));
  expect(result.shortest.sunM).toBe(0);
  expect(result.alternatives).toHaveLength(0);
  expect(result.shortest.legs.map(({ wayId }) => wayId)).toEqual(['shade', 'shade']);
  const winter = comparison(snapshot, coordinate([0, 2.3]), coordinate([40, 2.3]), { mode: 'winter' });
  expect(winter.shortest.sunM).toBeCloseTo(winter.shortest.lengthM, 8);
  expect(winter.alternatives).toHaveLength(0);
});

it('includes a point lying exactly on the maximum snap distance', () => {
  const graph = buildNetwork(area({ a: [0, 0], b: [40, 0] }, [way('path', ['a', 'b'])]));
  const start = coordinate([0, 50]);
  const maxSnapM = graph.projection.project(start).y;
  const snapshot = exposureForSun(graph, daylight);
  const end = coordinate([40, 0]);
  expect(comparison(snapshot, start, end, { maxSnapM }).start.offsetM).toBe(maxSnapM);
  expect(compareRoutes(snapshot, start, end, { maxSnapM: maxSnapM - 0.001 }))
    .toEqual(noRoute(snapshot, 'start-unmatched'));
});

it.each(['arcade', 'colonnade', 'booth'])('counts covered=%s as cover in the ground-level model', (covered) => {
  const graph = buildNetwork(area({ a: [0, 0], b: [20, 0] }, [way('path', ['a', 'b'], { covered })]));
  const result = comparison(exposureForSun(graph, daylight), coordinate([0, 0]), coordinate([20, 0]));
  expect(result.shortest.sunM).toBe(0);
});

it.each([
  ['24 in', 0.6096], ['250 cm', 2.5], ['500 mm', 0.5], ['.5 m', 0.5], ['5′ 6″', 1.6764],
] as const)('uses an unambiguous explicit height of %s before levels', (height, expected) => {
  const result = osmHeight({ height, 'building:levels': '4' });
  expect(result.heightSource).toBe('height');
  expect(result.heightM).toBeCloseTo(expected, 9);
});

it('reports sampling limits when brute force finds a better route inside the cap', () => {
  const graph = buildNetwork(area({
    a: [0, 0], z: [100, 0],
    b: [90, 0], c: [95, Math.sqrt(75)],
    d: [0, 10], e: [50, 5 - Math.sqrt(57 ** 2 - 50 ** 2 - 5 ** 2)],
  }, [way('direct', ['a', 'z']), way('midSun', ['a', 'b']), way('midShade', ['b', 'c', 'z'], { covered: 'yes' }),
    way('longSun', ['a', 'd']), way('longShade', ['d', 'e', 'z'], { covered: 'yes' })]));
  const snapshot = exposureForSun(graph, daylight);
  const paths = simplePaths(snapshot, 0, 1).sort((a, b) => a.lengthM - b.lengthM);
  expect(paths).toHaveLength(3);
  const [direct, mid, long] = paths;
  expect(direct.lengthM).toBeCloseTo(100, 7);
  expect(mid.lengthM).toBeCloseTo(110, 7);
  expect(mid.sunM).toBeCloseTo(90, 7);
  expect(long.lengthM).toBeGreaterThan(120);
  expect(long.sunM).toBeCloseTo(10, 7);
  const result = comparison(snapshot, coordinate([0, 0]), coordinate([100, 0]));
  expect(result.alternatives.map((route) => Math.round(route.sunM))).toEqual([10]);
  expect(result).toMatchObject({ warnings: expect.arrayContaining([expect.stringMatching(/detour limit/i)]) });
});

it('tells the user that a shadier modeled route exists when the weights miss all improvements', () => {
  const network = buildNetwork(area({ a: [0, 0], b: [40, 0], c: [20, 8] },
    [way('direct', ['a', 'b']), way('undercover', ['a', 'c', 'b'], { covered: 'yes' })]));
  const snapshot = exposureForSun(network, daylight);
  expect(simplePaths(snapshot, 0, 1).map(({ sunM }) => Math.round(sunM))).toEqual([40, 0]);
  const result = comparison(snapshot, coordinate([0, 0]), coordinate([40, 0]), { weights: [0.0001] });
  expect(result.alternatives).toEqual([]);
  expect(result.message).toMatch(/route with less modeled direct sun exists/i);
});

it('discloses midpoint sampling and ground-level cover when a route crosses a narrow footprint', () => {
  const graph = buildNetwork(area({ a: [0, 0], b: [20, 0] }, [way('path', ['a', 'b'])],
    [building('thin', boxRing(4, -1, 6, 1), 5)]));
  const result = comparison(exposureForSun(graph, daylight), coordinate([0, 0]), coordinate([20, 0]));
  expect(result.shortest.sunM).toBeCloseTo(20, 7);
  expect(result).toMatchObject({ warnings: expect.arrayContaining([expect.stringMatching(/shadow edges/i),
    expect.stringMatching(/inside or under buildings/i)]) });
});

it('discloses excluded snap distance and time with nonzero offsets', () => {
  const graph = buildNetwork(area({ a: [0, 0], b: [40, 0] }, [way('path', ['a', 'b'])]));
  const result = comparison(exposureForSun(graph, daylight), coordinate([5, 2]), coordinate([17, -1]));
  expect(result.shortest.lengthM).toBeCloseTo(12, 7);
  expect(result).toMatchObject({ warnings: expect.arrayContaining([expect.stringMatching(/2\.0 m.*1\.0 m.*excluded/i)]) });
});

function cli(...args: string[]) {
  return spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--experimental-strip-types',
    'src/cli.ts', ...args], { encoding: 'utf8' });
}

const endpoints = ['route', '--from', '40.7535,-73.9882', '--to', '40.7559,-73.9834', '--utc'];

it('rejects a hexadecimal latitude as invalid decimal input', () => {
  const result = cli('route', '--from', '0x28,-73.9882', '--to', '40.7559,-73.9834', '--utc', '2026-07-21T16:00Z', '--json');
  expect(result.status).toBe(2);
  expect(JSON.parse(result.stdout)).toMatchObject({ kind: 'usage' });
});

it('refuses a UTC date beyond the supported solar model years', () => {
  const result = cli(...endpoints, '9999-07-21T16:00Z', '--json');
  expect(result.status).toBe(2);
  expect(JSON.parse(result.stdout)).toMatchObject({ message: expect.stringMatching(/3000/) });
});

it('warns in human CLI output at low sun', () => {
  const result = cli(...endpoints, '2026-07-21T09:50Z');
  expect(result.status).toBe(0);
  expect(result.stdout).toMatch(/low sun/i);
});

it('includes an exactly capped detour with rounding noise and rejects a genuinely over-cap route', () => {
  const route = (lengthM: number, sunM: number): WalkingRoute => ({
    lengthM, sunM, k: 0, minutes: lengthM / 78, centrelineM: 0, insideFootprintM: 0, unverifiedFootprintM: 0, geometry: [], legs: [],
  });
  const shortest = route(100, 100);
  const inside = route(109.99, 90);
  const boundary = route(110.0000000002, 80);
  const outside = route(110.00001, 60);
  expect(selectWithinDetour(shortest, [inside, boundary, outside], 0.10)).toBe(boundary);
});

it('discloses that a partially covered way lacks enough data to quantify the cover', () => {
  const graph = buildNetwork(area({ a: [0, 0], b: [20, 0] }, [way('path', ['a', 'b'], { covered: 'partial' })]));
  const result = comparison(exposureForSun(graph, daylight), coordinate([0, 0]), coordinate([20, 0]));
  expect(result).toMatchObject({ warnings: expect.arrayContaining([expect.stringMatching(/partial cover/i)]) });
});

it('projects exactly overhead sun straight down regardless of finite building height', () => {
  const bounds = { minX: -100, minY: -100, maxX: 100, maxY: 100 };
  const caster = { heightM: 1e18, rings: orientPolygon([boxRing(0, 0, 10, 10)]) };
  const overhead = { azimuth: 90, altitude: 90 };
  const index = buildShadowIndex([caster], bounds, overhead);
  expect.soft(index.isShaded({ x: 5, y: 5 })).toBe(true);
  expect.soft(index.isShaded({ x: -30, y: 5 })).toBe(false);
  expect.soft(shadowPolygons([caster], bounds, overhead)).toEqual([caster.rings]);
});

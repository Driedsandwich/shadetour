import { expect, it } from 'vitest';
import { buildNetwork, buildShadowIndex, compareRoutes, exposureForSun } from '../src/core/index.ts';
import type { Point } from '../src/core/index.ts';
import { newYorkInstant } from '../src/app/time.ts';
import { appRoute } from '../src/app/route-pieces.ts';
import { orientPolygon, shadowPolygons } from '../src/app/shadow-polygons.ts';
import { area, boxRing, coordinate, daylight, way } from './fixtures.ts';

it.each([
  ['2026-01-21', 720, '2026-01-21T17:00:00.000Z'],
  ['2026-03-07', 360, '2026-03-07T11:00:00.000Z'],
  ['2026-03-08', 360, '2026-03-08T10:00:00.000Z'],
  ['2026-10-31', 1200, '2026-11-01T00:00:00.000Z'],
  ['2026-11-01', 1200, '2026-11-02T01:00:00.000Z'],
])('converts New York wall time on %s at minute %i', (date, minute, utc) => {
  const instant = newYorkInstant(date, minute);
  expect(instant instanceof Date && instant.toISOString()).toBe(utc);
});

it.each([
  ['2026-02-30', 720, 'date'],
  ['0000-01-01', 720, 'date'],
  ['2026-07-21', 721, 'time'],
  ['2026-07-21', 345, 'time'],
  ['2026-07-21', 1215, 'time'],
])('rejects unsupported date/time %s at minute %i', (date, minute, reason) => {
  expect(newYorkInstant(date, minute)).toBe(reason);
});

it('clips partial legs, walks pieces in reverse, and merges runs across a junction', () => {
  const network = buildNetwork(area({ a: [0, 0], b: [20, 0], c: [40, 0] }, [way('path', ['a', 'b', 'c'])]));
  const snapshot = exposureForSun(network, daylight);
  const edges = network.edges.map(({ lengthM }, index) => {
    const halfway = lengthM / 2;
    return { sunM: halfway, sunFraction: 0.5, pieces: [
      { startM: 0, endM: halfway, inSun: index === 0 },
      { startM: halfway, endM: lengthM, inSun: index !== 0 },
    ] };
  });
  const modified = { ...snapshot, edges };
  const result = compareRoutes(modified, coordinate([38, 0]), coordinate([3, 0]));
  if (result.status !== 'ok') throw new Error('Expected route');
  const route = appRoute(result.shortest, modified);
  expect(route.pieces.map(({ inSun }) => inSun)).toEqual([true, false, true]);
  expect(route.pieces[0].endM).toBeCloseTo(8);
  expect(route.pieces[1].endM).toBeCloseTo(28);
  expect(route.pieces[2].endM).toBeCloseTo(route.lengthM, 8);
  expect(route.pieces.filter(({ inSun }) => inSun).reduce((total, piece) => total + piece.endM - piece.startM, 0))
    .toBeCloseTo(route.sunM, 8);
});

function inside(ring: readonly Point[], point: Point): boolean {
  let crossings = 0;
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1];
    const b = ring[i];
    if ((a.y > point.y) !== (b.y > point.y) && point.x < a.x + (b.x - a.x) * (point.y - a.y) / (b.y - a.y)) {
      crossings++;
    }
  }
  return crossings % 2 !== 0;
}

it.each([daylight, { azimuth: 34, altitude: 0.2 }, { azimuth: 93, altitude: 65 }])(
  'covers the same map points as the core shadow index at solar angles %j', (solar) => {
    const casters = [{ heightM: 3, rings: orientPolygon([boxRing(0, 0, 12, 13), boxRing(3, 3, 9, 10)]) }];
    const bounds = { minX: -20, minY: -20, maxX: 20, maxY: 20 };
    const index = buildShadowIndex(casters, bounds, solar);
    const polygons = shadowPolygons(casters, bounds, solar);
    for (let y = -19.6; y < 20; y++) {
      for (let x = -19.4; x < 20; x++) {
        const point = { x, y };
        const shaded = polygons.some(([outer, ...holes]) => inside(outer, point) && !holes.some((hole) => inside(hole, point)));
        expect(shaded).toBe(index.isShaded(point));
      }
    }
  },
);

it('produces no building shadow polygons at night', () => {
  expect(shadowPolygons([{ heightM: 10, rings: [boxRing(0, 0, 2, 2)] }],
    { minX: -10, minY: -10, maxX: 10, maxY: 10 }, { azimuth: 0, altitude: -1 })).toEqual([]);
});

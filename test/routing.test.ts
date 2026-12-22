import { describe, expect, it } from 'vitest';
import { buildNetwork, compareRoutes, exposureForSun } from '../src/core/index.ts';
import type { ExposureSnapshot, RouteComparison, RouteMode } from '../src/core/index.ts';
import { area, coordinate, daylight, noRoute, way } from './fixtures.ts';

function network(directCovered: boolean) {
  const open = { covered: 'no' };
  const covered = { covered: 'yes' };
  return buildNetwork(area({ a: [0, 0], b: [40, 0], c: [20, 8], d: [20, -12], e: [20, 18] }, [
    way('direct', ['a', 'b'], directCovered ? covered : open),
    way('detour', ['a', 'c', 'b'], directCovered ? open : covered),
    way('partial-a', ['a', 'd'], covered),
    way('partial-b', ['d', 'b'], open),
    way('long', ['a', 'e', 'b'], directCovered ? open : covered),
  ]));
}

function ok(result: RouteComparison) {
  expect(result.status).toBe('ok');
  if (result.status !== 'ok') throw new Error(result.reason);
  return result;
}

// Independent exhaustive traversal is small because this fixture has only four
// simple paths. Positive weighted edge costs make cycles unnecessary.
function bruteCosts(snapshot: ExposureSnapshot, start: number, end: number, mode: RouteMode, k: number): number[] {
  const costs: number[] = [];
  function visit(node: number, seen: Set<number>, cost: number): void {
    if (node === end) {
      costs.push(cost);
      return;
    }
    for (const edge of snapshot.network.edges) {
      const neighbor = edge.from === node ? edge.to : edge.to === node ? edge.from : -1;
      if (neighbor < 0 || seen.has(neighbor)) continue;
      const fraction = snapshot.edges[edge.id].sunFraction;
      const factor = mode === 'winter' ? 1 - k * fraction : 1 + k * fraction;
      visit(neighbor, new Set([...seen, neighbor]), cost + edge.lengthM * factor);
    }
  }
  visit(start, new Set([start]), 0);
  return costs;
}

describe('routing', () => {
  it.each([
    { mode: 'shade' as const, k: 0.75, covered: false, expectedDetourSun: 0 },
    { mode: 'winter' as const, k: 0.75, covered: true, expectedDetourSun: 2 * Math.hypot(20, 8) },
  ])('matches an exhaustive shortest and weighted search in $mode', ({ mode, k, covered, expectedDetourSun }) => {
    const graph = network(covered);
    const snapshot = exposureForSun(graph, daylight);
    const result = ok(compareRoutes(snapshot, coordinate([0, 0]), coordinate([40, 0]), { mode, weights: [k, k] }));
    const { shortest, alternatives } = result;
    const baselineCosts = bruteCosts(snapshot, graph.edges[0].from, graph.edges[0].to, mode, 0);
    const costs = bruteCosts(snapshot, graph.edges[0].from, graph.edges[0].to, mode, k);
    expect(costs).toHaveLength(4);
    expect(shortest.lengthM).toBeCloseTo(Math.min(...baselineCosts), 7);
    expect(shortest.minutes).toBeCloseTo(shortest.lengthM / (1.3 * 60), 10);
    expect(alternatives).toHaveLength(1);
    const detour = alternatives[0];
    expect(detour.lengthM).toBeCloseTo(2 * Math.hypot(20, 8), 7);
    expect(detour.sunM).toBeCloseTo(expectedDetourSun, 7);
    expect(detour.lengthM + (mode === 'winter' ? -k : k) * detour.sunM).toBeCloseTo(Math.min(...costs), 7);
    expect(detour.legs.every(({ wayId }) => wayId === 'detour')).toBe(true);
  });

  it('removes duplicates and dominated detours across multiple sampled weights', () => {
    const graph = network(false);
    const result = ok(compareRoutes(exposureForSun(graph, daylight), coordinate([0, 0]), coordinate([40, 0]),
      { weights: [0, 0.01, 0.02, 0.4, 0.8, 2, 3, 4] }));
    expect(result.alternatives).toHaveLength(1);
    expect(result.alternatives[0].k).toBe(0.4);
    expect(result.shortestAlreadyBestExposure).toBe(false);
  });

  it('reports no alternatives when all edges are sunlit or at night', () => {
    const graph = buildNetwork(area({ a: [0, 0], b: [40, 0], c: [20, 8] },
      [way('direct', ['a', 'b']), way('detour', ['a', 'c', 'b'])]));
    const from = coordinate([0, 0]);
    const to = coordinate([40, 0]);
    const day = ok(compareRoutes(exposureForSun(graph, daylight), from, to));
    expect(day.alternatives).toEqual([]);
    expect(day.shortestAlreadyBestExposure).toBe(true);
    expect(day.message).toBe('The shortest route already has the least modeled direct sun among buildings with known heights, using mapped cover.');
    const night = ok(compareRoutes(exposureForSun(graph, { ...daylight, altitude: -2 }), from, to));
    expect(night.alternatives).toEqual([]);
    expect(night.shortest.sunM).toBe(0);
    expect(night.shortestAlreadyBestExposure).toBe(true);
  });

  it('distinguishes a globally better shade route when sampled weights miss it', () => {
    const current = exposureForSun(network(false), daylight);
    const result = ok(compareRoutes(current, coordinate([0, 0]), coordinate([40, 0]), { weights: [0.0001] }));
    expect(result.alternatives).toEqual([]);
    expect(result.shortestAlreadyBestExposure).toBe(false);
  });

  it('snaps inside a way, charges only traversed pieces, and respects one-way directions', () => {
    const graph = buildNetwork(area({ a: [0, 0], b: [40, 0] },
      [way('oneway', ['a', 'b'], { 'oneway:foot': 'yes' })]));
    const snapshot = exposureForSun(graph, daylight);
    const from = coordinate([5, 2]);
    const to = coordinate([17, -1]);
    const forward = ok(compareRoutes(snapshot, from, to));
    expect(forward.shortest.lengthM).toBeCloseTo(12, 7);
    expect(forward.shortest.sunM).toBeCloseTo(12, 7);
    expect(forward.start.offsetM).toBeCloseTo(2, 7);
    expect(compareRoutes(snapshot, to, from)).toEqual(noRoute(snapshot, 'disconnected'));
    expect(ok(compareRoutes(snapshot, from, from)).shortest.lengthM).toBe(0);
    expect(() => compareRoutes(snapshot, from, to, { mode: 'winter', weights: [1] })).toThrow(RangeError);
  });

  it('does not connect geometric crossings without shared nodes or walk through foot=no', () => {
    const graph = buildNetwork(area({ a: [-10, 0], b: [10, 0], c: [0, -10], d: [0, 10] }, [
      way('horizontal', ['a', 'b']), way('vertical', ['c', 'd']),
      way('forbidden', ['a', 'd'], { foot: 'no' }),
    ]));
    const snapshot = exposureForSun(graph, daylight);
    expect(graph.edges).toHaveLength(2);
    expect(compareRoutes(snapshot, coordinate([-10, 0]), coordinate([0, 10]), { maxSnapM: 5 }))
      .toEqual(noRoute(snapshot, 'disconnected'));
    expect(compareRoutes(snapshot, coordinate([-500, 0]), coordinate([0, 10])))
      .toEqual(noRoute(snapshot, 'start-unmatched'));
  });

  it('uses mapped sidewalks and crossing topology when a road tags its sidewalks as separate', () => {
    const graph = buildNetwork(area({ a: [-10, 0], b: [10, 0], c: [-10, 5], d: [10, 5], e: [-10, -5], f: [10, -5] }, [
      way('street', ['a', 'b'], { highway: 'residential', 'sidewalk:both': 'separate' }),
      way('north', ['c', 'd'], { footway: 'sidewalk' }), way('south', ['e', 'f'], { footway: 'sidewalk' }),
      way('crossing', ['c', 'e'], { footway: 'crossing' }),
    ]));
    const snapshot = exposureForSun(graph, daylight);
    expect(graph.edges.map((edge) => edge.side)).toEqual(['mapped', 'mapped', 'centre']);
    const result = ok(compareRoutes(snapshot, coordinate([10, 5]), coordinate([10, -5])));
    expect(result.shortest.legs.map((leg) => leg.wayId)).toEqual(['north', 'crossing', 'south']);
    expect(result.shortest.lengthM).toBeCloseTo(50, 7);
  });
});

import { readFile } from 'node:fs/promises';
import { cpus } from 'node:os';
import { performance } from 'node:perf_hooks';
import { buildNetwork, buildingHeightStats, compareRoutes, exposureAt, loadArea, MAX_EXTRA_FRACTION, selectWithinDetour } from '../src/core/index.ts';
import type { GeoPoint, Network } from '../src/core/index.ts';

const seed = 20260721;
const pairCount = 200;
const maxExtraFraction = MAX_EXTRA_FRACTION;
const localTimes = ['09:00', '12:00', '15:00', '17:00'];
const instants = localTimes.map((time) => new Date(`2026-07-21T${time}:00-04:00`));
const area = loadArea(JSON.parse(await readFile(new URL('../data/area.json', import.meta.url), 'utf8')));
const network = buildNetwork(area);

function largestComponent(graph: Network): number[] {
  const adjacency: number[][] = graph.nodes.map(() => []);
  for (const edge of graph.edges) {
    adjacency[edge.from].push(edge.to);
    adjacency[edge.to].push(edge.from);
  }
  const seen = new Set<number>();
  let largest: number[] = [];
  for (let i = 0; i < adjacency.length; i++) {
    if (seen.has(i)) continue;
    const component = [i];
    seen.add(i);
    for (let j = 0; j < component.length; j++) {
      for (const next of adjacency[component[j]]) {
        if (seen.has(next)) continue;
        seen.add(next);
        component.push(next);
      }
    }
    if (component.length > largest.length) largest = component;
  }
  return largest;
}

const component = largestComponent(network);
if (component.length < 2) throw new Error('Need at least two connected graph vertices.');
const points = component.map((node): GeoPoint => {
  const p = network.projection.unproject(network.nodes[node]);
  return {
    lat: Math.min(area.bbox.north, Math.max(area.bbox.south, p.lat)),
    lon: Math.min(area.bbox.east, Math.max(area.bbox.west, p.lon)),
  };
});
let state = seed;
function randomIndex(length: number): number {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return Math.floor(state / 2 ** 32 * length);
}

const pairs: [GeoPoint, GeoPoint][] = Array.from({ length: pairCount }, () => {
  const i = randomIndex(points.length);
  const j = randomIndex(points.length - 1);
  return [points[i], points[j >= i ? j + 1 : j]];
});

function quantile(ascending: readonly number[], p: number): number | null {
  if (ascending.length === 0) return null;
  const index = (ascending.length - 1) * p;
  const low = Math.floor(index);
  const high = Math.ceil(index);
  return ascending[low] + (ascending[high] - ascending[low]) * (index - low);
}

function quartiles(values: number[]): (number | null)[] {
  values.sort((a, b) => a - b);
  return [0.25, 0.5, 0.75].map((p) => quantile(values, p));
}

const results = instants.map((instant, i) => {
  const exposure = exposureAt(network, instant);
  const avoided: number[] = [];
  const detour: number[] = [];
  let noGain = 0;
  let noRoute = 0;
  for (const [from, to] of pairs) {
    const comparison = compareRoutes(exposure, from, to);
    if (comparison.status === 'no-comparison') throw new Error(comparison.message);
    if (comparison.status === 'no-route') {
      noRoute++;
      continue;
    }
    const { shortest, alternatives } = comparison;
    const selected = selectWithinDetour(shortest, alternatives, maxExtraFraction);
    const saving = shortest.sunM - selected.sunM;
    if (saving <= 1e-8) noGain++;
    avoided.push(saving);
    detour.push(Math.max(0, selected.lengthM - shortest.lengthM));
  }
  return { local: localTimes[i], utc: instant.toISOString(), sunAvoidedM: quartiles(avoided), largestSunAvoidedM: avoided.slice(-2), extraDistanceM: quartiles(detour), noGain, noRoute };
});

const warmup = 12;
const timedRuns = 80;
const times: number[] = [];
for (let i = 0; i < warmup + timedRuns; i++) {
  const [from, to] = pairs[i];
  const start = performance.now();
  const snapshot = exposureAt(network, instants[i % instants.length]);
  const comparison = compareRoutes(snapshot, from, to);
  const elapsed = performance.now() - start;
  if (comparison.status !== 'ok') throw new Error('Benchmark pair failed to route.');
  if (i >= warmup) times.push(elapsed);
}
times.sort((a, b) => a - b);
const benchmark = {
  node: process.version, platform: process.platform, arch: process.arch, cpu: cpus()[0]?.model,
  warmup, timedRuns,
  medianMs: quantile(times, 0.5), p95Ms: quantile(times, 0.95), maxMs: times[times.length - 1],
  under300Ms: times.filter((time) => time < 300).length,
};
console.log(JSON.stringify({
  source: area.source, seed, pairCount, maxExtraFraction, buildings: buildingHeightStats(area),
  graph: { nodes: network.nodes.length, edges: network.edges.length, componentNodes: component.length },
  results, benchmark,
}, null, 2));

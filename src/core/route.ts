import { sunInSlice } from './exposure.ts';
import type { ExposureSnapshot } from './exposure.ts';
import { clamp, distance, inBbox, lerp, validPoint } from './geo.ts';
import type { GeoPoint, Point } from './geo.ts';
import type { Edge, Network, Side } from './graph.ts';
import { LOW_SUN_WARNING } from './shadows.ts';

export type RouteMode = 'shade' | 'winter';
export const SHADE_WEIGHTS = [0, 0.15, 0.35, 0.75, 1.5, 3, 6] as const;
export const WINTER_WEIGHTS = [0, 0.1, 0.25, 0.45, 0.65, 0.85, 0.95] as const;
export const WALK_METRES_PER_SECOND = 1.3;
const epsilon = 1e-8;

export interface RouteOptions {
  readonly mode?: RouteMode;
  /** Nonnegative k. Winter requires k < 1. The shortest route (k = 0) is always searched. */
  readonly weights?: readonly number[];
  /** Maximum distance from either requested coordinate to its snapped edge, in metres. Default 50. */
  readonly maxSnapM?: number;
}

export interface SnappedPoint {
  readonly coordinate: GeoPoint;
  readonly edgeId: number;
  readonly distanceFromEdgeStartM: number;
  readonly offsetM: number;
}

export interface RouteLeg {
  readonly edgeId: number;
  readonly wayId: string;
  readonly side: Side;
  readonly fromM: number;
  readonly toM: number;
  readonly lengthM: number;
  readonly sunM: number;
}

export interface WalkingRoute {
  readonly k: number;
  readonly lengthM: number;
  readonly minutes: number;
  readonly sunM: number;
  readonly geometry: readonly GeoPoint[];
  readonly legs: readonly RouteLeg[];
}

export type RouteComparison =
  | { readonly status: 'no-route'; readonly reason: 'start-outside' | 'end-outside' | 'start-unmatched' | 'end-unmatched' | 'disconnected' }
  | {
    readonly status: 'ok';
    readonly mode: RouteMode;
    readonly start: SnappedPoint;
    readonly end: SnappedPoint;
    readonly shortest: WalkingRoute;
    /** Sampled routes undominated on length and preferred exposure, excluding the baseline. */
    readonly alternatives: readonly WalkingRoute[];
    /** Exact shade-mode result for the modeled graph. Null in winter mode. */
    readonly shortestAlreadyBestExposure: boolean | null;
    readonly message: string;
    readonly warnings: readonly string[];
  };

interface Snap { edge: Edge; point: Point; alongM: number; offsetM: number }
interface Slice { edge: Edge; fromM: number; toM: number; lengthM: number; sunM: number }
interface Label {
  node: number;
  cost: number;
  priority: number;
  exposure: number;
  lengthM: number;
  sunM: number;
  step?: Slice;
  previous?: Label;
}

class MinQueue {
  private readonly entries: Label[] = [];

  push(item: Label): void {
    let index = this.entries.length;
    this.entries.push(item);
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (this.entries[parent].priority <= item.priority) break;
      this.entries[index] = this.entries[parent];
      index = parent;
    }
    this.entries[index] = item;
  }

  pop(): Label | undefined {
    const top = this.entries[0];
    const last = this.entries.pop();
    if (this.entries.length && last) {
      let index = 0;
      while (2 * index + 1 < this.entries.length) {
        let child = 2 * index + 1;
        if (child + 1 < this.entries.length && this.entries[child + 1].priority < this.entries[child].priority) child++;
        if (last.priority <= this.entries[child].priority) break;
        this.entries[index] = this.entries[child];
        index = child;
      }
      this.entries[index] = last;
    }
    return top;
  }
}

function snap(network: Network, point: GeoPoint, maxSnapM: number): Snap | undefined {
  const target = network.projection.project(point);
  let best: Snap | undefined;
  let nearest = Infinity;
  for (const edge of network.edges) {
    if (edge.lengthM === 0) continue;
    const a = network.nodes[edge.from];
    const b = network.nodes[edge.to];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const t = clamp(((target.x - a.x) * dx + (target.y - a.y) * dy) / (dx * dx + dy * dy), 0, 1);
    const p = t === 1 ? b : lerp(a, b, t);
    const squared = (p.x - target.x) ** 2 + (p.y - target.y) ** 2;
    if (squared >= nearest) continue;
    nearest = squared;
    best = { edge, point: p, alongM: t * edge.lengthM, offsetM: Math.sqrt(squared) };
  }
  return best && best.offsetM <= maxSnapM + epsilon ? best : undefined;
}

function slice(snapshot: ExposureSnapshot, edge: Edge, fromM: number, toM: number): Slice {
  const exposure = snapshot.edges[edge.id];
  const lengthM = Math.abs(toM - fromM);
  const sunM = lengthM === edge.lengthM ? exposure.sunM : sunInSlice(exposure, fromM, toM);
  return { edge, fromM, toM, lengthM, sunM: clamp(sunM, 0, lengthM) };
}

function allowed(edge: Edge, fromM: number, toM: number): boolean {
  return fromM === toM || (toM > fromM ? edge.direction !== 'reverse' : edge.direction !== 'forward');
}

interface SearchInput {
  snapshot: ExposureSnapshot;
  goal: Point;
  starts: readonly { node: number; part: Slice }[];
  ends: ReadonlyMap<number, Slice>;
  direct?: Slice;
  mode: RouteMode;
}

function better(a: Label, b: Label | undefined): boolean {
  if (!b || a.cost < b.cost - epsilon) return true;
  if (a.cost > b.cost + epsilon) return false;
  if (a.exposure < b.exposure - epsilon) return true;
  if (a.exposure > b.exposure + epsilon) return false;
  return a.lengthM < b.lengthM;
}

function search(input: SearchInput, k: number, exposureOnly = false): Label | undefined {
  const { snapshot, starts, ends, direct, goal, mode } = input;
  const { network } = snapshot;
  const weight = mode === 'winter' ? -k : k;
  const minFactor = exposureOnly ? 0 : Math.min(1, 1 + weight);
  const labels: (Label | undefined)[] = new Array(network.nodes.length);
  const queue = new MinQueue();

  function extend(node: number, step: Slice, previous?: Label): Label {
    const lengthM = (previous?.lengthM ?? 0) + step.lengthM;
    const sunM = (previous?.sunM ?? 0) + step.sunM;
    const exposure = mode === 'winter' ? -sunM : sunM;
    const stepCost = exposureOnly ? step.sunM
      : mode === 'winter' ? (step.lengthM - step.sunM) + (1 - k) * step.sunM
        : step.lengthM + k * step.sunM;
    const cost = (previous?.cost ?? 0) + stepCost;
    const priority = cost + (node < 0 || minFactor === 0 ? 0 : minFactor * distance(network.nodes[node], goal));
    return { node, lengthM, sunM, cost, exposure: exposureOnly || (mode === 'winter' && k > 0) ? lengthM : exposure, priority, step, previous };
  }

  function visit(label: Label): void {
    if (!better(label, labels[label.node])) return;
    labels[label.node] = label;
    queue.push(label);
  }

  let best = direct && extend(-1, direct);
  for (const start of starts) visit(extend(start.node, start.part));
  for (let current = queue.pop(); current; current = queue.pop()) {
    if (best && current.priority > best.cost + epsilon) break;
    if (labels[current.node] !== current) continue;
    const finish = ends.get(current.node);
    if (finish) {
      const candidate = extend(-1, finish, current);
      if (better(candidate, best)) best = candidate;
    }
    for (const { edge, to, forward } of network.outgoing[current.node]) {
      const fromM = forward ? 0 : edge.lengthM;
      const toM = forward ? edge.lengthM : 0;
      const step = slice(snapshot, edge, fromM, toM);
      visit(extend(to, step, current));
    }
  }
  return best;
}

function modelRoute(network: Network, start: Snap, label: Label, k: number): WalkingRoute {
  const parts: Slice[] = [];
  for (let current: Label | undefined = label; current; current = current.previous) {
    if (current.step && current.step.lengthM > 0) parts.push(current.step);
  }
  parts.reverse();
  const geometry = [network.projection.unproject(start.point)];
  const legs = parts.map(({ edge, fromM, toM, lengthM, sunM }) => {
    const endpoint = lerp(network.nodes[edge.from], network.nodes[edge.to], toM / edge.lengthM);
    geometry.push(network.projection.unproject(endpoint));
    return { edgeId: edge.id, wayId: edge.wayId, side: edge.side, fromM, toM, lengthM, sunM };
  });
  return { k, lengthM: label.lengthM, minutes: label.lengthM / WALK_METRES_PER_SECOND / 60, sunM: label.sunM, geometry, legs };
}

function snapResult(network: Network, point: Snap): SnappedPoint {
  return { coordinate: network.projection.unproject(point.point), edgeId: point.edge.id,
    distanceFromEdgeStartM: point.alongM, offsetM: point.offsetM };
}

function routeWarnings(snapshot: ExposureSnapshot, start: Snap, end: Snap, includeSampling: boolean): string[] {
  const warnings: string[] = [];
  if (snapshot.daylight === 'low-sun') warnings.push(LOW_SUN_WARNING);
  if (Math.max(start.offsetM, end.offsetM) >= 0.05) {
    warnings.push(`Snap offsets of ${start.offsetM.toFixed(1)} m at the start and ${end.offsetM.toFixed(1)} m at the end are excluded from route distance, time and exposure.`);
  }
  warnings.push('Access inside or under buildings depends on the map. Walking time assumes 1.3 m/s with no waiting.');
  if (snapshot.daylight !== 'night') {
    warnings.push('Direct sun is modeled at one instant using solid building footprints and fully shaded tagged cover. Sampling can miss short gaps and shift shadow edges. The estimate omits building parts and shadows from missing buildings or heights.');
    if (snapshot.network.area.ways.some(({ tags }) => tags.covered === 'partial')) {
      warnings.push('A partial cover tag alone gives too little information to estimate the shade it provides.');
    }
  }
  if (includeSampling) warnings.push('Alternatives are sampled and can omit the best route within a detour limit.');
  return warnings;
}

/** Compare shortest and sampled weighted routes using one shared exposure snapshot. */
export function compareRoutes(snapshot: ExposureSnapshot, from: GeoPoint, to: GeoPoint,
  options: RouteOptions = {}): RouteComparison {
  const mode = options.mode ?? 'shade';
  const maxSnap = options.maxSnapM ?? 50;
  const weights = [...new Set([0, ...(options.weights ?? (mode === 'winter' ? WINTER_WEIGHTS : SHADE_WEIGHTS))])].sort((a, b) => a - b);
  if (mode !== 'shade' && mode !== 'winter') throw new RangeError('Unknown route mode.');
  if (!Number.isFinite(maxSnap) || maxSnap < 0 || !validPoint(from) || !validPoint(to)) throw new RangeError('Invalid route inputs.');
  if (weights.some((k) => !Number.isFinite(k) || k < 0 || (mode === 'winter' && k >= 1)
    || (mode === 'shade' && k > Number.MAX_SAFE_INTEGER))) throw new RangeError('Invalid route weight.');
  const { network } = snapshot;
  if (!inBbox(from, network.area.bbox)) return { status: 'no-route', reason: 'start-outside' };
  if (!inBbox(to, network.area.bbox)) return { status: 'no-route', reason: 'end-outside' };
  const start = snap(network, from, maxSnap);
  if (!start) return { status: 'no-route', reason: 'start-unmatched' };
  const end = snap(network, to, maxSnap);
  if (!end) return { status: 'no-route', reason: 'end-unmatched' };

  const starts = [{ node: start.edge.from, alongM: 0 }, { node: start.edge.to, alongM: start.edge.lengthM }]
    .filter(({ alongM }) => allowed(start.edge, start.alongM, alongM))
    .map(({ node, alongM }) => ({ node, part: slice(snapshot, start.edge, start.alongM, alongM) }));
  const ends = new Map([{ node: end.edge.from, alongM: 0 }, { node: end.edge.to, alongM: end.edge.lengthM }]
    .filter(({ alongM }) => allowed(end.edge, alongM, end.alongM))
    .map(({ node, alongM }) => [node, slice(snapshot, end.edge, alongM, end.alongM)]));
  const direct = start.edge === end.edge && allowed(start.edge, start.alongM, end.alongM)
    ? slice(snapshot, start.edge, start.alongM, end.alongM) : undefined;
  const input = { snapshot, starts, ends, direct, mode, goal: end.point };
  const baseline = search(input, 0);
  if (!baseline) return { status: 'no-route', reason: 'disconnected' };
  const shortest = modelRoute(network, start, baseline, 0);
  if (shortest.lengthM === 0 || snapshot.daylight === 'night') {
    return {
      status: 'ok', mode, start: snapResult(network, start), end: snapResult(network, end),
      shortest, alternatives: [], shortestAlreadyBestExposure: mode === 'shade' ? true : null,
      message: shortest.lengthM === 0 ? 'Start and end snap to the same point.' : 'Night. All routes have zero metres of direct sun.',
      warnings: routeWarnings(snapshot, start, end, false),
    };
  }
  const preference = (route: { sunM: number }) => mode === 'winter' ? -route.sunM : route.sunM;
  const shortestAlreadyBestExposure = mode === 'shade'
    ? baseline.sunM <= epsilon || search(input, 0, true)!.sunM >= baseline.sunM - epsilon
    : null;
  const sampled = [{ label: baseline, k: 0 }];
  if (!shortestAlreadyBestExposure) {
    for (const k of weights.slice(1)) sampled.push({ label: search(input, k)!, k });
  }

  const alternatives = sampled.slice(1).filter(({ label }, index) =>
    !sampled.some(({ label: other }, otherIndex) => {
      if (otherIndex === index + 1) return false;
      const lengthDelta = other.lengthM - label.lengthM;
      const exposureDelta = preference(other) - preference(label);
      return lengthDelta <= epsilon && exposureDelta <= epsilon
        && (lengthDelta < -epsilon || exposureDelta < -epsilon || otherIndex < index + 1);
    }))
    .sort((a, b) => a.label.lengthM - b.label.lengthM)
    .map(({ label, k }) => modelRoute(network, start, label, k));

  const message = shortestAlreadyBestExposure
    ? 'The shortest route already has the least modeled direct sun.'
    : alternatives.length > 0 ? 'Exposure trade-offs found.'
      : mode === 'shade' ? 'A route with less modeled direct sun exists. The sampled weights missed it.'
        : 'The sampled weights found no route with more modeled direct sun.';
  return {
    status: 'ok', mode, start: snapResult(network, start), end: snapResult(network, end),
    shortest, alternatives, shortestAlreadyBestExposure, message,
    warnings: routeWarnings(snapshot, start, end, !shortestAlreadyBestExposure),
  };
}

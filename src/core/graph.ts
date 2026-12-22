import { buildingHeightStats, geo, loadArea, walkAllowed } from './area.ts';
import type { Area, WalkWay } from './area.ts';
import { distance, lerp, projectionFor } from './geo.ts';
import { footprintIndex } from './footprints.ts';
import type { Interval } from './footprints.ts';
import type { Point, Projection } from './geo.ts';
import type { Caster, MetricBounds } from './shadows.ts';

const coveredValues = new Set(['yes', 'arcade', 'colonnade', 'booth']);
const straightCosine = Math.cos(10 * Math.PI / 180);
const preferredSidewalkOffsetM = 4;

export type Side = 'left' | 'right' | 'mapped' | 'centre' | 'junction';
export type Direction = 'both' | 'forward' | 'reverse';

/** One straight walkable segment. Left and right follow the source way's order. */
export interface Edge {
  readonly id: number;
  readonly from: number;
  readonly to: number;
  readonly lengthM: number;
  readonly wayId: string;
  readonly side: Side;
  readonly direction: Direction;
  readonly covered: boolean;
  readonly centreline: boolean;
  /** Metres from the stored edge start. Building holes are excluded. */
  readonly footprintIntervals: readonly Interval[];
}
export interface Arc { readonly edge: Edge; readonly to: number; readonly forward: boolean }
/** Static area prepared once for multiple sun snapshots. */
export interface Network {
  readonly area: Area;
  readonly buildings: ReturnType<typeof buildingHeightStats>;
  readonly hasPedestrianAreas: boolean;
  readonly projection: Projection;
  readonly bounds: MetricBounds;
  readonly casters: readonly Caster[];
  readonly nodes: readonly Point[];
  readonly edges: readonly Edge[];
  readonly outgoing: readonly (readonly Arc[])[];
}

function sidesFor(tags: WalkWay['tags']): Side[] {
  if (tags.highway === 'footway' || tags.highway === 'steps' || tags.highway === 'path'
    || tags.highway === 'pedestrian') return [tags.footway === 'sidewalk' ? 'mapped' : 'centre'];
  const base = tags['sidewalk:both'] ?? tags.sidewalk;
  const left = tags['sidewalk:left'] ?? (base === 'right' ? 'no' : base === 'left' ? 'yes' : base);
  const right = tags['sidewalk:right'] ?? (base === 'left' ? 'no' : base === 'right' ? 'yes' : base);
  const sides: Side[] = [];
  if (left === 'yes' || left === 'both') sides.push('left');
  if (right === 'yes' || right === 'both') sides.push('right');
  if (sides.length === 0 && left !== 'separate' && right !== 'separate') sides.push('centre');
  return sides;
}

interface SidewalkPort {
  key: string;
  centre: Point;
  offset: Point;
  scale: number;
}

type SidewalkSide = 'left' | 'right';

interface Arm {
  node: string;
  normal: Point;
  sides: readonly SidewalkSide[];
  ports: Partial<Record<SidewalkSide, SidewalkPort>>;
}

function arm(node: string, a: Point, b: Point, sides: readonly SidewalkSide[]): Arm {
  const length = distance(a, b);
  const normal = length === 0 ? { x: 0, y: 0 } : { x: (a.y - b.y) / length, y: (b.x - a.x) / length };
  return { node, normal, sides, ports: {} };
}

const otherSide = (side: SidewalkSide) => side === 'left' ? 'right' : 'left';
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const sidewalkPoint = ({ centre, offset, scale }: SidewalkPort) => lerp(centre, offset, scale);

function continuation(arm: Arm, arms: readonly Arm[]): Arm | undefined {
  const others = arms.filter((other) => other !== arm);
  if (others.length === 1) return others[0].sides.length ? others[0] : undefined;
  const straight = others.filter((other) => other.sides.length > 0 && dot(arm.normal, other.normal) < -straightCosine);
  return straight.length === 1 ? straight[0] : undefined;
}

function clip(a: Point, b: Point, bounds: MetricBounds): [number, number] | undefined {
  let start = 0;
  let end = 1;
  for (const [origin, delta, min, max] of [
    [a.x, b.x - a.x, bounds.minX, bounds.maxX], [a.y, b.y - a.y, bounds.minY, bounds.maxY],
  ]) {
    if (delta === 0) {
      if (origin < min || origin > max) return undefined;
      continue;
    }
    const atMin = (min - origin) / delta;
    const atMax = (max - origin) / delta;
    start = Math.max(start, Math.min(atMin, atMax));
    end = Math.min(end, Math.max(atMin, atMax));
  }
  return end > start ? [start, end] : undefined;
}

/** Construct a clipped pedestrian graph, retaining shared OSM node topology. */
export function buildNetwork(input: unknown): Network {
  const area = loadArea(input);
  const projection = projectionFor(area.bbox);
  const sw = projection.project({ lat: area.bbox.south, lon: area.bbox.west });
  const ne = projection.project({ lat: area.bbox.north, lon: area.bbox.east });
  const bounds = { minX: sw.x, minY: sw.y, maxX: ne.x, maxY: ne.y };
  const positions = new Map(area.nodes.map((node) => [node.id, projection.project(geo(node.point))]));
  const polygons = area.buildings.flatMap(({ heightM, polygons }) =>
    polygons.map(({ outer, holes }) => ({ heightM, rings: [outer, ...holes].map((ring) =>
      ring.map((point) => projection.project(geo(point)))) })));
  const footprints = footprintIndex(polygons.map(({ rings }) => rings));
  const casters = polygons.flatMap(({ heightM, rings }) => heightM === null ? [] : [{ heightM, rings }]);
  const arms = new Map<string, Arm[]>();
  const segments = area.ways.filter((way) => walkAllowed(way.tags)).flatMap((way) => {
    const sides = sidesFor(way.tags);
    if (sides.length === 0) return [];
    const oneway = way.tags['oneway:foot'];
    const direction: Direction = oneway === '-1' ? 'reverse'
      : oneway === 'yes' || oneway === '1' || oneway === 'true' ? 'forward' : 'both';
    const covered = coveredValues.has(way.tags.covered) || (way.tags.tunnel !== undefined && way.tags.tunnel !== 'no')
      || ['room', 'corridor', 'area'].includes(way.tags.indoor);
    return way.nodes.slice(1).map((to, i) => {
      const from = way.nodes[i];
      const a = positions.get(from)!;
      const b = positions.get(to)!;
      const offsetSides = sides.filter((side) => side === 'left' || side === 'right');
      const first = arm(from, a, b, offsetSides);
      const last = arm(to, b, a, offsetSides.map(otherSide));
      for (const endpoint of [first, last]) {
        const existing = arms.get(endpoint.node) ?? [];
        existing.push(endpoint);
        arms.set(endpoint.node, existing);
      }
      return { way, sides, a, b, first, last, direction, covered };
    });
  });

  // Pair physical sides using the outgoing directions at this node. This survives
  // splitting a way or reversing its node order with the corresponding tags.
  let portCount = 0;
  for (const [id, incoming] of arms) {
    const centre = positions.get(id)!;
    for (const endpoint of incoming) {
      if (endpoint.sides.length === 0) continue;
      const next = continuation(endpoint, incoming);
      const paired = next && continuation(next, incoming) === endpoint ? next : undefined;
      for (const side of endpoint.sides) {
        const across = otherSide(side);
        const shared = paired?.ports[across];
        if (shared) {
          endpoint.ports[side] = shared;
          continue;
        }
        const a = endpoint.normal;
        const b = paired ? paired.normal : { x: -a.x, y: -a.y };
        const scale = (side === 'left' ? preferredSidewalkOffsetM : -preferredSidewalkOffsetM) / Math.max(1, 1 - dot(a, b));
        endpoint.ports[side] = {
          key: 'sidewalk:' + portCount++, centre, scale: 1,
          offset: { x: centre.x + (a.x - b.x) * scale, y: centre.y + (a.y - b.y) * scale },
        };
      }
    }
  }

  const links = segments.flatMap((segment) => segment.sides.map((side) => ({
    ...segment, side,
    ports: side === 'left' || side === 'right'
      ? [segment.first.ports[side]!, segment.last.ports[otherSide(side)]!] as const : null,
  })));
  const uncoveredPorts = new Set(links.flatMap(({ ports, covered }) => ports && !covered ? ports : []));
  // Apply each reduction round together so the result cannot depend on way order.
  for (;;) {
    const blocked = new Set<SidewalkPort>();
    for (const { ports } of links) {
      if (!ports || ports.every(({ scale }) => scale === 0)) continue;
      if (footprints.intervals(sidewalkPoint(ports[0]), sidewalkPoint(ports[1])).length === 0) continue;
      for (const port of ports) blocked.add(port);
    }
    if (blocked.size === 0) break;
    for (const port of blocked) port.scale = port.scale > 0.25 ? port.scale / 2 : 0;
  }

  const crossings = new Set<string>();
  for (const [id, incident] of arms) {
    if (incident.length < 2) continue;
    const [a, b] = incident;
    if (incident.length > 2 || dot(a.normal, b.normal) >= -straightCosine ||
      a.sides.length !== b.sides.length || a.sides.some((side) => !b.sides.includes(otherSide(side)))) {
      crossings.add(id);
    }
  }

  const nodes: Point[] = [];
  const edges: Edge[] = [];
  const outgoing: Arc[][] = [];
  const nodeIds = new Map<string, number>();
  const connectors = new Set<string>();

  function nodeIndex(key: string, point: Point): number {
    const existing = nodeIds.get(key);
    if (existing !== undefined) return existing;
    const index = nodes.length;
    nodeIds.set(key, index);
    nodes.push(point);
    outgoing.push([]);
    return index;
  }

  function add(a: Point, b: Point, aKey: string, bKey: string, wayId: string, side: Side,
    direction: Direction, covered: boolean, centreline = false): void {
    const interval = clip(a, b, bounds);
    if (!interval) return;
    const [start, end] = interval;
    const p = start === 0 ? a : lerp(a, b, start);
    const q = end === 1 ? b : lerp(a, b, end);
    const lengthM = distance(p, q);
    // Coincident consecutive nodes can still link different ways at either end.
    if (lengthM === 0 && aKey === bKey) return;
    const clipKey = 'clip:' + edges.length;
    const from = nodeIndex(start === 0 ? aKey : clipKey + ':a', p);
    const to = nodeIndex(end === 1 ? bKey : clipKey + ':b', q);
    const footprintIntervals = footprints.intervals(p, q).map(([lo, hi]): Interval => [lo * lengthM, hi * lengthM]);
    const edge = { id: edges.length, from, to, lengthM, wayId, side, direction, covered, centreline, footprintIntervals };
    edges.push(edge);
    if (direction !== 'reverse') outgoing[from].push({ edge, to, forward: true });
    if (direction !== 'forward') outgoing[to].push({ edge, to: from, forward: false });
  }

  for (const { way, side, a, b, first, last, direction, covered, ports } of links) {
    if (!ports) {
      const centreline = side === 'centre' && !['footway', 'path', 'steps'].includes(way.tags.highway) && way.tags.area !== 'yes';
      add(a, b, 'osm:' + first.node, 'osm:' + last.node, way.id, side, direction, covered, centreline);
      continue;
    }
    const [start, end] = ports;
    const fallback = start.scale === 0 && end.scale === 0;
    add(sidewalkPoint(start), sidewalkPoint(end), start.key, end.key, way.id, fallback ? 'centre' : side,
      direction, covered, fallback);
    for (const [endpoint, port] of [[first, start], [last, end]] as const) {
      if (!crossings.has(endpoint.node) || !nodeIds.has(port.key) || connectors.has(port.key)) continue;
      connectors.add(port.key);
      add(sidewalkPoint(port), port.centre, port.key, 'osm:' + endpoint.node, way.id, 'junction', 'both', !uncoveredPorts.has(port));
    }
  }
  const hasPedestrianAreas = segments.some(({ way }) => way.tags.area === 'yes');
  return { area, buildings: buildingHeightStats(area), hasPedestrianAreas, bounds, projection, nodes, edges, outgoing, casters };
}

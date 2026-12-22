import { geo, walkAllowed } from './area.ts';
import type { Area, WalkWay } from './area.ts';
import { distance, lerp, projectionFor } from './geo.ts';
import type { Point, Projection } from './geo.ts';
import type { Caster, MetricBounds } from './shadows.ts';

const coveredValues = new Set(['yes', 'arcade', 'colonnade', 'booth']);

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
}
export interface Arc { readonly edge: Edge; readonly to: number; readonly forward: boolean }
/** Static area prepared once for multiple sun snapshots. */
export interface Network {
  readonly area: Area;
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

function normal(a: Point, b: Point): Point {
  const length = distance(a, b);
  return length === 0 ? { x: 0, y: 0 } : { x: (a.y - b.y) / length, y: (b.x - a.x) / length };
}

function offset(points: Point[], index: number, side: 'left' | 'right'): Point {
  const point = points[index];
  const last = points.length - 1;
  const closed = last > 1 && distance(points[0], points[last]) < 1e-6;
  const before = index > 0 ? points[index - 1] : closed ? points[last - 1] : undefined;
  const after = index < last ? points[index + 1] : closed ? points[1] : undefined;
  const incoming = before && normal(before, point);
  const outgoing = after && normal(point, after);
  const a = incoming ?? outgoing ?? { x: 0, y: 0 };
  const b = outgoing ?? a;
  const scale = (side === 'left' ? 4 : -4) / Math.max(1, 1 + a.x * b.x + a.y * b.y);
  return { x: point.x + (a.x + b.x) * scale, y: point.y + (a.y + b.y) * scale };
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
export function buildNetwork(area: Area): Network {
  const projection = projectionFor(area.bbox);
  const sw = projection.project({ lat: area.bbox.south, lon: area.bbox.west });
  const ne = projection.project({ lat: area.bbox.north, lon: area.bbox.east });
  const bounds = { minX: sw.x, minY: sw.y, maxX: ne.x, maxY: ne.y };
  const positions = new Map(area.nodes.map((node) => [node.id, projection.project(geo(node.point))]));
  const ways = area.ways.filter((way) => walkAllowed(way.tags))
    .map((way) => ({ way, sides: sidesFor(way.tags) })).filter(({ sides }) => sides.length > 0);
  const incidence = new Map<string, number>();
  for (const { way } of ways) {
    for (const id of new Set(way.nodes)) incidence.set(id, (incidence.get(id) ?? 0) + 1);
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
    direction: Direction, covered: boolean): void {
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
    const edge = { id: edges.length, from, to, lengthM, wayId, side, direction, covered };
    edges.push(edge);
    if (direction !== 'reverse') outgoing[from].push({ edge, to, forward: true });
    if (direction !== 'forward') outgoing[to].push({ edge, to: from, forward: false });
  }

  for (const { way, sides } of ways) {
    const centre = way.nodes.map((id) => positions.get(id)!);
    const oneway = way.tags['oneway:foot'];
    const direction = oneway === '-1' ? 'reverse'
      : oneway === 'yes' || oneway === '1' || oneway === 'true' ? 'forward' : 'both';
    const covered = coveredValues.has(way.tags.covered) || (way.tags.tunnel !== undefined && way.tags.tunnel !== 'no');
    for (const side of sides) {
      const modeled = side === 'left' || side === 'right';
      const points = modeled ? centre.map((_, i) => offset(centre, i, side)) : centre;
      const keys = way.nodes.map((id, i) => {
        if (!modeled) return 'osm:' + id;
        const index = i === way.nodes.length - 1 && id === way.nodes[0] ? 0 : i;
        return JSON.stringify([way.id, side, index]);
      });
      for (let i = 1; i < points.length; i++) {
        add(points[i - 1], points[i], keys[i - 1], keys[i], way.id, side, direction, covered);
      }
      if (modeled) {
        for (let i = 0; i < keys.length; i++) {
          if ((incidence.get(way.nodes[i]) ?? 0) < 2 || !nodeIds.has(keys[i]) || connectors.has(keys[i])) continue;
          connectors.add(keys[i]);
          add(points[i], centre[i], keys[i], 'osm:' + way.nodes[i], way.id, 'junction', 'both', covered);
        }
      }
    }
  }
  const casters = area.buildings.flatMap((building) => {
    const heightM = building.heightM;
    return heightM === null ? [] : building.polygons.map(({ outer, holes }) => ({
      heightM, rings: [outer, ...holes].map((ring) => ring.map((point) => projection.project(geo(point)))),
    }));
  });
  return { area, bounds, projection, nodes, edges, outgoing, casters };
}

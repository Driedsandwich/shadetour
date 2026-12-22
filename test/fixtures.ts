import { projectionFor } from '../src/core/index.ts';
import type { Area, Bbox, Building, ExposureSnapshot, Point, Position, WalkWay } from '../src/core/index.ts';

export const bbox: Bbox = { south: 40.748, west: -73.9925, north: 40.7588, east: -73.9783 };
export const projection = projectionFor(bbox);
export const daylight = { azimuth: 180, altitude: 45 };

export function coordinate([x, y]: readonly [number, number]) {
  return projection.unproject({ x, y });
}

export function position(xy: readonly [number, number]): Position {
  const { lat, lon } = coordinate(xy);
  return [lon, lat];
}

export function boxRing(x0: number, y0: number, x1: number, y1: number): Point[] {
  return [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }, { x: x0, y: y0 }];
}

export function building(id: string, ring: readonly Point[], heightM: number | null): Building {
  return { id, heightM, heightSource: heightM === null ? 'unknown' : 'height',
    polygons: [{ outer: ring.map(({ x, y }) => position([x, y])), holes: [] }] };
}

export function area(nodes: Record<string, readonly [number, number]>, ways: WalkWay[], buildings: Building[] = [building('remote', boxRing(520, 520, 521, 521), 1)]): Area {
  return {
    version: 1, source: 'synthetic', label: 'Synthetic test geometry', attribution: 'Synthetic test geometry',
    fetchedAt: null, osmBaseAt: null, bbox, buildings,
    nodes: Object.entries(nodes).map(([id, xy]) => ({ id, point: position(xy) })), ways,
  };
}

export function way(id: string, nodes: string[], tags: Record<string, string> = {}): WalkWay {
  return { id, nodes, tags: { highway: 'footway', ...tags } };
}

export function noRoute(snapshot: ExposureSnapshot, reason: 'disconnected' | 'start-unmatched') {
  const { utc, local, timeZone, solar, compass, daylight, network } = snapshot;
  const messages = {
    disconnected: 'There is no walking route between these points on the map.',
    'start-unmatched': 'No walkable edge is within snap distance of the start.',
  };
  return { status: 'no-route', reason, message: messages[reason], buildings: network.buildings,
    utc, local, timeZone, solar, compass, daylight };
}

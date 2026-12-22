import { validPoint } from './geo.ts';
import type { Bbox, GeoPoint } from './geo.ts';

/** Serialized coordinates use longitude, latitude order. */
export type Position = readonly [lon: number, lat: number];
/** Rings are closed. Each hole belongs to its containing exterior. */
export interface Footprint { readonly outer: readonly Position[]; readonly holes: readonly (readonly Position[])[] }
export type HeightSource = 'height' | 'levels' | 'unknown';
export interface Building {
  readonly id: string;
  readonly polygons: readonly Footprint[];
  readonly heightM: number | null;
  readonly heightSource: HeightSource;
}
export interface WalkNode { readonly id: string; readonly point: Position }
export interface WalkWay {
  readonly id: string;
  readonly nodes: readonly string[];
  readonly tags: Readonly<Record<string, string>>;
}

/** Trimmed, versioned walking network and footprint extract. */
export interface Area {
  readonly version: 1;
  readonly source: 'openstreetmap' | 'synthetic';
  readonly label: string;
  readonly fetchedAt: string | null;
  readonly osmBaseAt: string | null;
  readonly bbox: Bbox;
  readonly attribution: string;
  readonly buildings: readonly Building[];
  readonly nodes: readonly WalkNode[];
  readonly ways: readonly WalkWay[];
}

export function geo([lon, lat]: Position): GeoPoint {
  return { lat, lon };
}

export function parseUtc(value: string): Date {
  const match = /^(\d{4}-\d\d-\d\d)T(\d\d:\d\d)(?::(\d\d)(\.\d{1,3})?)?Z$/.exec(value);
  const date = new Date(value);
  if (!match || !Number.isFinite(date.getTime())) throw new RangeError('Use an ISO UTC instant ending in Z.');
  const canonical = match[1] + 'T' + match[2] + ':' + (match[3] ?? '00')
    + (match[4] ?? '.').padEnd(4, '0') + 'Z';
  if (date.toISOString() !== canonical) throw new RangeError('Invalid UTC calendar date or time.');
  return date;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function position(value: unknown): value is Position {
  return Array.isArray(value) && value.length === 2 && value.every(Number.isFinite) && validPoint(geo(value as unknown as Position));
}

function ring(value: unknown): boolean {
  if (!Array.isArray(value) || value.length < 4 || !value.every(position)) return false;
  const last = value[value.length - 1];
  return value[0][0] === last[0] && value[0][1] === last[1];
}

function uniqueIds(items: readonly unknown[], valid: (item: Record<string, unknown>) => boolean): Set<string> {
  const ids = new Set<string>();
  for (const item of items) {
    if (!record(item) || typeof item.id !== 'string' || !item.id || ids.has(item.id) || !valid(item)) {
      throw new TypeError('Invalid or duplicate area feature.');
    }
    ids.add(item.id);
  }
  return ids;
}

/** Validate parsed JSON before use. Rejects dangling way references and invalid features. */
export function loadArea(input: unknown): Area {
  if (!record(input) || input.version !== 1 || !record(input.bbox)
    || typeof input.label !== 'string' || typeof input.attribution !== 'string'
    || (input.source !== 'openstreetmap' && input.source !== 'synthetic')
    || !Array.isArray(input.nodes) || !Array.isArray(input.ways) || !Array.isArray(input.buildings)) {
    throw new TypeError('Expected a version 1 area extract.');
  }
  const { south, west, north, east } = input.bbox;
  if (typeof south !== 'number' || typeof west !== 'number' || typeof north !== 'number' || typeof east !== 'number'
    || !validPoint({ lat: south, lon: west }) || !validPoint({ lat: north, lon: east })
    || south >= north || west >= east || south <= -90 || north >= 90) throw new TypeError('Invalid area bounds.');
  if (input.source === 'openstreetmap' && (typeof input.fetchedAt !== 'string'
    || input.attribution !== '© OpenStreetMap contributors, ODbL')) throw new TypeError('Missing OSM extract metadata.');
  for (const stamp of [input.fetchedAt, input.osmBaseAt]) {
    if (stamp === null) continue;
    if (typeof stamp !== 'string') throw new TypeError('Invalid extract timestamp.');
    parseUtc(stamp);
  }
  const ids = uniqueIds(input.nodes, (node) => position(node.point));
  uniqueIds(input.ways, (way) => Array.isArray(way.nodes) && way.nodes.length >= 2
    && way.nodes.every((id: unknown) => typeof id === 'string' && ids.has(id))
    && record(way.tags) && Object.values(way.tags).every((value) => typeof value === 'string'));
  uniqueIds(input.buildings, (building) =>
    (building.heightSource === 'unknown' ? building.heightM === null
      : (building.heightSource === 'height' || building.heightSource === 'levels')
        && typeof building.heightM === 'number' && Number.isFinite(building.heightM) && building.heightM > 0)
    && Array.isArray(building.polygons) && building.polygons.length > 0
    && building.polygons.every((polygon: unknown) => record(polygon) && ring(polygon.outer)
      && Array.isArray(polygon.holes) && polygon.holes.every(ring)));
  return input as unknown as Area;
}

/** Count explicit heights, estimates from levels, and missing heights separately. */
export function buildingHeightStats(area: Area) {
  const counts = { height: 0, levels: 0, unknown: 0 };
  for (const building of area.buildings) counts[building.heightSource]++;
  const total = area.buildings.length;
  return { total, ...counts, explicitShare: total === 0 ? null : counts.height / total };
}

const walkClasses = new Set(['footway', 'path', 'pedestrian', 'steps', 'living_street', 'residential',
  'service', 'unclassified', 'tertiary', 'tertiary_link', 'secondary', 'secondary_link',
  'primary', 'primary_link', 'track', 'road', 'bridleway']);
const publicAccess = new Set(['yes', 'designated', 'permissive', 'official']);

export function walkAllowed(tags: WalkWay['tags']): boolean {
  if (!tags.highway || ['construction', 'proposed', 'motorway', 'motorway_link', 'raceway'].includes(tags.highway)) return false;
  if (tags.indoor === 'yes' || tags.highway === 'corridor' || tags.highway === 'elevator') return false;
  if (tags.foot && tags.foot !== 'use_sidepath') return publicAccess.has(tags.foot) && tags.area !== 'yes';
  return tags.foot !== 'use_sidepath' && (!tags.access || publicAccess.has(tags.access))
    && tags.area !== 'yes' && walkClasses.has(tags.highway);
}

export function osmHeight(tags: WalkWay['tags']): Pick<Building, 'heightM' | 'heightSource'> {
  const height = tags.height?.trim().toLowerCase() ?? '';
  const metric = /^(\d+(?:\.\d+)?|\.\d+)\s*(m|metres?|meters?|cm|mm)?$/.exec(height);
  const feet = /^(\d+(?:\.\d+)?|\.\d+)\s*(?:ft|feet|foot|['′])\s*(?:(\d+(?:\.\d+)?|\.\d+)\s*(?:in|inch(?:es)?|["″]))?$/.exec(height);
  const inches = /^(\d+(?:\.\d+)?|\.\d+)\s*(?:in|inch(?:es)?|["″])$/.exec(height);
  let metres = 0;
  if (metric) {
    const unit = metric[2];
    metres = Number(metric[1]) / (unit === 'cm' ? 100 : unit === 'mm' ? 1000 : 1);
  } else if (feet) {
    metres = Number(feet[1]) * 0.3048 + Number(feet[2] ?? 0) * 0.0254;
  } else if (inches) {
    metres = Number(inches[1]) * 0.0254;
  }
  if (Number.isFinite(metres) && metres > 0) return { heightM: metres, heightSource: 'height' };
  const levels = tags['building:levels']?.trim() ?? '';
  const estimate = /^\d+(?:\.\d+)?$/.test(levels) ? Number(levels) * 3.2 : 0;
  if (Number.isFinite(estimate) && estimate > 0) return { heightM: estimate, heightSource: 'levels' };
  return { heightM: null, heightSource: 'unknown' };
}

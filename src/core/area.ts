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
  readonly timeZone?: string;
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
  if (!match) throw new RangeError('Use an ISO UTC instant ending in Z.');
  const date = new Date(value);
  const canonical = match[1] + 'T' + match[2] + ':' + (match[3] ?? '00')
    + (match[4] ?? '.').padEnd(4, '0') + 'Z';
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== canonical) {
    throw new RangeError('Invalid UTC calendar date or time.');
  }
  return date;
}

/** Accept UTC or a numeric ISO 8601 offset and validate the original civil date. */
export function parseInstant(value: string): Date {
  if (value.endsWith('Z')) return parseUtc(value);
  const offset = /([+-])(\d\d):(\d\d)$/.exec(value);
  if (!offset || Number(offset[2]) > 23 || Number(offset[3]) > 59) {
    throw new RangeError('Use an ISO instant ending in Z or a numeric offset such as -04:00.');
  }
  const local = parseUtc(value.slice(0, offset.index) + 'Z');
  const minutes = Number(offset[2]) * 60 + Number(offset[3]);
  return new Date(local.getTime() - (offset[1] === '+' ? minutes : -minutes) * 60_000);
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function position(value: unknown): value is Position {
  return Array.isArray(value) && value.length === 2 && value.every(Number.isFinite) && validPoint(geo(value as unknown as Position));
}

function ring(value: unknown): boolean {
  if (!Array.isArray(value) || value.length < 4) return false;
  for (const point of value) if (!position(point)) return false;
  const last = value[value.length - 1];
  return value[0][0] === last[0] && value[0][1] === last[1];
}

function requireField(condition: unknown, path: string, expected: string): asserts condition {
  if (!condition) throw new TypeError(`Invalid area field ${path}. ${expected}`);
}

function features(value: unknown, path: string, validate: (item: Record<string, unknown>, path: string) => void) {
  requireField(Array.isArray(value), path, 'Expected an array.');
  const ids = new Set<string>();
  for (const [i, item] of value.entries()) {
    const field = `${path}[${i}]`;
    requireField(record(item), field, 'Expected an object.');
    requireField(typeof item.id === 'string' && item.id.length > 0 && !ids.has(item.id),
      field + '.id', 'Expected a unique nonempty string.');
    ids.add(item.id);
    validate(item, field);
  }
  return ids;
}

/** Validate parsed JSON before use. Rejects dangling way references and invalid features. */
export function loadArea(input: unknown): Area {
  requireField(record(input), 'area', 'Expected an object.');
  requireField(input.version === 1, 'version', 'Expected version 1.');
  requireField(input.source === 'openstreetmap' || input.source === 'synthetic', 'source', 'Expected openstreetmap or synthetic.');
  requireField(typeof input.label === 'string', 'label', 'Expected a string.');
  requireField(typeof input.attribution === 'string' &&
    (input.source !== 'openstreetmap' || input.attribution === '© OpenStreetMap contributors, ODbL'),
  'attribution', 'Expected the attribution for the extract source.');
  requireField(record(input.bbox), 'bbox', 'Expected geographic bounds.');
  const { south, west, north, east } = input.bbox;
  requireField(typeof south === 'number' && south > -90 && south < 90, 'bbox.south', 'Expected a latitude between the poles.');
  requireField(typeof north === 'number' && north > south && north < 90, 'bbox.north', 'Expected a latitude north of south and below 90°.');
  requireField(typeof west === 'number' && west >= -180 && west < 180, 'bbox.west', 'Expected a valid longitude.');
  requireField(typeof east === 'number' && east > west && east <= 180, 'bbox.east', 'Expected a valid longitude east of west.');
  if (input.timeZone !== undefined) {
    requireField(typeof input.timeZone === 'string' && !/^[+-]/.test(input.timeZone), 'timeZone', 'Expected a named time zone.');
    try {
      new Intl.DateTimeFormat('en', { timeZone: input.timeZone });
    } catch {
      throw new TypeError('Invalid area field timeZone. Expected a named time zone.');
    }
  }
  const osmBaseAt = input.osmBaseAt === undefined ? null : input.osmBaseAt;
  for (const [field, stamp] of [['fetchedAt', input.fetchedAt], ['osmBaseAt', osmBaseAt]] as const) {
    if (stamp === null && (field === 'osmBaseAt' || input.source === 'synthetic')) continue;
    requireField(typeof stamp === 'string', field, 'Expected a UTC timestamp.');
    try {
      parseUtc(stamp);
    } catch {
      throw new TypeError(`Invalid area field ${field}. Expected a valid UTC timestamp.`);
    }
  }
  const ids = features(input.nodes, 'nodes', (node, path) => {
    requireField(position(node.point), path + '.point', 'Expected a [longitude, latitude] coordinate.');
  });
  features(input.ways, 'ways', (way, path) => {
    requireField(Array.isArray(way.nodes) && way.nodes.length >= 2, path + '.nodes', 'Expected at least two node IDs.');
    for (const [i, id] of way.nodes.entries()) {
      requireField(typeof id === 'string' && ids.has(id), `${path}.nodes[${i}]`, 'Expected an existing node ID.');
    }
    requireField(record(way.tags), path + '.tags', 'Expected a string-valued object.');
    for (const [tag, value] of Object.entries(way.tags)) {
      requireField(typeof value === 'string', path + '.tags.' + tag, 'Expected a string.');
    }
  });
  features(input.buildings, 'buildings', (building, path) => {
    const { heightSource, heightM } = building;
    requireField(heightSource === 'unknown' || heightSource === 'height' || heightSource === 'levels',
      path + '.heightSource', 'Expected height, levels or unknown.');
    requireField(heightSource === 'unknown' ? heightM === null
      : typeof heightM === 'number' && Number.isFinite(heightM) && heightM > 0,
    path + '.heightM', heightSource === 'unknown' ? 'Expected null.' : 'Expected a positive finite height.');
    requireField(Array.isArray(building.polygons) && building.polygons.length > 0,
      path + '.polygons', 'Expected at least one footprint polygon.');
    for (const [i, polygon] of building.polygons.entries()) {
      const field = `${path}.polygons[${i}]`;
      requireField(record(polygon), field, 'Expected a polygon object.');
      requireField(ring(polygon.outer), field + '.outer', 'Expected a closed ring of coordinates.');
      requireField(Array.isArray(polygon.holes), field + '.holes', 'Expected an array of rings.');
      for (const [j, hole] of polygon.holes.entries()) {
        requireField(ring(hole), `${field}.holes[${j}]`, 'Expected a closed ring of coordinates.');
      }
    }
  });
  return (input.osmBaseAt === undefined ? { ...input, osmBaseAt } : input) as unknown as Area;
}

/** Count explicit heights, estimates from levels, and missing heights separately. */
export function buildingHeightStats(area: Area) {
  const counts = { height: 0, levels: 0, unknown: 0 };
  for (const building of area.buildings) counts[building.heightSource]++;
  const total = area.buildings.length;
  return { total, ...counts, explicitShare: total === 0 ? null : counts.height / total };
}

export function buildingHeightDescription({ total, unknown }: ReturnType<typeof buildingHeightStats>): string {
  return `${unknown} of ${total} buildings have no usable height.`;
}

const walkClasses = new Set(['footway', 'path', 'pedestrian', 'steps', 'living_street', 'residential',
  'service', 'unclassified', 'tertiary', 'tertiary_link', 'secondary', 'secondary_link',
  'primary', 'primary_link', 'track', 'road', 'bridleway']);
const publicAccess = new Set(['yes', 'designated', 'permissive', 'official']);

export function walkAllowed(tags: WalkWay['tags']): boolean {
  if (!tags.highway || ['construction', 'proposed', 'motorway', 'motorway_link', 'raceway'].includes(tags.highway)) return false;
  if (tags.indoor === 'yes' || tags.highway === 'corridor' || tags.highway === 'elevator') return false;
  if (tags.area === 'yes' && tags.highway !== 'pedestrian') return false;
  if (tags.foot && tags.foot !== 'use_sidepath') return publicAccess.has(tags.foot);
  return tags.foot !== 'use_sidepath' && (!tags.access || publicAccess.has(tags.access))
    && walkClasses.has(tags.highway);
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

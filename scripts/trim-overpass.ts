import { readFile, writeFile } from 'node:fs/promises';
import { buildingHeightStats, loadArea, osmHeight, walkAllowed } from '../src/core/area.ts';
import type { Building, Position, WalkNode, WalkWay } from '../src/core/area.ts';

interface Coordinate { lat: number; lon: number }
interface Member { type: string; role: string; ref: number; geometry?: Coordinate[] }
interface Element {
  id: number;
  type: 'way' | 'relation';
  tags?: Record<string, string>;
  geometry?: Coordinate[];
  nodes?: number[];
  members?: Member[];
}
interface OverpassResult { elements: Element[]; osm3s?: { timestamp_osm_base: string }; remark?: string }

const position = ({ lat, lon }: Coordinate): Position => [lon, lat];
const same = (a: Position, b: Position): boolean => a[0] === b[0] && a[1] === b[1];
const closed = (ring: Position[]): boolean => ring.length >= 4 && same(ring[0], ring[ring.length - 1]);
const first = (ring: Position[]): Position => ring[0];
const last = (ring: Position[]): Position => ring[ring.length - 1];

function stitch(parts: Position[][]): Position[][] {
  const pending = parts.filter((part) => part.length >= 2);
  const rings: Position[][] = [];
  while (pending.length) {
    const ring = pending.pop()!;
    while (!same(first(ring), last(ring))) {
      const nextIndex = pending.findIndex((part) => same(first(part), last(ring)) || same(last(part), last(ring)));
      if (nextIndex < 0) return [];
      const next = pending.splice(nextIndex, 1)[0];
      if (!same(first(next), last(ring))) next.reverse();
      ring.push(...next.slice(1));
    }
    if (!closed(ring)) return [];
    rings.push(ring);
  }
  return rings;
}

function contains(ring: Position[], [x, y]: Position): boolean {
  let inside = false;
  for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1];
    const [bx, by] = ring[i];
    if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) inside = !inside;
  }
  return inside;
}

const [inputPath, fetchedAt, outputPath] = process.argv.slice(2);
if (process.argv.length !== 5) throw new Error('Expected an input extract, fetch timestamp, and output file.');
const input = JSON.parse(await readFile(inputPath, 'utf8')) as OverpassResult;
if (input.remark || !input.osm3s || !Array.isArray(input.elements)) throw new Error('Expected complete Overpass JSON.');

const box = { south: 40.7480, west: -73.9925, north: 40.7588, east: -73.9783 };
const buildingElements = input.elements.filter(({ tags }) => tags?.building && tags.building !== 'no');
const buildings: Building[] = [];
const memberFootprints = new Set<number>();
const excluded = { invalidFootprints: 0, duplicateRelationMembers: 0 };
for (const element of buildingElements.filter((candidate) => candidate.type === 'relation')) {
  const members = element.members ?? [];
  const sourceRings = (role: string) => members.filter((member) => member.type === 'way'
    && (member.role === role || (role === 'outer' && member.role === '')));
  const outer = sourceRings('outer');
  const inner = sourceRings('inner');
  const outers = stitch(outer.map((member) => member.geometry?.map(position) ?? []));
  const inners = stitch(inner.map((member) => member.geometry?.map(position) ?? []));
  const polygons = outers.map((ring) => ({ outer: ring, holes: [] as Position[][] }));
  let valid = polygons.length > 0 && (inner.length === 0 || inners.length > 0)
    && [...outer, ...inner].every((member) => (member.geometry?.length ?? 0) >= 2);
  for (const ring of inners) {
    const polygon = polygons.find((candidate) => contains(candidate.outer, ring[0]));
    if (polygon) polygon.holes.push(ring);
    else valid = false;
  }
  if (!valid) {
    excluded.invalidFootprints++;
    continue;
  }
  buildings.push({ id: 'r' + element.id, polygons, ...osmHeight(element.tags ?? {}) });
  for (const member of outer) memberFootprints.add(member.ref);
}
for (const element of buildingElements.filter((candidate) => candidate.type === 'way')) {
  if (memberFootprints.has(element.id)) {
    excluded.duplicateRelationMembers++;
    continue;
  }
  const outer = element.geometry?.map(position) ?? [];
  if (!closed(outer)) {
    excluded.invalidFootprints++;
    continue;
  }
  buildings.push({ id: 'w' + element.id, polygons: [{ outer, holes: [] }], ...osmHeight(element.tags ?? {}) });
}

const keptTags = ['highway', 'foot', 'footway', 'access', 'area', 'indoor', 'sidewalk', 'sidewalk:left', 'sidewalk:right',
  'sidewalk:both', 'oneway:foot', 'tunnel', 'covered'];
const nodes = new Map<string, WalkNode>();
const ways: WalkWay[] = [];
for (const element of input.elements) {
  if (element.type !== 'way' || !element.tags || !walkAllowed(element.tags)) continue;
  if (!element.nodes || element.geometry?.length !== element.nodes.length) throw new Error('Missing way geometry.');
  const nodeIds = element.nodes.map((id, index) => {
    const key = String(id);
    if (!nodes.has(key)) nodes.set(key, { id: key, point: position(element.geometry![index]) });
    return key;
  });
  const tags = Object.fromEntries(keptTags.filter((key) => key in element.tags!).map((key) => [key, element.tags![key]]));
  ways.push({ id: 'w' + element.id, nodes: nodeIds, tags });
}

const area = loadArea({
  version: 1, source: 'openstreetmap', label: 'Midtown Manhattan, New York', timeZone: 'America/New_York', fetchedAt,
  osmBaseAt: input.osm3s.timestamp_osm_base, bbox: box, attribution: '© OpenStreetMap contributors, ODbL',
  buildings, nodes: [...nodes.values()], ways,
});
await writeFile(outputPath, JSON.stringify(area) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ ...buildingHeightStats(area), ...excluded, nodes: nodes.size, ways: ways.length }));

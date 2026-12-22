import { geo } from '../core/area.ts';
import { inBbox } from '../core/geo.ts';
import { exposureForSun } from '../core/index.ts';
import type { Network, Point } from '../core/index.ts';
import { walkingDistance } from '../core/route.ts';
import { orientPolygon } from './shadow-polygons.ts';
import type { Catalogue, Corner, Endpoint, MapData } from './state.ts';

const alphabetical = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0;

export function namedCorners(network: Network, wayNames: Readonly<Record<string, string>>): Corner[] {
  const namesByNode = new Map<string, Set<string>>();
  for (const way of network.area.ways) {
    const name = way.tags.name ?? wayNames[way.id];
    if (!name) continue;
    for (const id of way.nodes) {
      const names = namesByNode.get(id) ?? new Set<string>();
      names.add(name);
      namesByNode.set(id, names);
    }
  }
  const corners = network.area.nodes.flatMap(({ id, point }) => {
    const names = namesByNode.get(id);
    const position = geo(point);
    if (!names || names.size < 2 || !inBbox(position, network.area.bbox)) return [];
    return [{ id, label: [...names].sort(alphabetical).join(' & '), point: network.projection.project(position) }];
  });
  corners.sort((a, b) => alphabetical(a.label, b.label) || alphabetical(a.id, b.id));
  return corners.filter(({ label }, index) => label !== corners[index - 1]?.label);
}

function examplePair(network: Network, corners: readonly Corner[]): [Corner, Corner] | undefined {
  const snapshot = exposureForSun(network, { altitude: -1, azimuth: 0 });
  for (const [index, start] of corners.entries()) {
    for (const end of corners.slice(index + 1)) {
      const length = walkingDistance(snapshot, network.projection.unproject(start.point), network.projection.unproject(end.point));
      if (length !== null && length > 0) return [start, end];
    }
  }
  return undefined;
}

function examplesFor(network: Network, corners: readonly Corner[]): Catalogue['examples'] {
  const endpoint = (corner: Corner): Endpoint => ({ kind: 'corner', id: corner.id });
  const noonStart = corners.find(({ label }) => label === '6th Avenue & West 45th Street');
  const noonEnd = corners.find(({ label }) => label === 'East 36th Street & Park Avenue');
  const noon = noonStart && noonEnd ? [{
    id: 'midtown', label: 'Midtown noon', input: {
      start: endpoint(noonStart), end: endpoint(noonEnd), date: '2026-07-21', minute: 12 * 60,
    },
  }] : [];

  const pair = examplePair(network, corners);
  if (!pair) return noon;
  const [start, end] = pair;
  return [
    ...noon,
    { id: 'summer', label: 'Summer noon', input: {
      start: endpoint(start), end: endpoint(end), date: '2026-07-21', minute: 12 * 60,
    } },
    { id: 'winter', label: 'Winter evening', input: {
      start: endpoint(end), end: endpoint(start), date: '2026-01-21', minute: 18 * 60,
    } },
  ];
}

function mapFor(network: Network): MapData {
  const { area, projection, bounds } = network;
  const points = new Map(area.nodes.map(({ id, point }) => [id, projection.project(geo(point))]));
  return {
    label: area.label,
    heightCoverage: network.buildings,
    bounds,
    streets: area.ways.map(({ nodes }) => nodes.map((id) => points.get(id)!)),
    buildings: area.buildings.flatMap(({ polygons }) => polygons.map(({ outer, holes }) =>
      orientPolygon([outer, ...holes].map((ring) => ring.map((point) => projection.project(geo(point))))))),
  };
}

export function makeCatalogue(network: Network, corners: readonly Corner[]): Catalogue {
  return { map: mapFor(network), corners, examples: examplesFor(network, corners) };
}

export function endpointPoint(corners: readonly Corner[], endpoint: Endpoint): Point | undefined {
  return endpoint.kind === 'map' ? endpoint.point : corners.find(({ id }) => id === endpoint.id)?.point;
}

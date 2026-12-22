import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { buildNetwork, compareRoutes, exposureForSun, loadArea } from '../src/core/index.ts';
import type { Area, Network } from '../src/core/index.ts';
import { area, boxRing, building, coordinate, way } from './fixtures.ts';

const known = building('known', boxRing(280, 280, 290, 290), 12);
const unknown = building('unknown', boxRing(300, 300, 310, 310), null);
const overhead = { altitude: 90, azimuth: 180 };
const street = { highway: 'residential', sidewalk: 'both' };
const basic = area({ a: [0, 0], b: [200, 0] }, [way('street', ['a', 'b'], { highway: 'residential' })], [known]);
function compare(data: Area, from: readonly [number, number], to: readonly [number, number], maxSnapM = 50) {
  return compareRoutes(exposureForSun(buildNetwork(data), overhead), coordinate(from), coordinate(to), { maxSnapM });
}
function route(data: Area, from: readonly [number, number], to: readonly [number, number], maxSnapM = 50) {
  const result = compare(data, from, to, maxSnapM);
  expect(result.status).toBe('ok');
  if (result.status !== 'ok') throw new Error(result.reason);
  return result;
}
const cli = (...args: string[]) => spawnSync(process.execPath,
  ['--disable-warning=ExperimentalWarning', '--experimental-strip-types', 'src/cli.ts', ...args], { encoding: 'utf8' });
const endpoints = ['--from', Object.values(coordinate([0, 0])).join(','),
  '--to', Object.values(coordinate([200, 0])).join(',')];
const instant = '2026-08-01T13:00:00Z';
function withArea(data: unknown, run: (path: string) => void) {
  const directory = mkdtempSync(join(tmpdir(), 'walking-shade-test-'));
  const path = join(directory, 'area.json');
  try {
    if (data !== undefined) writeFileSync(path, typeof data === 'string' ? data : JSON.stringify(data));
    run(path);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

it('01 refuses a comparison with only unknown heights and reports the coverage in core and CLI', () => {
  const data = { ...basic, buildings: [unknown] };
  expect(compare(data, [0, 0], [200, 0])).toMatchObject({
    status: 'no-comparison', reason: 'no-known-heights', buildings: { unknown: 1, total: 1 },
  });
  expect(compare({ ...data, buildings: [] }, [0, 0], [200, 0])).toMatchObject({ reason: 'no-known-heights' });
  withArea(data, (path) => {
    const run = cli('route', ...endpoints, '--utc', instant, '--area', path);
    expect(run.status).toBe(3);
    expect(run.stdout).toMatch(/cannot compare.*no usable heights/i);
    expect(run.stdout).toMatch(/1 of 1 buildings.*no usable height/i);
  });
  const result = route({ ...basic, buildings: [known, unknown] }, [0, 0], [200, 0]);
  expect(result).toMatchObject({ buildings: { unknown: 1, total: 2 }, message: expect.stringMatching(/among buildings with known heights/i) });
});

it('02 accepts a numeric UTC offset and identifies the instant, local time and solar direction', () => {
  withArea({ ...basic, timeZone: 'America/New_York' }, (path) => {
    const args = ['route', ...endpoints, '--utc', '2026-08-01T09:00:00-04:00', '--area', path];
    const json = cli(...args, '--json');
    expect(json.status).toBe(0);
    expect(JSON.parse(json.stdout)).toMatchObject({
      utc: '2026-08-01T13:00:00.000Z', local: expect.stringMatching(/2026-08-01.*09:00.*America\/New_York/),
      solar: { altitude: expect.any(Number), azimuth: expect.any(Number) }, compass: 'E',
    });
    expect(cli(...args).stdout).toMatch(/altitude.*azimuth.*\bE\b/i);
  });
  expect(cli('route', ...endpoints, '--utc', '2026-02-30T09:00:00-04:00').status).toBe(2);
});

it('03 joins a 200 m straight split on the physical side even when a way is reversed', () => {
  const nodes = { a: [0, 0], b: [100, 0], c: [200, 0] } as const;
  const split = area(nodes, [way('west', ['a', 'b'], street), way('east', ['c', 'b'], street)], [known]);
  expect(route(split, [0, 4], [200, 4]).shortest.lengthM).toBeCloseTo(200, 7);
});

function brutePaths(network: Network, from: number, to: number, seen = new Set<number>()): number[] {
  if (from === to) return [0];
  const visited = new Set([...seen, from]);
  return network.outgoing[from].flatMap((arc) => visited.has(arc.to) ? []
    : brutePaths(network, arc.to, to, visited).map((length) => arc.edge.lengthM + length));
}

it('03 preserves all routes when splitting at either bend or junction and matches exhaustive paths', () => {
  const nodes = { a: [0, 0], b: [30, 0], c: [60, 0], d: [60, 30], spur: [20, -30] } as const;
  const line = ['a', 'b', 'c', 'd'];
  const spur = way('spur', ['b', 'spur']);
  const networks = [0, 1, 2].map((cut) => buildNetwork(area(nodes, cut === 0
    ? [way('main', line, street), spur]
    : [way('first', line.slice(0, cut + 1), street), way('last', line.slice(cut), street), spur], [known])));
  let checked = 0;
  const allLengths = networks.map((network) => {
    const snapshot = exposureForSun(network, overhead);
    return network.nodes.flatMap((from, i) => network.nodes.map((to, j) => {
      const result = compareRoutes(snapshot, network.projection.unproject(from), network.projection.unproject(to), { maxSnapM: 0 });
      const exact = Math.min(...brutePaths(network, i, j));
      checked++;
      expect(result.status === 'ok' ? result.shortest.lengthM : Infinity).toBeCloseTo(exact, 6);
      return [from.x, from.y, to.x, to.y, exact].map((num) => num.toFixed(6)).join(',');
    })).sort();
  });
  expect(checked).toBe(363);
  expect(allLengths[1]).toEqual(allLengths[0]);
  expect(allLengths[2]).toEqual(allLengths[0]);
  const crossing = compareRoutes(exposureForSun(networks[0], overhead), coordinate([30, 4]), coordinate([30, -4]), { maxSnapM: 0 });
  expect(crossing).toMatchObject({ status: 'ok', shortest: { lengthM: expect.closeTo(8, 6) } });
  const corner = compareRoutes(exposureForSun(networks[0], overhead), coordinate([56, 4]), coordinate([64, -4]), { maxSnapM: 0 });
  expect(corner).toMatchObject({ status: 'ok', shortest: { lengthM: expect.closeTo(Math.hypot(8, 8), 6) } });
});

it('04 keeps both modeled sidewalks outside the buildings on a 6 m street', () => {
  const walls = [-1, 1].map((side) => building('wall' + side, boxRing(-5, side === 1 ? 3 : -20, 205, side === 1 ? 20 : -3), 12));
  const data = area({ a: [0, 0], b: [200, 0] }, [way('street', ['a', 'b'], street)], walls);
  const result = route(data, [0, 0], [200, 0]);
  expect(result.shortest.lengthM).toBeCloseTo(200, 7);
  expect(result.shortest.sunM).toBeCloseTo(200, 7);
  const { projection } = buildNetwork(data);
  expect(result.shortest.geometry.every((point) => Math.abs(projection.project(point).y) < 3)).toBe(true);
  const withUnknownWalls = { ...data, buildings: [known, ...walls.map((wall) => ({
    ...wall, heightM: null, heightSource: 'unknown' as const,
  }))] };
  expect(route(withUnknownWalls, [0, 0], [200, 0]).shortest.insideFootprintM).toBe(0);
});

it('04 keeps sidewalk clearance independent of the order of split ways', () => {
  const nodes = { a: [0, 0], b: [20, 0], c: [40, 0] } as const;
  const obstacles = [
    building('west', boxRing(-1, 3.5, 3, 5), 12),
    building('east', boxRing(20.1, 3.5, 23, 5), 12),
  ];
  const whole = area(nodes, [way('street', ['a', 'b', 'c'], street)], obstacles);
  const split = area(nodes, [way('east', ['b', 'c'], street), way('west', ['a', 'b'], street)], obstacles);
  const original = route(whole, [0, 4], [40, 4]).shortest.lengthM;
  expect(original).toBeCloseTo(40, 7);
  expect(route(split, [0, 4], [40, 4]).shortest.lengthM).toBeCloseTo(original, 7);
});

it('05 snaps beyond the 20 m isolated path to a connected street and discloses the distance', () => {
  const data = area({ a: [0, 8], b: [200, 8], c: [0, 0], d: [20, 0] },
    [way('isolated', ['c', 'd']), way('through', ['a', 'b'])], [known]);
  const result = route(data, [0, 0], [200, 8]);
  expect(result.start.offsetM).toBeCloseTo(8, 7);
  expect(result.shortest.lengthM).toBeCloseTo(200, 7);
  withArea(data, (path) => {
    const to = coordinate([200, 8]);
    const run = cli('route', ...endpoints.slice(0, 2), '--to', `${to.lat},${to.lon}`, '--utc', instant, '--area', path);
    expect(run.status).toBe(0);
    expect(run.stdout).toMatch(/snap offsets of 8\.0 m at the start/i);
  });
});

it('06 reports exact footprint overlaps including unverified cover on partial edge traversals', () => {
  const buildings = [building('wall', boxRing(5, -5, 15, 5), 9), building('overlap', boxRing(12, -5, 17, 5), null)];
  const data = area({ a: [0, 0], b: [20, 0], c: [20, 2] },
    [way('open', ['a', 'b']), way('passage', ['b', 'c'], { tunnel: 'building_passage' })], buildings);
  const result = route(data, [10, 0], [20, 0]);
  expect(result.shortest).toMatchObject({ insideFootprintM: expect.closeTo(7, 6), unverifiedFootprintM: expect.closeTo(7, 6) });
  expect(result.warnings.join(' ')).toMatch(/footprint.*(unverified|unknown|unconfirmed)/i);
  const covered = { ...data, ways: [way('passage', ['a', 'b'], { tunnel: 'building_passage' })] };
  expect(route(covered, [10, 0], [20, 0]).shortest).toMatchObject({ insideFootprintM: expect.closeTo(7, 6), unverifiedFootprintM: 0 });
});

it.each([
  [undefined, /file not found/i], ['{', /not json/i],
  [{ ...basic, ways: [way('bad', ['a', 'unlisted'])] }, /ways\[0\]\.nodes\[1\]/],
])('07 names the load failure (%s)', (data, message) => {
  withArea(data, (path) => {
    const run = cli('stats', '--area', path, '--json');
    expect(run.status).toBe(1);
    expect(JSON.parse(run.stdout).message).toMatch(message);
  });
});

it('07 treats an omitted osmBaseAt key as null', () => {
  const { osmBaseAt: _omitted, ...data } = basic;
  expect(loadArea(data).osmBaseAt).toBeNull();
});

it('08 routes along the boundary of a pedestrian area and identifies the interior limit', () => {
  const data = area({ a: [0, 0], b: [20, 0], c: [20, 20], d: [0, 20] },
    [way('plaza', ['a', 'b', 'c', 'd', 'a'], { highway: 'pedestrian', area: 'yes' })], [known]);
  const result = route(data, [0, 0], [20, 20]);
  expect(result.shortest.lengthM).toBeCloseTo(40, 7);
  expect(result.warnings.join(' ')).toMatch(/pedestrian area interiors are not modeled/i);
});

it('09 accepts JSON before the command and an equals sign in --from', () => {
  expect(cli('--json', 'stats').status).toBe(0);
  const run = cli('--json', 'route', '--from=40.7535,-73.9882', '--to=40.7559,-73.9834', '--utc=' + instant);
  expect(run.status).toBe(0);
  expect(JSON.parse(run.stdout).status).toBe('ok');
});

it('10 discloses road centreline metres without changing traversed geometry', () => {
  const result = route(basic, [5, 0], [195, 0]);
  expect(result.shortest).toMatchObject({ lengthM: expect.closeTo(190, 6), centrelineM: expect.closeTo(190, 6) });
  expect(route({ ...basic, ways: [way('mapped', ['a', 'b'], { footway: 'sidewalk' })] }, [5, 0], [195, 0])
    .shortest).toMatchObject({ centrelineM: 0 });
});

it('11 identifies the field when buildNetwork receives an unvalidated area', () => {
  expect(() => buildNetwork({} as Area)).toThrow(/version/i);
  expect(() => buildNetwork({ ...basic, ways: [way('bad', ['a', 'absent'])] })).toThrow(/ways\[0\]\.nodes\[1\]/);
});

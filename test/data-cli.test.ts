import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { osmHeight } from '../src/core/area.ts';
import { buildingHeightStats, loadArea } from '../src/core/index.ts';
import { area, way } from './fixtures.ts';

describe('area loader', () => {
  it('loads the attributed extract with height coverage broken out by provenance', () => {
    const data = loadArea(JSON.parse(readFileSync(new URL('../data/area.json', import.meta.url), 'utf8')));
    expect(data.attribution).toBe('© OpenStreetMap contributors, ODbL');
    const stats = buildingHeightStats(data);
    expect(stats.height + stats.levels + stats.unknown).toBe(stats.total);
    expect(stats.explicitShare).toBe(stats.height / stats.total);
    expect(stats.explicitShare).toBeGreaterThan(0.8);
    expect(stats.unknown).toBeGreaterThan(0);
  });

  it('parses tagged units, estimates from levels, and keeps unknown heights unknown', () => {
    expect(osmHeight({ height: '12.5 m', 'building:levels': '4' })).toEqual({ heightM: 12.5, heightSource: 'height' });
    expect(osmHeight({ height: '10 ft' })).toEqual({ heightM: 3.048, heightSource: 'height' });
    expect(osmHeight({ height: 'none', 'building:levels': '3' }).heightM).toBeCloseTo(9.6, 9);
    expect(osmHeight({ height: '12;20', 'building:levels': '0' })).toEqual({ heightM: null, heightSource: 'unknown' });
  });

  it('rejects dangling graph references and duplicate feature IDs', () => {
    expect(() => loadArea(area({ a: [0, 0] }, [way('missing', ['a', 'b'])]))).toThrow(TypeError);
    const valid = area({ a: [0, 0], b: [1, 0] }, [way('path', ['a', 'b'])]);
    expect(() => loadArea({ ...valid, ways: [...valid.ways, ...valid.ways] })).toThrow(TypeError);
  });
});

function cli(...args: string[]) {
  const run = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--experimental-strip-types',
    'src/cli.ts', ...args, '--json'], { encoding: 'utf8' });
  expect(run.stderr).toBe('');
  return { code: run.status, value: JSON.parse(run.stdout) };
}

describe('CLI JSON and exit statuses', () => {
  it('returns height coverage and a walking route in valid JSON', () => {
    const stats = cli('stats');
    expect(stats).toMatchObject({ code: 0, value: { status: 'ok', buildings: { height: 1013 } } });
    const route = cli('route', '--from', '40.7535,-73.9882', '--to', '40.7559,-73.9834', '--utc', '2026-07-21T16:00Z');
    expect(route).toMatchObject({ code: 0, value: { status: 'ok', source: 'openstreetmap', daylight: 'day' } });
    expect(route.value.shortest.lengthM).toBeGreaterThan(0);
  });

  it('returns distinct error codes for data, usage and endpoints beyond the extract', () => {
    expect(cli('stats', '--area', 'missing-area.json')).toMatchObject({ code: 1, value: { status: 'error', kind: 'data' } });
    expect(cli('route', '--from', 'bad')).toMatchObject({ code: 2, value: { status: 'error', kind: 'usage' } });
    expect(cli('route', '--from', '0,0', '--to', '40.7559,-73.9834', '--utc', '2026-07-21T16:00Z'))
      .toMatchObject({ code: 3, value: { status: 'no-route', reason: 'start-outside' } });
  });
});

import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import type { WorkerReply, WorkerRequest } from '../src/app/protocol.ts';
import { endpointPoint } from '../src/app/catalogue.ts';
import { buildNetwork, compareRoutes, exposureForSun, sun } from '../src/core/index.ts';
import { area, boxRing, building, way } from './fixtures.ts';

const input = vi.hoisted(() => ({ area: '', names: '{"wayNames":{}}' }));
vi.mock('../data/area.json?raw', () => ({ get default() { return input.area; } }));
vi.mock('../data/street-names.json?raw', () => ({ get default() { return input.names; } }));

afterEach(() => vi.unstubAllGlobals());

async function worker() {
  const replies: WorkerReply[] = [];
  vi.resetModules();
  vi.stubGlobal('postMessage', (reply: WorkerReply) => replies.push(reply));
  vi.stubGlobal('onmessage', null);
  await import('../src/app/worker.ts');
  const receive = (globalThis as unknown as { onmessage: (event: { data: WorkerRequest }) => void }).onmessage;
  return (data: WorkerRequest) => {
    receive({ data });
    return replies.at(-1);
  };
}

it('prepares a map with no named corners and reports missing height coverage and the solar context', async () => {
  const data = area({ a: [0, 0], b: [200, 0] }, [way('road', ['a', 'b'])],
    [building('wall', boxRing(20, 20, 30, 30), null)]);
  input.area = JSON.stringify({ ...data, timeZone: 'America/New_York' });
  const run = await worker();
  expect(run({ id: 1, type: 'initialize' })).toMatchObject({
    type: 'catalogue', catalogue: { examples: [], map: { heightCoverage: { unknown: 1, total: 1 } } },
  });
  const outcome = run({ id: 2, type: 'calculate', includeScene: true, input: {
    date: '2026-08-01', minute: 540, start: { kind: 'map', point: { x: 0, y: 0 } },
    end: { kind: 'map', point: { x: 200, y: 0 } },
  } });
  expect(outcome).toMatchObject({
    type: 'outcome', scene: { utc: '2026-08-01T13:00:00.000Z', local: expect.stringContaining('2026-08-01 09:00:00'),
      sun: { altitude: expect.any(Number), azimuth: expect.any(Number) }, compass: 'E' },
    outcome: { status: 'no-finding', reason: 'no-known-heights', comparison: null },
  });
});

it.each([
  ['{', /not JSON/],
  [JSON.stringify({ version: 1, source: 'unknown' }), /area field source/],
])('reports the bundled map preparation error for %s', async (data, detail) => {
  input.area = data;
  const run = await worker();
  expect(run({ id: 1, type: 'initialize' })).toMatchObject({ type: 'error', reason: 'data-failed', detail: expect.stringMatching(detail) });
});

it('calculates the first Midtown noon example with the same figures as the engine', async () => {
  input.area = readFileSync(new URL('../data/area.json', import.meta.url), 'utf8');
  input.names = readFileSync(new URL('../data/street-names.json', import.meta.url), 'utf8');
  const run = await worker();
  const catalogueReply = run({ id: 1, type: 'initialize' });
  if (catalogueReply?.type !== 'catalogue') throw new Error('Expected the bundled catalogue');
  const { catalogue } = catalogueReply;
  const example = catalogue.examples[0].input;
  expect(catalogue.examples.map(({ id }) => id)).toEqual(['midtown', 'summer', 'winter']);
  expect(example).toMatchObject({ date: '2026-07-21', minute: 720 });
  expect(catalogue.corners.find(({ id }) => example.start?.kind === 'corner' && id === example.start.id)?.label)
    .toBe('6th Avenue & West 45th Street');
  expect(catalogue.corners.find(({ id }) => example.end?.kind === 'corner' && id === example.end.id)?.label)
    .toBe('East 36th Street & Park Avenue');

  const network = buildNetwork(JSON.parse(input.area));
  const { lat, lon } = network.projection.origin;
  const instant = new Date('2026-07-21T16:00:00.000Z');
  const snapshot = exposureForSun(network, sun(lat, lon, instant), instant);
  const engine = compareRoutes(snapshot,
    network.projection.unproject(endpointPoint(catalogue.corners, example.start!)!),
    network.projection.unproject(endpointPoint(catalogue.corners, example.end!)!));
  if (engine.status !== 'ok') throw new Error('Expected a route comparison');

  const reply = run({ id: 2, type: 'calculate', includeScene: true, input: example });
  if (reply?.type !== 'outcome' || reply.outcome.status !== 'result') throw new Error('Expected an alternative');
  const { comparison } = reply.outcome;
  expect(comparison.alternatives.length).toBeGreaterThan(0);
  const figures = ({ lengthM, sunM }: { lengthM: number; sunM: number }) => ({ lengthM, sunM });
  expect([comparison.shortest, ...comparison.alternatives].map(figures))
    .toEqual([engine.shortest, ...engine.alternatives].map(figures));
});

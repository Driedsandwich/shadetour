import { afterEach, expect, it, vi } from 'vitest';
import type { WorkerReply, WorkerRequest } from '../src/app/protocol.ts';
import { area, boxRing, building, way } from './fixtures.ts';

const input = vi.hoisted(() => ({ area: '' }));
vi.mock('../data/area.json?raw', () => ({ get default() { return input.area; } }));
vi.mock('../data/street-names.json?raw', () => ({ default: '{"wayNames":{}}' }));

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

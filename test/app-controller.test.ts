import { describe, expect, it } from 'vitest';
import { createController } from '../src/app/controller.ts';
import type { AppWorker, WorkerReply, WorkerRequest } from '../src/app/protocol.ts';
import { errorMessages, noFindingMessages, unsupportedMessages } from '../src/app/state.ts';
import type { AppRoute, AppState, Catalogue, RouteInput, Scene } from '../src/app/state.ts';

const input: RouteInput = {
  start: { kind: 'corner', id: 'a' }, end: { kind: 'corner', id: 'b' }, date: '2026-07-21', minute: 720,
};
const catalogue: Catalogue = {
  map: { label: 'Test area', heightCoverage: { total: 2, height: 1, levels: 0, unknown: 1, explicitShare: 0.5 }, bounds: { minX: 0, minY: 0, maxX: 50, maxY: 50 }, streets: [], buildings: [] },
  corners: [{ id: 'a', label: 'First & Main', point: { x: 0, y: 0 } },
    { id: 'b', label: 'Second & Main', point: { x: 50, y: 0 } }],
  examples: [{ id: 'test', label: 'Test example', input }],
};
const scene: Scene = {
  utc: '2026-07-21T16:00:00.000Z', local: '2026-07-21 12:00:00 GMT-04:00 (America/New_York)',
  timeZone: 'America/New_York', compass: 'E', sun: { azimuth: 90, altitude: 50 }, daylight: 'day', shadows: [], shadowMs: 1,
};
const route: AppRoute = { lengthM: 50, minutes: 50 / 78, sunM: 50, centrelineM: 30, insideFootprintM: 5, unverifiedFootprintM: 3, geometry: [],
  pieces: [{ startM: 0, endM: 50, inSun: true }] };
const outcome = { status: 'result', message: 'Found routes with less direct sun.',
  comparison: { shortest: route, alternatives: [], warnings: ['Modeled direct sun.'] } } as const;

class FakeWorker implements AppWorker {
  onmessage: AppWorker['onmessage'] = null;
  onerror: AppWorker['onerror'] = null;
  onmessageerror: AppWorker['onmessageerror'] = null;
  requests: WorkerRequest[] = [];
  terminated = false;

  postMessage(request: WorkerRequest): void {
    this.requests.push(request);
  }

  terminate(): void {
    this.terminated = true;
  }

  reply(reply: WorkerReply): void {
    this.onmessage?.({ data: reply } as MessageEvent<WorkerReply>);
  }

  finish(id = this.last.id): void {
    this.reply({ id, type: 'outcome', outcome, scene, computeMs: 3 });
  }

  get last(): WorkerRequest {
    return this.requests.at(-1)!;
  }
}

function setup() {
  const workers: FakeWorker[] = [];
  const controller = createController(() => {
    const worker = new FakeWorker();
    workers.push(worker);
    return worker;
  });
  return { ...controller, workers };
}

function opened() {
  const app = setup();
  app.dispatch({ type: 'initialize' });
  const worker = app.workers[0];
  worker.reply({ id: worker.last.id, type: 'catalogue', catalogue });
  return { ...app, worker };
}

describe('app controller', () => {
  it('starts empty, publishes progress, and calculates the default example without a second action', () => {
    const app = setup();
    const states: AppState[] = [];
    const unsubscribe = app.subscribe((state) => states.push(state));
    app.dispatch({ type: 'initialize' });
    const worker = app.workers[0];
    expect(app.getState().showShadows).toBe(true);
    expect(states.map(({ status }) => status)).toEqual(['empty', 'working']);
    expect(worker.last.type).toBe('initialize');
    worker.reply({ id: worker.last.id, type: 'catalogue', catalogue });
    expect(worker.last).toMatchObject({ type: 'calculate', input });
    worker.reply({ id: worker.last.id, type: 'progress', progress: 'exposure' });
    expect(app.getState()).toMatchObject({ status: 'working', progress: 'exposure' });
    worker.finish();
    expect(app.getState()).toMatchObject({ status: 'result', computeMs: 3, scene, input, catalogue, comparison: outcome.comparison });
    expect(JSON.parse(JSON.stringify(app.getState()))).toEqual(app.getState());
    const count = states.length;
    unsubscribe();
    app.dispatch({ type: 'clear' });
    expect(states).toHaveLength(count);
    expect(app.getState()).toMatchObject({ status: 'empty', input: { start: null, end: null }, scene });
  });

  it('terminates an explicitly cancelled worker, ignores its replies, and can retry', () => {
    const app = opened();
    app.dispatch({ type: 'cancel' });
    expect(app.worker.terminated).toBe(true);
    expect(app.getState()).toMatchObject({ status: 'empty', message: /Compare routes/ });
    app.worker.finish();
    expect(app.getState().status).toBe('empty');
    app.dispatch({ type: 'compare' });
    app.workers[1].finish();
    expect(app.getState().status).toBe('result');
  });

  it('supersedes in-flight work, ignoring late progress, results and errors', () => {
    const app = opened();
    const cancelled = app.worker.last.id;
    app.dispatch({ type: 'set-time', minute: 735 });
    const current = app.workers[1];
    expect(app.worker.terminated).toBe(true);
    expect(current.last).toMatchObject({ type: 'calculate', input: { minute: 735 } });
    app.worker.reply({ id: cancelled, type: 'progress', progress: 'routes' });
    app.worker.finish(cancelled);
    expect(app.getState()).toMatchObject({ status: 'working', progress: 'shadows', scene: null });
    current.reply({ id: current.last.id, type: 'outcome', outcome, scene: null, computeMs: 2 });
    app.worker.reply({ id: cancelled, type: 'error', reason: 'calculation-failed' });
    app.worker.finish(cancelled);
    expect(app.getState()).toMatchObject({ status: 'result', input: { minute: 735 }, scene: null, computeMs: 2 });
  });

  it('ignores older IDs on a reused worker and clears the old scene when time changes', () => {
    const app = opened();
    const previous = app.worker.last.id;
    app.worker.finish();
    app.dispatch({ type: 'set-time', minute: 735 });
    expect(app.workers).toHaveLength(1);
    expect(app.getState()).toMatchObject({ status: 'working', scene: null });
    app.worker.finish(previous);
    expect(app.getState()).toMatchObject({ status: 'working', scene: null });
  });

  it('can load an example or replace its endpoints through typed map actions', () => {
    const app = opened();
    app.worker.finish();
    app.dispatch({ type: 'set-map-target', role: 'end' });
    app.dispatch({ type: 'pick-map-point', point: { x: 1, y: 2 } });
    expect(app.worker.last).toMatchObject({ type: 'calculate', includeScene: false,
      input: { end: { kind: 'map', point: { x: 1, y: 2 } } } });
    app.dispatch({ type: 'load-example', id: 'test' });
    expect(app.workers[1].last).toMatchObject({ type: 'calculate', input });
  });

  it('keeps malformed numeric actions out of the serialisable state', () => {
    const app = opened();
    app.dispatch({ type: 'pick-map-point', point: { x: NaN, y: Infinity } });
    expect(app.getState()).toMatchObject({ status: 'unsupported-input', reason: 'start-invalid', input });
    app.dispatch({ type: 'set-time', minute: Infinity });
    expect(app.getState()).toMatchObject({ status: 'unsupported-input', reason: 'time', input });
    expect(JSON.parse(JSON.stringify(app.getState()))).toEqual(app.getState());
  });

  it('handles an unknown example with an instruction and no stale result', () => {
    const app = opened();
    app.worker.finish();
    app.dispatch({ type: 'load-example', id: 'missing' });
    expect(app.getState()).toMatchObject({ status: 'unsupported-input', reason: 'example', message: /Choose an example/ });
    expect(app.getState()).not.toHaveProperty('comparison');
  });

  for (const [reason, message] of Object.entries(unsupportedMessages) as
    [keyof typeof unsupportedMessages, string][]) {
    if (reason === 'example') continue;
    it('publishes unsupported input for ' + reason, () => {
      const app = opened();
      app.worker.finish();
      app.dispatch({ type: 'compare' });
      app.worker.reply({ id: app.worker.last.id, type: 'outcome',
        outcome: { status: 'unsupported-input', reason, message }, scene: null, computeMs: 1 });
      expect(app.getState()).toMatchObject({ status: 'unsupported-input', reason, message });
      expect(app.getState()).not.toHaveProperty('comparison');
    });
  }

  for (const [reason, message] of Object.entries(noFindingMessages) as [keyof typeof noFindingMessages, string][]) {
    it('publishes no finding for ' + reason, () => {
      const app = opened();
      const comparison = reason === 'disconnected' || reason === 'no-known-heights' ? null : outcome.comparison;
      app.worker.reply({ id: app.worker.last.id, type: 'outcome',
        outcome: { status: 'no-finding', reason, message, comparison }, scene, computeMs: 3 });
      expect(app.getState()).toMatchObject({ status: 'no-finding', reason, message, comparison, scene });
    });
  }

  it('reports worker startup failure with a recovery instruction', () => {
    const app = createController(() => { throw new Error('Blocked worker'); });
    app.dispatch({ type: 'initialize' });
    expect(app.getState()).toMatchObject({ status: 'error', reason: 'worker-unavailable', message: /Try again/ });
  });

  it('reports a worker crash and can recover with a replacement', () => {
    const app = opened();
    app.worker.onerror?.({ preventDefault() {} } as ErrorEvent);
    expect(app.worker.terminated).toBe(true);
    expect(app.getState()).toMatchObject({ status: 'error', reason: 'worker-failed', message: /Try again/ });
    app.dispatch({ type: 'compare' });
    app.workers[1].finish();
    expect(app.getState().status).toBe('result');
  });

  it('reports a worker message delivery failure', () => {
    const app = opened();
    app.worker.onmessageerror?.({} as MessageEvent);
    expect(app.getState()).toMatchObject({ status: 'error', reason: 'worker-failed', message: /Try again/ });
  });

  it('reports a request that cannot be sent to the worker', () => {
    const worker = new FakeWorker();
    worker.postMessage = () => { throw new Error('Cannot send'); };
    const app = createController(() => worker);
    app.dispatch({ type: 'initialize' });
    expect(app.getState()).toMatchObject({ status: 'error', reason: 'worker-failed' });
  });

  for (const reason of ['data-failed', 'calculation-failed'] as const) {
    it('reports ' + reason + ' with a recovery instruction', () => {
      const app = opened();
      app.worker.reply({ id: app.worker.last.id, type: 'error', reason });
      expect(app.worker.terminated).toBe(true);
      expect(app.getState()).toMatchObject({ status: 'error', reason, message: errorMessages[reason] });
      expect(app.getState().message).toMatch(/try again/i);
    });
  }
});

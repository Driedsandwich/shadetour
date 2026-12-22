import type { AppWorker, WorkerReply, WorkerRequest } from './protocol.ts';
import { errorMessages, progressMessages, unsupportedMessages } from './state.ts';
import type { AppAction, AppState, Endpoint, EndpointRole, ErrorReason, RouteInput, UnsupportedReason } from './state.ts';

export type { AppAction, AppState } from './state.ts';

const emptyMessage = 'Choose a start and end to compare routes.';
const initialInput: RouteInput = { start: null, end: null, date: '', minute: 12 * 60 };

export interface AppController {
  getState(): AppState;
  subscribe(listener: (state: AppState) => void): () => void;
  dispatch(action: AppAction): void;
}

export function createController(makeWorker: () => AppWorker): AppController {
  let state: AppState = {
    input: initialInput, catalogue: null, mapTarget: 'start', showShadows: false,
    scene: null, computeMs: null, status: 'empty', message: emptyMessage,
  };
  let worker: AppWorker | null = null;
  let active: number | null = null;
  let sequence = 0;
  const listeners = new Set<(state: AppState) => void>();

  function publish(next: AppState): void {
    state = next;
    for (const listener of listeners) {
      if (state !== next) break;
      listener(next);
    }
  }

  // Keep the common state without carrying fields from the previous outcome.
  function common() {
    const { input, catalogue, mapTarget, showShadows, scene, computeMs } = state;
    return { input, catalogue, mapTarget, showShadows, scene, computeMs };
  }

  function stopWorker(): void {
    const previous = worker;
    worker = null;
    active = null;
    previous?.terminate();
  }

  function fail(reason: ErrorReason, detail?: string): void {
    stopWorker();
    publish({ ...common(), status: 'error', reason, message: detail ? errorMessages[reason] + ' ' + detail : errorMessages[reason] });
  }

  function receive(source: AppWorker, reply: WorkerReply): void {
    if (source !== worker || reply.id !== active) return;
    if (reply.type === 'progress') {
      publish({ ...common(), status: 'working', progress: reply.progress, message: progressMessages[reply.progress] });
      return;
    }
    active = null;
    switch (reply.type) {
      case 'catalogue':
        calculate(reply.catalogue.examples[0]?.input ?? {
          ...initialInput, date: new Date().toISOString().slice(0, 10),
        }, reply.catalogue);
        break;
      case 'outcome':
        publish({ ...common(), ...reply.outcome, scene: reply.scene ?? state.scene, computeMs: reply.computeMs });
        break;
      case 'error':
        fail(reply.reason, reply.detail);
        break;
    }
  }

  function run(request: WorkerRequest, next: AppState): void {
    if (active !== null) stopWorker();
    active = request.id;
    publish(next);
    if (active !== request.id) return;

    if (!worker) {
      try {
        const source = makeWorker();
        source.onmessage = ({ data }) => receive(source, data);
        const onFailure = () => {
          if (source !== worker) return;
          if (active === null) stopWorker();
          else fail('worker-failed');
        };
        source.onerror = (event) => {
          event.preventDefault();
          onFailure();
        };
        source.onmessageerror = onFailure;
        worker = source;
      } catch {
        fail('worker-unavailable');
        return;
      }
    }
    try {
      worker.postMessage(request);
    } catch {
      fail('worker-failed');
    }
  }

  function initialize(): void {
    if (state.catalogue || active !== null) return;
    run({ id: ++sequence, type: 'initialize' }, {
      ...common(), status: 'working', progress: 'map', message: progressMessages.map,
    });
  }

  function calculate(input: RouteInput, catalogue = state.catalogue): void {
    if (!catalogue) {
      initialize();
      return;
    }
    const sameTime = state.input.date === input.date && state.input.minute === input.minute;
    const scene = sameTime ? state.scene : null;
    const progress = scene ? 'routes' : 'shadows';
    run({ id: ++sequence, type: 'calculate', input, includeScene: !scene }, {
      ...common(), input, catalogue, scene, computeMs: null,
      status: 'working', progress, message: progressMessages[progress],
    });
  }

  function reject(reason: UnsupportedReason): void {
    if (active !== null) stopWorker();
    publish({ ...common(), status: 'unsupported-input', reason,
      message: unsupportedMessages[reason], computeMs: null });
  }

  function setEndpoint(role: EndpointRole, endpoint: Endpoint | null): void {
    if (endpoint?.kind === 'map' && ![endpoint.point.x, endpoint.point.y].every(Number.isFinite)) {
      reject(role === 'start' ? 'start-invalid' : 'end-invalid');
      return;
    }
    calculate({ ...state.input, [role]: endpoint });
  }

  function dispatch(action: AppAction): void {
    switch (action.type) {
      case 'initialize': initialize(); break;
      case 'compare': calculate(state.input); break;
      case 'cancel':
        if (active === null) break;
        stopWorker();
        publish({ ...common(), status: 'empty', computeMs: null,
          message: 'Calculation cancelled. Choose Compare routes to try again.' });
        break;
      case 'clear':
        if (!state.catalogue) break;
        if (active !== null) stopWorker();
        publish({ ...common(), input: { ...state.input, start: null, end: null }, status: 'empty',
          computeMs: null, message: emptyMessage });
        break;
      case 'load-example': {
        const example = state.catalogue?.examples.find(({ id }) => id === action.id);
        if (example) calculate(example.input);
        else reject('example');
        break;
      }
      case 'set-endpoint': setEndpoint(action.role, action.endpoint); break;
      case 'pick-map-point': setEndpoint(state.mapTarget, { kind: 'map', point: action.point }); break;
      case 'set-date': calculate({ ...state.input, date: action.date }); break;
      case 'set-time':
        if (Number.isFinite(action.minute)) calculate({ ...state.input, minute: action.minute });
        else reject('time');
        break;
      case 'set-map-target': publish({ ...state, mapTarget: action.role }); break;
      case 'show-shadows': publish({ ...state, showShadows: action.show }); break;
    }
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      listener(state);
      return () => { listeners.delete(listener); };
    },
    dispatch,
  };
}

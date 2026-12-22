import areaJSON from '../../data/area.json?raw';
import namesJSON from '../../data/street-names.json?raw';
import { endpointPoint, makeCatalogue, namedCorners } from './catalogue.ts';
import { buildNetwork, compareRoutes, exposureForSun, solarContext, solarDateSupported, sun } from '../core/index.ts';
import { validPoint } from '../core/geo.ts';
import type { Caster, ExposureSnapshot } from '../core/index.ts';
import { appRoute } from './route-pieces.ts';
import { orientPolygon, shadowPolygons } from './shadow-polygons.ts';
import { noFindingMessages, unsupportedMessages } from './state.ts';
import type { CalculationOutcome, Comparison, NoFindingReason, Scene, UnsupportedReason } from './state.ts';
import type { WorkerReply, WorkerRequest } from './protocol.ts';
import { newYorkInstant } from './time.ts';

// The entry is bundled as a dedicated worker. Use only the messaging surface shared with the DOM library.
const scope = globalThis;

function prepare() {
  const network = buildNetwork(JSON.parse(areaJSON));
  const { wayNames } = (JSON.parse(namesJSON) ?? {}) as { wayNames?: Readonly<Record<string, string>> };
  if (!wayNames || typeof wayNames !== 'object' || Array.isArray(wayNames)
    || Object.values(wayNames).some((name) => typeof name !== 'string')) {
    throw new TypeError('Invalid bundled street names field wayNames. Expected an object with string values.');
  }
  const corners = namedCorners(network, wayNames);
  const casters: Caster[] = network.casters.map(({ rings, heightM }) => ({ rings: orientPolygon(rings), heightM }));
  return { network, corners, casters };
}

let prepared: ReturnType<typeof prepare> | undefined;
let cached: { utc: string; snapshot: ExposureSnapshot } | undefined;

function unsupported(reason: UnsupportedReason): CalculationOutcome {
  return { status: 'unsupported-input', reason, message: unsupportedMessages[reason] };
}

function noFinding(reason: NoFindingReason, comparison: Comparison | null, message: string = noFindingMessages[reason]): CalculationOutcome {
  return { status: 'no-finding', reason, message, comparison };
}

function calculate(
  request: Extract<WorkerRequest, { type: 'calculate' }>,
  { network, corners, casters }: ReturnType<typeof prepare>,
  send: (reply: WorkerReply) => void,
): { scene: Scene | null; outcome: CalculationOutcome } {
  const { id, input } = request;
  const instant = newYorkInstant(input.date, input.minute);
  if (typeof instant === 'string') return { scene: null, outcome: unsupported(instant) };
  if (!solarDateSupported(instant)) return { scene: null, outcome: unsupported('solar-date-range') };

  const utc = instant.toISOString();
  const { lat, lon } = network.projection.origin;
  const solar = sun(lat, lon, instant);
  let scene: Scene | null = null;
  if (request.includeScene) {
    send({ id, type: 'progress', progress: 'shadows' });
    const start = performance.now();
    const shadows = shadowPolygons(casters, network.bounds, solar);
    const { local, timeZone, compass } = solarContext(solar, instant, network.area.timeZone);
    scene = {
      local, timeZone, compass, utc, sun: solar, shadows, shadowMs: performance.now() - start,
      daylight: solar.altitude <= 0 ? 'night' : solar.altitude < 3 ? 'low-sun' : 'day',
    };
  }

  const endpoints = (['start', 'end'] as const).map((role) => {
    const endpoint = input[role];
    const point = endpoint && endpointPoint(corners, endpoint);
    return point && network.projection.unproject(point);
  });
  for (const [index, role] of (['start', 'end'] as const).entries()) {
    const endpoint = endpoints[index];
    if (input[role] && (!endpoint || !validPoint(endpoint))) {
      return { scene, outcome: unsupported(role === 'start' ? 'start-invalid' : 'end-invalid') };
    }
  }
  const [start, end] = endpoints;
  if (!start || !end) {
    return { scene, outcome: { status: 'empty', message: 'Choose a start and end to compare routes.' } };
  }

  if (!cached || cached.utc !== utc) {
    send({ id, type: 'progress', progress: 'exposure' });
    cached = { utc, snapshot: exposureForSun(network, solar, instant) };
  }
  send({ id, type: 'progress', progress: 'routes' });
  const { snapshot } = cached;
  const result = compareRoutes(snapshot, start, end);
  if (result.status === 'no-comparison') return { scene, outcome: noFinding(result.reason, null) };
  if (result.status === 'no-route') {
    return { scene, outcome: result.reason === 'disconnected' ? noFinding('disconnected', null) : unsupported(result.reason) };
  }
  const comparison = {
    shortest: appRoute(result.shortest, snapshot),
    alternatives: result.alternatives.map((route) => appRoute(route, snapshot)),
    warnings: result.warnings,
  };
  if (result.shortest.lengthM === 0) return { scene, outcome: noFinding('same-point', comparison) };
  if (snapshot.daylight === 'night') return { scene, outcome: noFinding('night', comparison) };
  if (result.shortestAlreadyBestExposure) return { scene, outcome: noFinding('shortest-best', comparison, result.message) };
  if (!comparison.alternatives.length) return { scene, outcome: noFinding('no-sampled-alternative', comparison, result.message) };
  return { scene, outcome: { status: 'result', message: result.message, comparison } };
}

scope.onmessage = ({ data: request }: MessageEvent<WorkerRequest>) => {
  const { id } = request;
  const start = performance.now();
  const send = (reply: WorkerReply) => scope.postMessage(reply);
  try {
    prepared ??= prepare();
    if (request.type === 'initialize') {
      send({ id, type: 'catalogue', catalogue: makeCatalogue(prepared.network, prepared.corners) });
      return;
    }
  } catch (error) {
    const detail = error instanceof SyntaxError ? 'The bundled map data is not JSON.'
      : error instanceof Error ? error.message : undefined;
    send({ id, type: 'error', reason: 'data-failed', detail });
    return;
  }
  try {
    const result = calculate(request, prepared, send);
    send({ id, type: 'outcome', ...result, computeMs: performance.now() - start });
  } catch {
    send({ id, type: 'error', reason: 'calculation-failed' });
  }
};

import './style.css';
import InlineWorker from './worker.ts?worker&inline';
import licence from '../../data/ODbL-1.0.txt?raw';
import { createController } from './controller.ts';
import type { AppAction, AppState } from './controller.ts';
import type { AppRoute, Catalogue, Comparison, Endpoint, RouteInput, Scene } from './state.ts';
import { LOW_SUN_WARNING, selectWithinDetour, solarDescription } from '../core/index.ts';
import type { ExposurePiece } from '../core/index.ts';
import { distanceStep, drawAxis, drawBar, formatMetres, formatOffset } from './route-chart.ts';
import { createMapView } from './map-view.ts';
import { FIRST_MINUTE, LAST_MINUTE, STEP_MINUTES, formatTime } from './time.ts';

const controller = createController(() => new InlineWorker());

function element<T extends Element>(id: string): T {
  return document.querySelector<T>('#' + id)!;
}

const form = element<HTMLFormElement>('route-input');
const fields = element<HTMLFieldSetElement>('route-fields');
const start = element<HTMLSelectElement>('start');
const end = element<HTMLSelectElement>('end');
const date = element<HTMLInputElement>('date');
const time = element<HTMLInputElement>('time');
const playTime = element<HTMLButtonElement>('play-time');
const localTime = element<HTMLOutputElement>('local-time');
const compare = element<HTMLButtonElement>('compare');
const cancel = element<HTMLButtonElement>('cancel');
const clear = element<HTMLButtonElement>('clear');
const examples = element<HTMLElement>('examples');
const status = element<HTMLParagraphElement>('status');
const heightCoverage = element<HTMLParagraphElement>('height-coverage');
const routes = element<HTMLTableElement>('routes');
const routeMeasurements = element<HTMLElement>('route-measurements');
const rows = element<HTMLTableSectionElement>('route-rows');
const routeWarnings = element<HTMLParagraphElement>('route-warnings');
const mapFigure = element<HTMLElement>('map-figure');
const mapCaption = element<HTMLElement>('map-caption');
const map = element<SVGSVGElement>('map');
const mapView = createMapView(map, element<HTMLButtonElement>('map-view'));
const mapTarget = element<HTMLSelectElement>('map-target');
const showShadows = element<HTMLInputElement>('show-shadows');
const segmentReadout = element<HTMLParagraphElement>('segment-readout');
const barDirection = element<HTMLParagraphElement>('bar-direction');
const axis = element<HTMLElement>('distance-axis');
const shortestBar = element<HTMLElement>('shortest-bar');
const shadierBar = element<HTMLElement>('shadier-bar');
const lowSun = element<HTMLParagraphElement>('low-sun');
const routeDetails = element<HTMLDetailsElement>('route-details');
const timing = element<HTMLParagraphElement>('timing');
const utc = element<HTMLSpanElement>('utc');
const shadowMs = element<HTMLOutputElement>('shadow-ms');
const workerMs = element<HTMLOutputElement>('worker-ms');

time.min = String(FIRST_MINUTE);
time.max = String(LAST_MINUTE);
time.step = String(STEP_MINUTES);

function drawCatalogue(catalogue: Catalogue): void {
  const { map: data, corners } = catalogue;
  mapCaption.textContent = data.label;
  mapFigure.hidden = false;
  mapView.drawArea(data);
  const { unknown, total } = data.heightCoverage;
  heightCoverage.textContent = formatMetres(unknown) + ' of ' + formatMetres(total)
    + ' buildings have no usable height, so they get no shadow.';
  heightCoverage.hidden = false;

  for (const select of [start, end]) {
    select.replaceChildren(new Option('Choose a street corner', ''),
      new Option('Position selected on the map', '@map', false, false),
      ...corners.map(({ label, id }) => new Option(label, id)));
    select.options[1].disabled = true;
    select.options[1].hidden = true;
  }
  examples.replaceChildren(...catalogue.examples.map(({ id, label }) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Load ' + label.toLowerCase() + ' example';
    button.addEventListener('click', () => changeWalk({ type: 'load-example', id }));
    return button;
  }));
}

function syncEndpoint(select: HTMLSelectElement, endpoint: Endpoint | null): void {
  if (!select.options[1]) return;
  select.options[1].hidden = endpoint?.kind !== 'map';
  select.value = endpoint?.kind === 'map' ? '@map' : endpoint?.id ?? '';
}

function endpointPoint(endpoint: Endpoint | null, catalogue: Catalogue | null) {
  return endpoint?.kind === 'map' ? endpoint.point
    : catalogue?.corners.find(({ id }) => id === endpoint?.id)?.point;
}

function routeRow(label: string, route: AppRoute): HTMLTableRowElement {
  const row = document.createElement('tr');
  const heading = document.createElement('th');
  heading.scope = 'row';
  heading.textContent = label;
  row.append(heading);
  for (const value of [route.lengthM, route.minutes, route.sunM, route.centrelineM, route.insideFootprintM, route.unverifiedFootprintM]) {
    row.insertCell().textContent = value.toFixed(1);
  }
  return row;
}

function lessSun(comparison: Comparison | null): AppRoute | undefined {
  if (!comparison) return undefined;
  const selected = selectWithinDetour(comparison.shortest, comparison.alternatives);
  return selected === comparison.shortest ? undefined : selected;
}

function highlightSegment(route: AppRoute | null, piece: ExposurePiece | null): void {
  mapView.highlight(route, piece);
  segmentReadout.textContent = piece
    ? (piece.inSun ? 'Sun' : 'Shade') + ' from ' + formatOffset(piece.startM) + ' to ' + formatOffset(piece.endM) + ' m'
    : 'Point to a bar section to find it on the map.';
}

function drawRoutes(comparison: Comparison | null, resetView: boolean): void {
  const focused = document.activeElement;
  const hadBarFocus = shortestBar.contains(focused) || shadierBar.contains(focused);
  const alternative = lessSun(comparison);
  mapView.drawRoutes(comparison?.shortest, alternative, resetView);
  highlightSegment(null, null);

  routeMeasurements.hidden = routes.hidden = shortestBar.hidden = !comparison;
  shadierBar.hidden = !alternative;
  axis.hidden = barDirection.hidden = segmentReadout.hidden = !comparison?.shortest.lengthM;
  rows.replaceChildren();
  if (!comparison) {
    if (hadBarFocus) time.focus({ preventScroll: true });
    return;
  }
  rows.append(routeRow('Shortest route', comparison.shortest),
    ...comparison.alternatives.map((route, index) => routeRow('Alternative ' + (index + 1), route)));

  const step = distanceStep(Math.max(comparison.shortest.lengthM, alternative?.lengthM ?? 0));
  drawAxis(axis, step);
  drawBar(shortestBar, 'Shortest route', 'shortest', comparison.shortest, 3 * step,
    (piece) => highlightSegment(comparison.shortest, piece));
  if (alternative) {
    drawBar(shadierBar, 'Route with less sun', 'shadier', alternative, 3 * step,
      (piece) => highlightSegment(alternative, piece));
  }
  if (hadBarFocus && !(shortestBar.contains(document.activeElement) ||
    (!shadierBar.hidden && shadierBar.contains(document.activeElement)))) {
    (shortestBar.querySelector<HTMLButtonElement>('.bar-piece[tabindex="0"]') ?? time).focus({ preventScroll: true });
  }
}

function resultText(state: AppState): string {
  if (state.status === 'result') {
    const { shortest } = state.comparison;
    const alternative = lessSun(state.comparison);
    if (alternative) {
      const extra = alternative.lengthM - shortest.lengthM;
      const avoided = shortest.sunM - alternative.sunM;
      const walking = extra > 0 && extra < 0.5 ? 'Under 1 m farther' : formatMetres(extra) + ' m farther';
      const shade = avoided < 0.5 ? 'under 1 m less sun' : formatMetres(avoided) + ' m less sun';
      return walking + ', ' + shade + '.';
    }
    return 'Found no route up to 10% longer with less direct sun. Longer ones are in Route details.';
  }
  if (state.status === 'no-finding' && state.reason === 'shortest-best') {
    return 'No route with less direct sun was found.';
  }
  return state.message;
}

function renderClock(minute: number): void {
  time.value = String(minute);
  time.style.setProperty('--time-progress', (100 * (minute - FIRST_MINUTE) / (LAST_MINUTE - FIRST_MINUTE)) + '%');
  const clock = formatTime(minute);
  localTime.value = clock;
  time.setAttribute('aria-valuetext', clock + ' New York time');
}

let pendingTime: number | null = null;
let timeInFlight = false;
let playTimer: number | undefined;

function flushTime(): void {
  if (timeInFlight || pendingTime === null) return;
  const minute = pendingTime;
  pendingTime = null;
  timeInFlight = true;
  controller.dispatch({ type: 'set-time', minute });
}

function queueTime(minute: number): void {
  pendingTime = minute;
  renderClock(minute);
  flushTime();
}

function stopPlayback(): void {
  window.clearInterval(playTimer);
  playTimer = undefined;
  cancel.disabled = cancel.hidden = controller.getState().status !== 'working';
  playTime.removeAttribute('data-playing');
  playTime.setAttribute('aria-label', 'Play time');
  playTime.title = 'Play time';
}

function changeWalk(action: AppAction): void {
  stopPlayback();
  pendingTime = null;
  timeInFlight = false;
  renderClock(controller.getState().input.minute);
  controller.dispatch(action);
}

let drawnComparison: Comparison | null = null;
let drawnInput: RouteInput | undefined;
let drawnScene: Scene | null = null;
let completed: AppState | undefined;
let previous: AppState | undefined;
let previousDisplay: AppState | undefined;
controller.subscribe((state) => {
  if (state.catalogue && state.catalogue !== previous?.catalogue) drawCatalogue(state.catalogue);
  fields.disabled = !state.catalogue;
  clear.disabled = !state.catalogue;
  compare.disabled = !state.catalogue && state.status === 'working';
  cancel.disabled = cancel.hidden = state.status !== 'working' && playTimer === undefined;
  date.disabled = time.disabled = playTime.disabled = !state.catalogue;

  const { input } = state;
  if (input !== previous?.input) {
    syncEndpoint(start, input.start);
    syncEndpoint(end, input.end);
    date.value = input.date;
    renderClock(pendingTime ?? input.minute);
    mapView.drawEndpoints([endpointPoint(input.start, state.catalogue), endpointPoint(input.end, state.catalogue)]);
  }
  mapTarget.value = state.mapTarget;
  showShadows.checked = state.showShadows;

  const working = state.status === 'working';
  if (!working) completed = state;
  const display = working && timeInFlight ? completed ?? state : state;
  const message = resultText(display);
  if (message !== status.textContent) status.textContent = message;
  status.dataset.state = display.status;

  const comparison = 'comparison' in display ? display.comparison : null;
  if (display.status !== 'working' && comparison !== drawnComparison) {
    drawRoutes(comparison, input.start !== drawnInput?.start || input.end !== drawnInput?.end);
    drawnComparison = comparison;
    drawnInput = input;
  }
  const caveat = display.scene?.daylight === 'low-sun' || comparison?.warnings.includes(LOW_SUN_WARNING);
  lowSun.hidden = !caveat;
  if (caveat && lowSun.textContent !== LOW_SUN_WARNING) lowSun.textContent = LOW_SUN_WARNING;
  const warnings = comparison?.warnings.filter((warning) => warning !== LOW_SUN_WARNING).join(' ') ?? '';
  if (routeWarnings.textContent !== warnings) routeWarnings.textContent = warnings;
  routeWarnings.hidden = warnings === '';
  const scene = state.showShadows ? display.scene ?? (working ? completed?.scene ?? null : null) : null;
  if (scene !== drawnScene || !previous) {
    mapView.drawShadows(scene);
    drawnScene = scene;
  }
  timing.hidden = display.scene === null || display.computeMs === null;
  if (display !== previousDisplay && display.scene && display.computeMs !== null) {
    utc.textContent = solarDescription({ ...display.scene, solar: display.scene.sun });
    shadowMs.value = display.scene.shadowMs.toFixed(2);
    workerMs.value = display.computeMs.toFixed(2);
  }
  routeDetails.hidden = !drawnComparison && timing.hidden;
  previous = state;
  previousDisplay = display;
  if (timeInFlight && !working) {
    timeInFlight = false;
    if (state.status === 'error') {
      stopPlayback();
      pendingTime = null;
      renderClock(input.minute);
    } else if (pendingTime !== null) {
      queueMicrotask(flushTime);
    }
  }
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  changeWalk({ type: 'compare' });
});
cancel.addEventListener('click', () => changeWalk({ type: 'cancel' }));
clear.addEventListener('click', () => changeWalk({ type: 'clear' }));
for (const [role, select] of [['start', start], ['end', end]] as const) {
  select.addEventListener('change', () => changeWalk({
    type: 'set-endpoint', role, endpoint: select.value ? { kind: 'corner', id: select.value } : null,
  }));
}
date.addEventListener('change', () => changeWalk({ type: 'set-date', date: date.value }));
time.addEventListener('input', () => {
  stopPlayback();
  queueTime(time.valueAsNumber);
});
playTime.addEventListener('click', () => {
  if (playTimer !== undefined) {
    stopPlayback();
    return;
  }
  const first = 10 * 60;
  const last = 16 * 60;
  const durationMs = 6000;
  const step = matchMedia('(prefers-reduced-motion: reduce)').matches ? 60 : STEP_MINUTES;
  const interval = durationMs * step / (last - first);
  const started = performance.now();
  playTime.setAttribute('data-playing', '');
  playTime.setAttribute('aria-label', 'Pause time');
  playTime.title = 'Pause time';
  playTimer = window.setInterval(() => {
    const elapsed = performance.now() - started;
    const minute = Math.min(last, first + step * Math.round(elapsed / interval));
    queueTime(minute);
    if (minute === last) stopPlayback();
  }, interval);
  queueTime(first);
});
mapTarget.addEventListener('change', () => controller.dispatch({
  type: 'set-map-target', role: mapTarget.value === 'end' ? 'end' : 'start',
}));
showShadows.addEventListener('change', () => controller.dispatch({ type: 'show-shadows', show: showShadows.checked }));
map.addEventListener('click', (event) => {
  const transform = map.getScreenCTM();
  if (!transform) return;
  const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse());
  changeWalk({ type: 'pick-map-point', point: { x, y: -y } });
});

const licenceDetails = element<HTMLDetailsElement>('open-database-licence');
element<HTMLAnchorElement>('licence-link').addEventListener('click', () => {
  licenceDetails.hidden = false;
  licenceDetails.open = true;
});
element<HTMLDivElement>('licence-text').replaceChildren(...licence.trim().split(/\r?\n\s*\r?\n/).map((text) => {
  const paragraph = document.createElement('p');
  paragraph.textContent = text;
  return paragraph;
}));
controller.dispatch({ type: 'initialize' });

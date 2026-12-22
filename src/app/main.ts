import './style.css';
import InlineWorker from './worker.ts?worker&inline';
import licence from '../../data/ODbL-1.0.txt?raw';
import { createController } from './controller.ts';
import type { AppState } from './controller.ts';
import type { AppRoute, Catalogue, Comparison, Endpoint, MapPolygon, Scene } from './state.ts';
import { LOW_SUN_WARNING, solarDescription } from '../core/index.ts';
import type { ExposurePiece } from '../core/index.ts';
import { distanceStep, drawAxis, drawBar, formatMetres, formatOffset, line, segmentPath } from './route-chart.ts';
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
const mapBounds = element<SVGRectElement>('map-bounds');
const mapTarget = element<HTMLSelectElement>('map-target');
const showShadows = element<HTMLInputElement>('show-shadows');
const buildings = element<SVGPathElement>('buildings');
const streets = element<SVGPathElement>('streets');
const shadows = element<SVGPathElement>('shadows');
const shortest = element<SVGPathElement>('shortest');
const startMarker = element<SVGGElement>('start-marker');
const endMarker = element<SVGGElement>('end-marker');
const shadier = element<SVGPathElement>('shadier');
const routeHalo = element<SVGPathElement>('route-halo');
const segmentHighlight = element<SVGPathElement>('segment-highlight');
const segmentHalo = element<SVGPathElement>('segment-halo');
const segmentReadout = element<HTMLParagraphElement>('segment-readout');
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

function polygon(rings: MapPolygon): string {
  return rings.map((ring) => line(ring) + 'Z').join('');
}

function drawCatalogue(catalogue: Catalogue): void {
  const { map: data, corners } = catalogue;
  const { minX, minY, maxX, maxY } = data.bounds;
  const viewBox = [minX, -maxY, maxX - minX, maxY - minY];
  map.setAttribute('viewBox', viewBox.join(' '));
  for (const [index, attribute] of ['x', 'y', 'width', 'height'].entries()) {
    mapBounds.setAttribute(attribute, String(viewBox[index]));
  }
  buildings.setAttribute('d', data.buildings.map(polygon).join(''));
  streets.setAttribute('d', data.streets.map(line).join(''));
  mapCaption.textContent = data.label;
  mapFigure.hidden = false;
  const { unknown, total } = data.heightCoverage;
  heightCoverage.textContent = formatMetres(unknown) + ' of ' + formatMetres(total)
    + ' buildings have no usable height and cast no shadow.';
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
    button.addEventListener('click', () => controller.dispatch({ type: 'load-example', id }));
    return button;
  }));
}

function syncEndpoint(select: HTMLSelectElement, endpoint: Endpoint | null): void {
  if (!select.options[1]) return;
  select.options[1].hidden = endpoint?.kind !== 'map';
  select.value = endpoint?.kind === 'map' ? '@map' : endpoint?.id ?? '';
}

function marker(node: SVGGElement, endpoint: Endpoint | null, catalogue: Catalogue | null): void {
  const point = endpoint?.kind === 'map' ? endpoint.point
    : catalogue?.corners.find(({ id }) => id === endpoint?.id)?.point;
  node.toggleAttribute('hidden', !point);
  if (!point || !catalogue) return;
  node.setAttribute('transform', 'translate(' + point.x + ' ' + -point.y + ')');
  const label = node.querySelector('text')!;
  const nearLeft = point.x < catalogue.map.bounds.minX + 170;
  label.setAttribute('dx', nearLeft ? '36' : '-36');
  label.setAttribute('text-anchor', nearLeft ? 'start' : 'end');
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

function mostShade(comparison: Comparison | null): AppRoute | undefined {
  return comparison?.alternatives.reduce<AppRoute | undefined>(
    (best, route) => !best || route.sunM < best.sunM ? route : best, undefined,
  );
}

function highlightSegment(route: AppRoute | null, piece: ExposurePiece | null): void {
  const path = route && piece ? segmentPath(route, piece) : '';
  segmentHalo.setAttribute('d', path);
  segmentHighlight.setAttribute('d', path);
  segmentHighlight.classList.toggle('shade-highlight', piece?.inSun === false);
  segmentReadout.textContent = piece
    ? (piece.inSun ? 'Sun' : 'Shade') + ' from ' + formatOffset(piece.startM) + ' to ' + formatOffset(piece.endM) + ' m'
    : 'Point to a bar section to find it on the map.';
}

function drawRoutes(comparison: Comparison | null): void {
  const alternative = mostShade(comparison);
  const shortestPath = comparison ? line(comparison.shortest.geometry) : '';
  const shadierPath = alternative ? line(alternative.geometry) : '';
  shortest.setAttribute('d', shortestPath);
  shadier.setAttribute('d', shadierPath);
  routeHalo.setAttribute('d', shortestPath + shadierPath);
  highlightSegment(null, null);

  routeMeasurements.hidden = routes.hidden = shortestBar.hidden = !comparison;
  shadierBar.hidden = !alternative;
  axis.hidden = segmentReadout.hidden = !comparison?.shortest.lengthM;
  rows.replaceChildren();
  if (!comparison) return;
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
}

function resultText(state: AppState): string {
  if (state.status === 'result') {
    const { shortest } = state.comparison;
    const alternative = mostShade(state.comparison);
    if (alternative) {
      const extra = alternative.lengthM - shortest.lengthM;
      const avoided = shortest.sunM - alternative.sunM;
      const walking = extra > 0 && extra < 0.5 ? 'Under 1 m farther' : formatMetres(extra) + ' m farther';
      const shade = avoided < 0.5 ? 'under 1 m less sun' : formatMetres(avoided) + ' m less sun';
      return walking + ', ' + shade + '.';
    }
  }
  if (state.status === 'no-finding' && state.reason === 'shortest-best') {
    return 'No route with less direct sun was found.';
  }
  return state.message;
}

let drawnComparison: Comparison | null = null;
let drawnScene: Scene | null = null;
let previous: AppState | undefined;
controller.subscribe((state) => {
  if (state.catalogue && state.catalogue !== previous?.catalogue) drawCatalogue(state.catalogue);
  fields.disabled = !state.catalogue;
  clear.disabled = !state.catalogue;
  compare.disabled = !state.catalogue && state.status === 'working';
  cancel.disabled = cancel.hidden = state.status !== 'working';
  date.disabled = time.disabled = !state.catalogue;

  const { input } = state;
  if (input !== previous?.input) {
    syncEndpoint(start, input.start);
    syncEndpoint(end, input.end);
    date.value = input.date;
    time.value = String(input.minute);
    time.style.setProperty('--time-progress', (100 * (input.minute - FIRST_MINUTE) / (LAST_MINUTE - FIRST_MINUTE)) + '%');
    const clock = formatTime(input.minute);
    localTime.value = clock;
    time.setAttribute('aria-valuetext', clock + ' New York time');
    marker(startMarker, input.start, state.catalogue);
    marker(endMarker, input.end, state.catalogue);
  }
  mapTarget.value = state.mapTarget;
  showShadows.checked = state.showShadows;
  const message = resultText(state);
  if (message !== status.textContent) status.textContent = message;
  status.dataset.state = state.status;

  const comparison = 'comparison' in state ? state.comparison : null;
  if (state.status !== 'working' && comparison !== drawnComparison) {
    drawRoutes(comparison);
    drawnComparison = comparison;
  }
  const caveat = state.scene?.daylight === 'low-sun' || comparison?.warnings.includes(LOW_SUN_WARNING);
  lowSun.hidden = !caveat;
  lowSun.textContent = caveat ? LOW_SUN_WARNING : '';
  const warnings = comparison?.warnings.filter((warning) => warning !== LOW_SUN_WARNING).join(' ') ?? '';
  if (routeWarnings.textContent !== warnings) routeWarnings.textContent = warnings;
  routeWarnings.hidden = warnings === '';
  const scene = state.showShadows ? state.scene ?? (state.status === 'working' ? drawnScene : null) : null;
  if (scene !== drawnScene || !previous) {
    shadows.setAttribute('d', scene?.shadows.map(polygon).join('') ?? '');
    drawnScene = scene;
  }
  timing.hidden = state.scene === null || state.computeMs === null;
  if (state.scene && state.computeMs !== null) {
    utc.textContent = solarDescription({ ...state.scene, solar: state.scene.sun });
    shadowMs.value = state.scene.shadowMs.toFixed(2);
    workerMs.value = state.computeMs.toFixed(2);
  }
  routeDetails.hidden = !drawnComparison && timing.hidden;
  previous = state;
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  controller.dispatch({ type: 'compare' });
});
cancel.addEventListener('click', () => controller.dispatch({ type: 'cancel' }));
clear.addEventListener('click', () => controller.dispatch({ type: 'clear' }));
for (const [role, select] of [['start', start], ['end', end]] as const) {
  select.addEventListener('change', () => controller.dispatch({
    type: 'set-endpoint', role, endpoint: select.value ? { kind: 'corner', id: select.value } : null,
  }));
}
date.addEventListener('change', () => controller.dispatch({ type: 'set-date', date: date.value }));
time.addEventListener('input', () => controller.dispatch({ type: 'set-time', minute: time.valueAsNumber }));
mapTarget.addEventListener('change', () => controller.dispatch({
  type: 'set-map-target', role: mapTarget.value === 'end' ? 'end' : 'start',
}));
showShadows.addEventListener('change', () => controller.dispatch({ type: 'show-shadows', show: showShadows.checked }));
map.addEventListener('click', (event) => {
  const transform = map.getScreenCTM();
  if (!transform) return;
  const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse());
  controller.dispatch({ type: 'pick-map-point', point: { x, y: -y } });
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

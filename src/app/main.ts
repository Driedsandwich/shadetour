import InlineWorker from './worker.ts?worker&inline';
import licence from '../../data/ODbL-1.0.txt?raw';
import { createController } from './controller.ts';
import type { AppState } from './controller.ts';
import type { AppRoute, Catalogue, Comparison, Endpoint, MapPolygon } from './state.ts';
import { buildingHeightDescription, LOW_SUN_WARNING, solarDescription } from '../core/index.ts';
import type { Point } from '../core/index.ts';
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
const startMarker = element<SVGTextElement>('start-marker');
const endMarker = element<SVGTextElement>('end-marker');
const timing = element<HTMLParagraphElement>('timing');
const utc = element<HTMLSpanElement>('utc');
const shadowMs = element<HTMLOutputElement>('shadow-ms');
const workerMs = element<HTMLOutputElement>('worker-ms');

time.min = String(FIRST_MINUTE);
time.max = String(LAST_MINUTE);
time.step = String(STEP_MINUTES);

function line(points: readonly Point[]): string {
  return points.length ? 'M' + points.map(({ x, y }) => x.toFixed(2) + ',' + (-y).toFixed(2)).join(' ') : '';
}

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
  mapCaption.textContent = data.label + '. Map of the walkable streets, buildings, and shortest route.';
  mapFigure.hidden = false;
  heightCoverage.textContent = buildingHeightDescription(data.heightCoverage);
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

function marker(node: SVGTextElement, label: string, endpoint: Endpoint | null, catalogue: Catalogue | null): void {
  const point = endpoint?.kind === 'map' ? endpoint.point
    : catalogue?.corners.find(({ id }) => id === endpoint?.id)?.point;
  node.textContent = point ? label : '';
  if (point) {
    node.setAttribute('x', String(point.x));
    node.setAttribute('y', String(-point.y));
  }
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

function drawRoutes(comparison: Comparison | null): void {
  routes.hidden = !comparison;
  rows.replaceChildren();
  shortest.setAttribute('d', comparison ? line(comparison.shortest.geometry) : '');
  if (comparison) {
    rows.append(routeRow('Shortest route', comparison.shortest),
      ...comparison.alternatives.map((route, index) => routeRow('Alternative ' + (index + 1), route)));
  }
}

let previous: AppState | undefined;
controller.subscribe((state) => {
  if (state.catalogue && state.catalogue !== previous?.catalogue) drawCatalogue(state.catalogue);
  fields.disabled = !state.catalogue;
  clear.disabled = !state.catalogue;
  compare.disabled = !state.catalogue && state.status === 'working';
  cancel.disabled = state.status !== 'working';

  const { input } = state;
  if (input !== previous?.input) {
    syncEndpoint(start, input.start);
    syncEndpoint(end, input.end);
    date.value = input.date;
    time.value = String(input.minute);
    const clock = formatTime(input.minute);
    localTime.value = clock;
    time.setAttribute('aria-valuetext', clock + ' New York time');
    marker(startMarker, 'Start', input.start, state.catalogue);
    marker(endMarker, 'End', input.end, state.catalogue);
  }
  mapTarget.value = state.mapTarget;
  showShadows.checked = state.showShadows;
  if (state.message !== previous?.message) status.textContent = state.message;
  status.dataset.state = state.status;

  const comparison = 'comparison' in state ? state.comparison : null;
  if (!previous || comparison !== ('comparison' in previous ? previous.comparison : null)) drawRoutes(comparison);
  const warnings = comparison?.warnings.join(' ') ?? (state.scene?.daylight === 'low-sun' ? LOW_SUN_WARNING : '');
  if (routeWarnings.textContent !== warnings) routeWarnings.textContent = warnings;
  routeWarnings.hidden = warnings === '';
  if (state.scene !== previous?.scene || state.showShadows !== previous?.showShadows) {
    shadows.setAttribute('d', state.showShadows ? state.scene?.shadows.map(polygon).join('') ?? '' : '');
  }
  timing.hidden = state.scene === null || state.computeMs === null;
  if (state.scene && state.computeMs !== null) {
    utc.textContent = solarDescription({ ...state.scene, solar: state.scene.sun });
    shadowMs.value = state.scene.shadowMs.toFixed(2);
    workerMs.value = state.computeMs.toFixed(2);
  }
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
element<HTMLAnchorElement>('licence-link').addEventListener('click', () => { licenceDetails.open = true; });
element<HTMLDivElement>('licence-text').replaceChildren(...licence.trim().split(/\r?\n\s*\r?\n/).map((text) => {
  const paragraph = document.createElement('p');
  paragraph.textContent = text;
  return paragraph;
}));
controller.dispatch({ type: 'initialize' });

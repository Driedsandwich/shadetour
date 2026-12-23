import type { ExposurePiece, Point } from '../core/index.ts';
import type { AppRoute } from './state.ts';

const metres = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const fractionalMetres = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
export const formatMetres = (value: number): string => metres.format(value);
export const formatOffset = (value: number): string => fractionalMetres.format(value);

export function line(points: readonly Point[]): string {
  return points.length ? 'M' + points.map(({ x, y }) => x.toFixed(2) + ',' + (-y).toFixed(2)).join(' ') : '';
}

export function segmentPath(route: AppRoute, { startM, endM }: ExposurePiece): string {
  const points: Point[] = [];
  let offset = 0;
  for (let index = 1; index < route.geometry.length && offset < endM; index++) {
    const from = route.geometry[index - 1];
    const to = route.geometry[index];
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const low = Math.max(startM - offset, 0);
    const high = Math.min(endM - offset, length);
    offset += length;
    if (high <= low) continue;
    const at = (distance: number): Point => ({
      x: from.x + (to.x - from.x) * distance / length,
      y: from.y + (to.y - from.y) * distance / length,
    });
    if (!points.length) points.push(at(low));
    points.push(at(high));
  }
  return line(points);
}

export function distanceStep(length: number): number {
  const step = length / 3;
  const magnitude = 10 ** Math.floor(Math.log10(Math.max(1, step)));
  return [1, 2, 2.5, 5, 10].find((value) => value * magnitude >= step)! * magnitude;
}

export function drawAxis(axis: HTMLElement, step: number): void {
  const ticks = document.createElement('div');
  ticks.className = 'distance-ticks';
  for (let index = 0; index <= 3; index++) {
    const tick = document.createElement('span');
    tick.textContent = formatOffset(step * index) + (index === 3 ? ' m' : '');
    ticks.append(tick);
  }
  axis.replaceChildren(ticks);
}

export function drawBar(
  chart: HTMLElement,
  label: string,
  kind: 'shortest' | 'shadier',
  route: AppRoute,
  scale: number,
  highlight: (piece: ExposurePiece | null) => void,
): void {
  const focused = chart.querySelector<HTMLButtonElement>('.bar-piece:focus');
  const focusedOffset = Number(focused?.dataset.offset);
  const heading = document.createElement('h3');
  heading.className = 'route-name';
  const key = document.createElement('span');
  key.className = 'route-key ' + kind + '-key';
  key.setAttribute('aria-hidden', 'true');
  heading.append(key, label);

  const metrics = document.createElement('div');
  metrics.className = 'route-metrics';
  const exposure = document.createElement('p');
  exposure.className = 'exposure';
  const amount = document.createElement('strong');
  amount.textContent = formatMetres(route.sunM);
  const unit = document.createElement('span');
  unit.textContent = 'm in direct sun';
  exposure.append(amount, ' ', unit);
  const total = document.createElement('p');
  total.className = 'route-length';
  total.textContent = formatMetres(route.lengthM) + ' m total';
  metrics.append(exposure, total);

  const bar = document.createElement('div');
  bar.className = 'route-bar ' + kind + '-bar';
  chart.style.setProperty('--route-width', (route.lengthM / scale * 100) + '%');
  bar.hidden = route.pieces.length === 0;
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', label + ' sun and shade from start to end');
  const buttons = route.pieces.map((piece, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'bar-piece ' + (piece.inSun ? 'sun' : 'shade');
    button.dataset.offset = String((piece.startM + piece.endM) / 2);
    button.style.flexBasis = ((piece.endM - piece.startM) / route.lengthM * 100) + '%';
    button.tabIndex = index === 0 ? 0 : -1;
    button.setAttribute('aria-label', (piece.inSun ? 'Sun' : 'Shade') + ' from '
      + formatOffset(piece.startM) + ' to ' + formatOffset(piece.endM) + ' m');
    return button;
  });
  let focusIndex = 0;
  let active: HTMLButtonElement | undefined;
  function show(button?: HTMLButtonElement): void {
    if (button === active) return;
    active?.classList.remove('active');
    active = button;
    active?.classList.add('active');
    highlight(active ? route.pieces[buttons.indexOf(active)] : null);
  }
  for (const [index, button] of buttons.entries()) {
    button.addEventListener('pointerenter', () => show(button));
    button.addEventListener('click', () => show(button));
    button.addEventListener('focus', () => {
      buttons[focusIndex].tabIndex = -1;
      focusIndex = index;
      button.tabIndex = 0;
      show(button);
    });
    button.addEventListener('keydown', (event) => {
      const last = buttons.length - 1;
      let next: number;
      switch (event.key) {
        case 'ArrowLeft': next = Math.max(0, index - 1); break;
        case 'ArrowRight': next = Math.min(last, index + 1); break;
        case 'Home': next = 0; break;
        case 'End': next = last; break;
        default: return;
      }
      event.preventDefault();
      buttons[next].focus();
    });
  }
  bar.addEventListener('pointerleave', () =>
    show(buttons[focusIndex] === document.activeElement ? buttons[focusIndex] : undefined));
  bar.addEventListener('focusout', (event) => {
    if (!(event.relatedTarget instanceof Node) || !bar.contains(event.relatedTarget)) show();
  });
  bar.append(...buttons);
  chart.replaceChildren(heading, metrics, bar);
  if (focused) {
    const index = route.pieces.findIndex(({ endM }) => endM > focusedOffset);
    (buttons[index] ?? buttons.at(-1))?.focus({ preventScroll: true });
  }
}

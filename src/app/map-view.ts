import type { ExposurePiece, MetricBounds, Point } from '../core/index.ts';
import { line, segmentPath } from './route-chart.ts';
import type { AppRoute, MapData, MapPolygon, Scene } from './state.ts';

function polygon(rings: MapPolygon): string {
  return rings.map((ring) => line(ring) + 'Z').join('');
}

function viewBox({ minX, minY, maxX, maxY }: MetricBounds): number[] {
  return [minX, -maxY, maxX - minX, maxY - minY];
}

function setRegion(element: SVGElement, bounds: MetricBounds): void {
  const values = viewBox(bounds);
  ['x', 'y', 'width', 'height'].forEach((attribute, index) => element.setAttribute(attribute, String(values[index])));
}

function frameOrigin(start: number, span: number, size: number, areaStart: number, areaSpan: number): number {
  const centered = start - (size - span) / 2;
  const overscan = Math.max(0, size - areaSpan);
  const min = Math.min(start, areaStart - overscan * 0.65);
  const max = Math.max(start + span - size, areaStart + areaSpan - size + overscan * 0.65);
  return Math.max(min, Math.min(centered, max));
}

export function createMapView(map: SVGSVGElement, wholeArea: HTMLButtonElement) {
  const path = (selector: string) => map.querySelector<SVGPathElement>(selector)!;
  const shadows = path('#shadows');
  const shadeHatch = map.querySelector<SVGPatternElement>('#map-shade-hatch')!;
  const segmentHalo = path('#segment-halo');
  const segmentHighlight = path('#segment-highlight');
  const markers = Array.from(map.querySelectorAll<SVGGElement>('.map-marker'));
  let area: MetricBounds | undefined;
  let focus: MetricBounds | undefined;
  let endpoints: readonly (Point | undefined)[] = [];

  function frame(): void {
    if (!area) return;
    const bounds = wholeArea.getAttribute('aria-pressed') === 'true' ? area : focus ?? area;
    const [x, y, width, height] = viewBox(bounds);
    const [areaX, areaY, areaWidth, areaHeight] = viewBox(area);
    const units = Math.max(width / map.clientWidth, height / map.clientHeight);
    if (!Number.isFinite(units)) return;
    const fittedWidth = units * map.clientWidth;
    const fittedHeight = units * map.clientHeight;
    map.setAttribute('viewBox', [
      frameOrigin(x, width, fittedWidth, areaX, areaWidth),
      frameOrigin(y, height, fittedHeight, areaY, areaHeight),
      fittedWidth,
      fittedHeight,
    ].join(' '));
    map.style.setProperty('--map-unit', String(units));
    shadeHatch.setAttribute('patternTransform', 'scale(' + units + ') rotate(45)');
    for (const [index, node] of markers.entries()) {
      const point = endpoints[index];
      node.toggleAttribute('hidden', !point);
      if (!point) continue;
      node.setAttribute('transform', 'translate(' + point.x + ' ' + -point.y + ')');
      node.querySelector('circle')!.setAttribute('r', String(4.5 * units));
      const label = node.querySelector('text')!;
      const left = point.x > x + width / 2;
      label.setAttribute('dx', String((left ? -9 : 9) * units));
      label.setAttribute('dy', String(4 * units));
      label.setAttribute('text-anchor', left ? 'end' : 'start');
    }
  }

  new ResizeObserver(frame).observe(map);
  wholeArea.addEventListener('click', () => {
    wholeArea.setAttribute('aria-pressed', String(wholeArea.getAttribute('aria-pressed') !== 'true'));
    frame();
  });

  function drawRoute(id: string, route?: AppRoute): string {
    const geometry = route ? line(route.geometry) : '';
    const pieces = { sun: '', shade: '' };
    if (route) {
      for (const piece of route.pieces) {
        pieces[piece.inSun ? 'sun' : 'shade'] += segmentPath(route, piece);
      }
    }
    path(id + ' .route-casing').setAttribute('d', geometry);
    path(id + ' .route-sun').setAttribute('d', pieces.sun);
    path(id + ' .route-shade').setAttribute('d', pieces.shade);
    return geometry;
  }

  return {
    drawArea(data: MapData) {
      area = data.bounds;
      setRegion(map.querySelector<SVGRectElement>('#map-bounds')!, area);
      setRegion(map.querySelector<SVGMaskElement>('#alternative-dashes')!, area);
      path('#buildings').setAttribute('d', data.buildings.map(polygon).join(''));
      path('#streets').setAttribute('d', data.streets.map(line).join(''));
      frame();
    },
    drawEndpoints(points: readonly (Point | undefined)[]) {
      endpoints = points;
      frame();
    },
    drawShadows(scene: Scene | null) {
      shadows.setAttribute('d', scene?.shadows.map(polygon).join('') ?? '');
    },
    drawRoutes(shortest: AppRoute | undefined, alternative: AppRoute | undefined, resetView: boolean) {
      drawRoute('#shortest', shortest);
      path('#alternative-dash-line').setAttribute('d', drawRoute('#shadier', alternative));
      const points = [...(shortest?.geometry ?? []), ...(alternative?.geometry ?? [])];
      if (!points.length || !shortest?.lengthM) {
        focus = undefined;
      } else {
        const xs = points.map(({ x }) => x);
        const ys = points.map(({ y }) => y);
        const minX = Math.min(...xs);
        const minY = Math.min(...ys);
        const maxX = Math.max(...xs);
        const maxY = Math.max(...ys);
        // Keep the view steady as the slider changes, unless a new route needs more room.
        const margin = Math.max(45, 0.06 * Math.max(maxX - minX, maxY - minY));
        if (resetView || !focus) {
          focus = { minX: minX - margin, minY: minY - margin, maxX: maxX + margin, maxY: maxY + margin };
        } else {
          const edge = margin / 2;
          if (minX < focus.minX + edge) focus.minX = minX - margin;
          if (minY < focus.minY + edge) focus.minY = minY - margin;
          if (maxX > focus.maxX - edge) focus.maxX = maxX + margin;
          if (maxY > focus.maxY - edge) focus.maxY = maxY + margin;
        }
      }
      frame();
    },
    highlight(route: AppRoute | null, piece: ExposurePiece | null) {
      const geometry = route && piece ? segmentPath(route, piece) : '';
      segmentHalo.setAttribute('d', geometry);
      segmentHighlight.setAttribute('d', geometry);
      segmentHighlight.classList.toggle('shade-highlight', piece?.inSun === false);
    },
  };
}

import { radians } from './geo.ts';
import type { Point } from './geo.ts';
import type { SunPosition } from './sun.ts';

export interface MetricBounds { minX: number; minY: number; maxX: number; maxY: number }
/** Flat-roof solid prism. The first closed ring is the exterior, followed by holes. */
export interface Caster { readonly heightM: number; readonly rings: readonly (readonly Point[])[] }
export interface ShadowIndex {
  readonly daylight: 'day' | 'low-sun' | 'night';
  /** Test a ground point in the supplied bounds for building shade. At night returns false. */
  isShaded(point: Point): boolean;
}

export const LOW_SUN_WARNING = 'Low sun. Small errors in the map or solar position can move long shadows substantially.';

/** Use the zenith angle near overhead so 90° gives zero horizontal reach. */
export function solarSlope(altitude: number): number {
  return altitude < 45 ? Math.tan(altitude * radians) : 1 / Math.tan((90 - altitude) * radians);
}

interface Shade { box: MetricBounds; rings: Point[][]; reach: number }
const tolerance = 1e-8;

function boundsOf(points: Iterable<Point>): MetricBounds {
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const p of points) {
    box.minX = Math.min(box.minX, p.x);
    box.maxX = Math.max(box.maxX, p.x);
    box.minY = Math.min(box.minY, p.y);
    box.maxY = Math.max(box.maxY, p.y);
  }
  return box;
}

// In sun-aligned coordinates, the swept footprint covers a point exactly
// when its interval toward the sun meets the solid footprint on that scanline.
function coveredBy(shadow: Shade, x: number, y: number): boolean {
  const { box, rings, reach } = shadow;
  if (x < box.minX - tolerance || x > box.maxX + tolerance
    || y < box.minY - tolerance || y > box.maxY + tolerance) return false;
  const end = x + reach;
  let inside = false;
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const a = ring[i - 1];
      const b = ring[i];
      if (y < Math.min(a.y, b.y) - tolerance || y > Math.max(a.y, b.y) + tolerance) continue;
      if (Math.abs(a.y - b.y) < tolerance) {
        if (Math.abs(y - a.y) <= tolerance && Math.min(a.x, b.x) <= end + tolerance
          && Math.max(a.x, b.x) >= x - tolerance) return true;
        continue;
      }
      const intersection = a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y);
      if (intersection >= x - tolerance && intersection <= end + tolerance) return true;
      if ((a.y > y) !== (b.y > y) && intersection > x) inside = !inside;
    }
  }
  return inside;
}

/**
 * Index swept building footprints on an aligned uniform grid, without a polygon union.
 * Shadow reach is height / tan(altitude), bounded only by the query domain.
 */
export function buildShadowIndex(casters: readonly Caster[], domain: MetricBounds, solar: SunPosition): ShadowIndex {
  if (!Number.isFinite(solar.altitude) || !Number.isFinite(solar.azimuth) || Math.abs(solar.altitude) > 90) {
    throw new RangeError('Expected finite solar angles and altitude within ±90°.');
  }
  if (solar.altitude <= 0) return { daylight: 'night', isShaded: () => false };
  const daylight = solar.altitude < 3 ? 'low-sun' : 'day';
  const azimuth = solar.azimuth * radians;
  const east = Math.sin(azimuth);
  const north = Math.cos(azimuth);
  const rotate = ({ x, y }: Point): Point => ({ x: east * x + north * y, y: -north * x + east * y });
  const query = boundsOf([
    rotate({ x: domain.minX, y: domain.minY }), rotate({ x: domain.minX, y: domain.maxY }),
    rotate({ x: domain.maxX, y: domain.minY }), rotate({ x: domain.maxX, y: domain.maxY }),
  ]);
  const cellM = Math.max(40, (query.maxX - query.minX) / 96, (query.maxY - query.minY) / 96);
  const columns = Math.floor((query.maxX - query.minX + tolerance) / cellM) + 1;
  const rows = Math.floor((query.maxY - query.minY + tolerance) / cellM) + 1;
  const cells: Shade[][] = Array.from({ length: columns * rows }, () => []);
  const cellX = (x: number): number => Math.floor((x - query.minX) / cellM);
  const cellY = (y: number): number => Math.floor((y - query.minY) / cellM);
  const tangent = solarSlope(solar.altitude);

  for (const caster of casters) {
    const rings = caster.rings.map((ring) => ring.map(rotate));
    const footprint = boundsOf(rings.flat());
    const reach = Math.min(caster.heightM / tangent, Math.max(0, footprint.maxX - query.minX + tolerance));
    const box = { ...footprint, minX: footprint.minX - reach };
    const x0 = Math.max(0, cellX(box.minX - tolerance));
    const x1 = Math.min(columns - 1, cellX(box.maxX + tolerance));
    const y0 = Math.max(0, cellY(box.minY - tolerance));
    const y1 = Math.min(rows - 1, cellY(box.maxY + tolerance));
    const shadow = { box, rings, reach };
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) cells[y * columns + x].push(shadow);
    }
  }
  return {
    daylight,
    isShaded(point) {
      if (point.x < domain.minX - tolerance || point.x > domain.maxX + tolerance
        || point.y < domain.minY - tolerance || point.y > domain.maxY + tolerance) return false;
      const x = east * point.x + north * point.y;
      const y = -north * point.x + east * point.y;
      const column = Math.min(columns - 1, Math.max(0, cellX(x)));
      const row = Math.min(rows - 1, Math.max(0, cellY(y)));
      return cells[row * columns + column].some((shadow) => coveredBy(shadow, x, y));
    },
  };
}

import { radians } from '../core/geo.ts';
import { solarSlope } from '../core/shadows.ts';
import type { Caster, MetricBounds, Point, SunPosition } from '../core/index.ts';
import type { MapPolygon } from './state.ts';

export function orientPolygon(rings: MapPolygon): MapPolygon {
  return rings.map((ring, index) => {
    let area = 0;
    for (let i = 1; i < ring.length; i++) {
      area += ring[i - 1].x * ring[i].y - ring[i].x * ring[i - 1].y;
    }
    return (area >= 0) === (index === 0) ? ring : [...ring].reverse();
  });
}

/** Cover the swept solid with the footprint and the faces on its down-sun boundary. */
export function shadowPolygons(
  casters: readonly Caster[], bounds: MetricBounds, solar: SunPosition,
): MapPolygon[] {
  if (solar.altitude <= 0) return [];
  const azimuth = solar.azimuth * radians;
  const east = Math.sin(azimuth);
  const north = Math.cos(azimuth);
  const domainMin = east * (east >= 0 ? bounds.minX : bounds.maxX)
    + north * (north >= 0 ? bounds.minY : bounds.maxY);
  const tangent = solarSlope(solar.altitude);
  const polygons: MapPolygon[] = [];

  for (const { rings, heightM } of casters) {
    let max = -Infinity;
    for (const ring of rings) {
      for (const { x, y } of ring) max = Math.max(max, x * east + y * north);
    }
    if (max < domainMin) continue;
    const reach = Math.min(heightM / tangent, max - domainMin);
    polygons.push(rings);
    if (reach === 0) continue;
    const dx = -east * reach;
    const dy = -north * reach;
    const shift = ({ x, y }: Point): Point => ({ x: x + dx, y: y + dy });
    for (const ring of rings) {
      for (let i = 1; i < ring.length; i++) {
        const a = ring[i - 1];
        const b = ring[i];
        if ((b.x - a.x) * dy - (b.y - a.y) * dx < 0) {
          polygons.push([[a, shift(a), shift(b), b, a]]);
        }
      }
    }
  }
  return polygons;
}

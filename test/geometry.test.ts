import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildNetwork, buildShadowIndex, exposureAt, exposureForSun, loadArea, parseUtc, sun } from '../src/core/index.ts';
import type { Caster, Point, SunPosition } from '../src/core/index.ts';
import { area, boxRing, building, daylight, way } from './fixtures.ts';

const square = { minX: -100, minY: -100, maxX: 100, maxY: 100 };

describe('solar position', () => {
  it('matches NREL SPA report TP-560-34302 Table A5.1 within 0.01°', () => {
    const latitude = 39.742476;
    const position = sun(latitude, -105.1786, new Date('2003-10-17T19:30:30Z'));
    // The published zenith includes refraction. Derive geometric elevation
    // from the table's topocentric declination and local hour angle instead.
    const rad = Math.PI / 180;
    const declination = -9.316179 * rad;
    const hour = 11.10629 * rad;
    const expected = Math.asin(Math.sin(latitude * rad) * Math.sin(declination)
      + Math.cos(latitude * rad) * Math.cos(declination) * Math.cos(hour)) / rad;
    expect(Math.abs(position.altitude - expected)).toBeLessThan(0.01);
    expect(Math.abs(position.azimuth - 194.34024)).toBeLessThan(0.01);
  });

  it('handles night, east and west, and rejects invalid coordinates or instants', () => {
    expect(sun(40.75, -73.98, parseUtc('2026-07-21T05:00Z')).altitude).toBeLessThan(0);
    expect(sun(40.75, -73.98, parseUtc('2026-07-21T13:00Z')).azimuth).toBeLessThan(180);
    expect(sun(40.75, -73.98, parseUtc('2026-07-21T21:00Z')).azimuth).toBeGreaterThan(180);
    expect(() => sun(91, 0, new Date())).toThrow(RangeError);
    expect(() => sun(0, 0, new Date(NaN))).toThrow(RangeError);
    expect(() => parseUtc('2026-02-30T00:00Z')).toThrow(RangeError);
  });
});

describe('swept footprints', () => {
  const caster = { heightM: 10, rings: [boxRing(0, 0, 10, 10)] };

  it('shades the opposite direction and leaves up-sun, distant and unrelated points clear', () => {
    const shadow = buildShadowIndex([caster], square, { azimuth: 90, altitude: 45 });
    expect(shadow.isShaded({ x: -8, y: 5 })).toBe(true);
    expect(shadow.isShaded({ x: -8, y: 0 })).toBe(true);
    expect(shadow.isShaded({ x: -12, y: 5 })).toBe(false);
    expect(shadow.isShaded({ x: 12, y: 5 })).toBe(false);
    expect(shadow.isShaded({ x: -5, y: 25 })).toBe(false);
    expect(buildShadowIndex([], square, daylight).isShaded({ x: 5, y: 5 })).toBe(false);
  });

  it('retains a sunlit courtyard and handles shadows cast into it', () => {
    const courtyard = { ...caster, rings: [boxRing(0, 0, 40, 40), boxRing(5, 5, 35, 35)] };
    const shadow = buildShadowIndex([courtyard], square, { azimuth: 90, altitude: 45 });
    expect(shadow.isShaded({ x: 20, y: 20 })).toBe(false);
    expect(shadow.isShaded({ x: 29, y: 20 })).toBe(true);
    expect(shadow.isShaded({ x: 2, y: 20 })).toBe(true);
  });

  it('handles the geometric horizon and a very long shadow from outside the query bounds', () => {
    const distant = { heightM: 10, rings: [boxRing(120, -10, 135, 10)] };
    const almostHorizon = buildShadowIndex([distant], square, { azimuth: 90, altitude: 1e-12 });
    expect(almostHorizon.daylight).toBe('low-sun');
    expect(almostHorizon.isShaded({ x: -99, y: 0 })).toBe(true);
    expect(almostHorizon.isShaded({ x: -99, y: 20 })).toBe(false);
    const horizon = buildShadowIndex([distant], square, { azimuth: 90, altitude: 0 });
    expect(horizon.daylight).toBe('night');
    expect(horizon.isShaded({ x: -99, y: 0 })).toBe(false);
  });
});

// Reference method tests intersections against every vertical wall in
// world coordinates, then uses a winding-angle test at the ray origin.
function bruteRay(p: Point, solar: SunPosition, casters: readonly Caster[]): boolean {
  const az = solar.azimuth * Math.PI / 180;
  const alt = solar.altitude * Math.PI / 180;
  const dx = Math.sin(az) * Math.cos(alt);
  const dy = Math.cos(az) * Math.cos(alt);
  const dz = Math.sin(alt);
  return casters.some(({ rings, heightM }) => {
    let inside = false;
    for (const ring of rings) {
      let angles = 0;
      for (let i = 1; i < ring.length; i++) {
        const a = { x: ring[i - 1].x - p.x, y: ring[i - 1].y - p.y };
        const b = { x: ring[i].x - p.x, y: ring[i].y - p.y };
        angles += Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y);
        const wallX = b.x - a.x;
        const wallY = b.y - a.y;
        const determinant = dx * wallY - dy * wallX;
        if (Math.abs(determinant) < 1e-10) continue;
        const time = (a.x * wallY - a.y * wallX) / determinant;
        const wallFraction = (a.x * dy - a.y * dx) / determinant;
        if (time >= 0 && time * dz <= heightM && wallFraction >= 0 && wallFraction <= 1) return true;
      }
      if (Math.abs(angles) > Math.PI) inside = !inside;
    }
    return inside;
  });
}

describe('edge exposure', () => {
  it('agrees with an independent brute-force ray for samples from the bundled extract', () => {
    const input = readFileSync(new URL('../data/area.json', import.meta.url), 'utf8');
    const network = buildNetwork(loadArea(JSON.parse(input)));
    const sampled = { sun: 0, shade: 0 };
    for (const time of ['2026-07-21T13:00Z', '2026-07-21T16:00Z', '2026-07-21T21:00Z']) {
      const snapshot = exposureAt(network, parseUtc(time));
      for (const edge of network.edges.filter((edge, i) => i % 37 === 11 && !edge.covered)) {
        const a = network.nodes[edge.from];
        const b = network.nodes[edge.to];
        const { pieces } = snapshot.edges[edge.id];
        const piece = pieces[Math.floor(pieces.length / 2)];
        const fraction = (piece.startM + piece.endM) / (2 * edge.lengthM);
        const p = { x: a.x + fraction * (b.x - a.x), y: a.y + fraction * (b.y - a.y) };
        expect(piece.inSun).toBe(!bruteRay(p, snapshot.solar, network.casters));
        sampled[piece.inSun ? 'sun' : 'shade']++;
      }
    }
    expect(sampled.sun).toBeGreaterThan(30);
    expect(sampled.shade).toBeGreaterThan(30);
  });

  it('keeps separate exposures for street sides and uses pieces no longer than five metres', () => {
    const input = area({ a: [-21, 0], b: [21, 0] },
      [way('street', ['a', 'b'], { highway: 'residential', sidewalk: 'both' })],
      [building('wall', boxRing(-22, -1, 22, 1), 14)]);
    const network = buildNetwork(input);
    const data = exposureForSun(network, daylight);
    expect(network.edges.map((edge) => edge.side)).toEqual(['left', 'right']);
    expect(data.edges.map((edge) => edge.sunFraction)).toEqual([0, 1]);
    for (const edge of network.edges) {
      const { pieces } = data.edges[edge.id];
      expect(pieces[0].startM).toBe(0);
      expect(pieces[pieces.length - 1].endM).toBe(edge.lengthM);
      expect(pieces.every((p, i) => p.endM - p.startM <= 5 && (i === 0 || p.startM === pieces[i - 1].endM))).toBe(true);
    }
  });

  it('reports no direct sun at night and casts no shadow from a building of unknown height', () => {
    const input = area({ a: [-21, 4], b: [21, 4] }, [way('path', ['a', 'b'])],
      [building('unknown', boxRing(-22, -1, 22, 1), null)]);
    const network = buildNetwork(input);
    expect(exposureForSun(network, daylight).edges[0].sunFraction).toBe(1);
    const night = exposureForSun(network, { ...daylight, altitude: -5 });
    expect(night.edges[0].sunM).toBe(0);
    expect(night.edges[0].pieces.every((piece) => !piece.inSun)).toBe(true);
  });
});

import { lerp } from './geo.ts';
import type { Network } from './graph.ts';
import { buildShadowIndex } from './shadows.ts';
import type { ShadowIndex } from './shadows.ts';
import { sun } from './sun.ts';
import type { SunPosition } from './sun.ts';

export const MAX_PIECE_M = 5;

/** Metres from the stored edge's start, regardless of the direction of travel. */
export interface ExposurePiece { readonly startM: number; readonly endM: number; readonly inSun: boolean }
export interface EdgeExposure {
  readonly pieces: readonly ExposurePiece[];
  readonly sunM: number;
  readonly sunFraction: number;
}
const compassPoints = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'] as const;
export interface SolarContext {
  readonly utc: string | null;
  readonly local: string | null;
  readonly timeZone: string | null;
  readonly solar: SunPosition;
  readonly compass: typeof compassPoints[number];
}

const localClocks = new Map<string, Intl.DateTimeFormat>();

export function solarContext(solar: SunPosition, instant?: Date, timeZone?: string): SolarContext {
  const azimuth = ((solar.azimuth % 360) + 360) % 360;
  const compass = compassPoints[Math.round(azimuth / 22.5) % compassPoints.length];
  let local: string | null = null;
  if (instant && timeZone) {
    let clock = localClocks.get(timeZone);
    if (!clock) {
      clock = new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit',
        day: '2-digit', era: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZoneName: 'longOffset' });
      localClocks.set(timeZone, clock);
    }
    const { year, era, month, day, hour, minute, second, timeZoneName } = Object.fromEntries(
      clock.formatToParts(instant).map(({ type, value }) => [type, value]));
    const civilYear = era === 'BC' ? String(1 - Number(year)) : year;
    local = `${civilYear.padStart(4, '0')}-${month}-${day} ${hour}:${minute}:${second} ${timeZoneName} (${timeZone})`;
  }
  return { utc: instant?.toISOString() ?? null, local, timeZone: timeZone ?? null, solar, compass };
}

export function solarDescription({ utc, local, solar, compass }: SolarContext): string {
  return [utc && `Calculated for ${utc} (UTC).`, local && `Local time ${local}.`,
    `Sun altitude ${solar.altitude.toFixed(2)}°, azimuth ${solar.azimuth.toFixed(2)}° ${compass}.`].filter(Boolean).join(' ');
}

/** One fixed instant for the entire walk. Exposures are indexed by edge ID. */
export interface ExposureSnapshot extends SolarContext {
  readonly network: Network;
  readonly daylight: ShadowIndex['daylight'];
  readonly edges: readonly EdgeExposure[];
}

/** Classify every edge by midpoint sampling of pieces at most five metres long. */
export function exposureAt(network: Network, utc: Date): ExposureSnapshot {
  const { lat, lon } = network.projection.origin;
  return exposureForSun(network, sun(lat, lon, utc), utc);
}

/** Like exposureAt, with caller-supplied solar angles and an optional instant for display. */
export function exposureForSun(network: Network, solar: SunPosition, utc?: Date): ExposureSnapshot {
  const index = buildShadowIndex(network.casters, network.bounds, solar);
  const edges = network.edges.map((edge) => {
    const a = network.nodes[edge.from];
    const b = network.nodes[edge.to];
    const count = Math.ceil(edge.lengthM / MAX_PIECE_M);
    const pieces: ExposurePiece[] = [];
    let sunM = 0;
    for (let i = 0; i < count; i++) {
      const startM = (i / count) * edge.lengthM;
      const endM = ((i + 1) / count) * edge.lengthM;
      const inSun = index.daylight !== 'night' && !edge.covered
        && !index.isShaded(lerp(a, b, (i + 0.5) / count));
      if (inSun) sunM += endM - startM;
      pieces.push({ startM, endM, inSun });
    }
    return { pieces, sunM, sunFraction: edge.lengthM === 0 ? 0 : sunM / edge.lengthM };
  });
  return { ...solarContext(solar, utc, network.area.timeZone), network, daylight: index.daylight, edges };
}

export function sunInSlice(exposure: EdgeExposure, fromM: number, toM: number): number {
  const start = Math.min(fromM, toM);
  const end = Math.max(fromM, toM);
  let sunM = 0;
  for (const piece of exposure.pieces) {
    if (piece.startM >= end) break;
    if (piece.inSun) sunM += Math.max(0, Math.min(end, piece.endM) - Math.max(start, piece.startM));
  }
  return sunM;
}

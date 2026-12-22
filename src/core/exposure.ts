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
/** One fixed instant for the entire walk. Exposures are indexed by edge ID. */
export interface ExposureSnapshot {
  readonly network: Network;
  readonly solar: SunPosition;
  readonly daylight: ShadowIndex['daylight'];
  readonly edges: readonly EdgeExposure[];
}

/** Classify every edge by midpoint sampling of pieces at most five metres long. */
export function exposureAt(network: Network, utc: Date): ExposureSnapshot {
  const { lat, lon } = network.projection.origin;
  return exposureForSun(network, sun(lat, lon, utc));
}

/** Like exposureAt, with a caller-supplied geometric solar position. */
export function exposureForSun(network: Network, solar: SunPosition): ExposureSnapshot {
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
  return { network, solar, daylight: index.daylight, edges };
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

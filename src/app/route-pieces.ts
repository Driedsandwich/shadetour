import type { ExposurePiece, ExposureSnapshot, WalkingRoute } from '../core/index.ts';
import type { AppRoute } from './state.ts';

export function appRoute(route: WalkingRoute, snapshot: ExposureSnapshot): AppRoute {
  const pieces: ExposurePiece[] = [];
  let alongM = 0;
  for (const leg of route.legs) {
    const forward = leg.toM > leg.fromM;
    const low = Math.min(leg.fromM, leg.toM);
    const high = Math.max(leg.fromM, leg.toM);
    const edgePieces = snapshot.edges[leg.edgeId].pieces;
    const ordered = forward ? edgePieces : [...edgePieces].reverse();
    for (const piece of ordered) {
      const start = Math.max(low, piece.startM);
      const end = Math.min(high, piece.endM);
      if (start >= end) continue;
      const endM = alongM + (forward ? end - low : high - start);
      const previous = pieces.at(-1);
      if (previous?.inSun === piece.inSun) {
        pieces[pieces.length - 1] = { ...previous, endM };
      } else {
        pieces.push({ startM: previous?.endM ?? 0, endM, inSun: piece.inSun });
      }
    }
    alongM += leg.lengthM;
  }
  return {
    lengthM: route.lengthM, minutes: route.minutes, sunM: route.sunM, pieces,
    centrelineM: route.centrelineM, insideFootprintM: route.insideFootprintM, unverifiedFootprintM: route.unverifiedFootprintM,
    geometry: route.geometry.map(snapshot.network.projection.project),
  };
}

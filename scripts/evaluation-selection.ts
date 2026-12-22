import type { WalkingRoute } from '../src/core/index.ts';

export function selectWithinDetour(shortest: WalkingRoute, alternatives: readonly WalkingRoute[], maxExtraFraction: number): WalkingRoute {
  let selected = shortest;
  const lengthLimitM = shortest.lengthM * (1 + maxExtraFraction);
  for (const route of alternatives) {
    if (route.lengthM <= lengthLimitM + 1e-8 && route.sunM < selected.sunM - 1e-8) selected = route;
  }
  return selected;
}

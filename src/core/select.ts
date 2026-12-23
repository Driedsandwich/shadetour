/** The longest detour offered by the page and counted by the evaluation, as a share of the shortest route. */
export const MAX_EXTRA_FRACTION = 0.10;

/** Returns the route with the least sun within the detour limit, or the shortest route when none improves on it. */
export function selectWithinDetour<T extends { readonly lengthM: number; readonly sunM: number }>(
  shortest: T, alternatives: readonly T[], maxExtraFraction = MAX_EXTRA_FRACTION,
): T {
  let selected = shortest;
  const lengthLimitM = shortest.lengthM * (1 + maxExtraFraction);
  for (const route of alternatives) {
    if (route.lengthM <= lengthLimitM + 1e-8 && route.sunM < selected.sunM - 1e-8) selected = route;
  }
  return selected;
}

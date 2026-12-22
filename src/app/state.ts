import type { ExposurePiece, MetricBounds, Point, SolarContext, Network, WalkingRoute } from '../core/index.ts';
import { NO_KNOWN_HEIGHTS, SOLAR_DATE_MESSAGE } from '../core/index.ts';

export type Endpoint = { readonly kind: 'corner'; readonly id: string }
  | { readonly kind: 'map'; readonly point: Point };
export type EndpointRole = 'start' | 'end';

export interface RouteInput {
  readonly start: Endpoint | null;
  readonly end: Endpoint | null;
  readonly date: string;
  readonly minute: number;
}

export interface Corner {
  readonly id: string;
  readonly label: string;
  readonly point: Point;
}

export interface Example {
  readonly id: string;
  readonly label: string;
  readonly input: RouteInput;
}

/** The first ring is the exterior, followed by holes. Coordinates are local east/north metres. */
export type MapPolygon = readonly (readonly Point[])[];

export interface MapData {
  readonly label: string;
  readonly heightCoverage: Network['buildings'];
  readonly bounds: Readonly<MetricBounds>;
  readonly streets: readonly (readonly Point[])[];
  readonly buildings: readonly MapPolygon[];
}

export interface Catalogue {
  readonly map: MapData;
  readonly corners: readonly Corner[];
  readonly examples: readonly Example[];
}

export interface Scene extends Omit<SolarContext, 'solar' | 'utc'> {
  readonly utc: string;
  readonly sun: SolarContext['solar'];
  readonly daylight: 'day' | 'low-sun' | 'night';
  /** The union of these polygons represents building cover inside the map bounds. */
  readonly shadows: readonly MapPolygon[];
  readonly shadowMs: number;
}

export interface AppRoute extends Pick<WalkingRoute,
  'lengthM' | 'minutes' | 'sunM' | 'centrelineM' | 'insideFootprintM' | 'unverifiedFootprintM'> {
  readonly geometry: readonly Point[];
  /** Contiguous offsets in metres, in start-to-end walking order. */
  readonly pieces: readonly ExposurePiece[];
}

export interface Comparison {
  readonly shortest: AppRoute;
  readonly alternatives: readonly AppRoute[];
  readonly warnings: readonly string[];
}

export const unsupportedMessages = {
  date: 'Enter a valid calendar date.',
  'solar-date-range': SOLAR_DATE_MESSAGE,
  time: 'Choose a New York time from 06:00 to 20:00 in 15-minute steps.',
  'local-time': 'This time is unavailable on that date in New York. Choose a different time or date.',
  'start-invalid': 'Choose a starting street corner or a valid position on the map.',
  'end-invalid': 'Choose an ending street corner or a valid position on the map.',
  'start-outside': 'The start is outside the map area. Pick a start inside the map or choose a street corner.',
  'end-outside': 'The end is outside the map area. Pick an end inside the map or choose a street corner.',
  'start-unmatched': 'There is no walkable street near the start. Pick a point closer to a street or choose a street corner.',
  'end-unmatched': 'There is no walkable street near the end. Pick a point closer to a street or choose a street corner.',
  example: 'That example is unavailable. Choose an example from the list.',
} as const;

export const errorMessages = {
  'worker-unavailable': 'Background calculation could not start. Try again or open the page in a browser that supports Web Workers.',
  'worker-failed': 'Background calculation stopped. Try again. Reload the page if it keeps stopping.',
  'data-failed': 'The bundled map could not be prepared. Reload the page and try again.',
  'calculation-failed': 'The route or shadows could not be calculated. Try again or choose different inputs.',
} as const;

export const noFindingMessages = {
  'no-known-heights': NO_KNOWN_HEIGHTS,
  disconnected: 'There is no walking route between these points on the bundled map. Choose a different start or end.',
  night: 'It is night in New York. All routes have zero metres in direct sun.',
  'same-point': 'The start and end snap to the same point. Choose a different start or end.',
  'shortest-best': 'The shortest route already has the least modeled direct sun among buildings with known heights, using mapped cover.',
  'no-sampled-alternative': 'A route with less modeled direct sun exists among buildings with known heights, using mapped cover. The sampled weights missed it.',
} as const;

export const progressMessages = {
  map: 'Preparing the bundled map…',
  shadows: 'Calculating building shadows…',
  exposure: 'Calculating sun and shade on streets…',
  routes: 'Comparing walking routes…',
} as const;

export type UnsupportedReason = keyof typeof unsupportedMessages;
export type ErrorReason = keyof typeof errorMessages;
export type NoFindingReason = keyof typeof noFindingMessages;
export type Progress = keyof typeof progressMessages;

export type CalculationOutcome =
  | { readonly status: 'empty'; readonly message: string }
  | { readonly status: 'result'; readonly message: string; readonly comparison: Comparison }
  | { readonly status: 'no-finding'; readonly reason: NoFindingReason; readonly message: string;
      readonly comparison: Comparison | null }
  | { readonly status: 'unsupported-input'; readonly reason: UnsupportedReason; readonly message: string };

export type AppState = {
  readonly input: RouteInput;
  readonly catalogue: Catalogue | null;
  readonly mapTarget: EndpointRole;
  readonly showShadows: boolean;
  readonly scene: Scene | null;
  /** Worker calculation time for the completed input, excluding transfer and rendering. */
  readonly computeMs: number | null;
} & (CalculationOutcome
  | { readonly status: 'working'; readonly progress: Progress; readonly message: string }
  | { readonly status: 'error'; readonly reason: ErrorReason; readonly message: string });

export type AppAction =
  | { readonly type: 'initialize' | 'compare' | 'cancel' | 'clear' }
  | { readonly type: 'load-example'; readonly id: string }
  | { readonly type: 'set-endpoint'; readonly role: EndpointRole; readonly endpoint: Endpoint | null }
  | { readonly type: 'set-map-target'; readonly role: EndpointRole }
  | { readonly type: 'pick-map-point'; readonly point: Point }
  | { readonly type: 'show-shadows'; readonly show: boolean }
  | { readonly type: 'set-date'; readonly date: string }
  | { readonly type: 'set-time'; readonly minute: number };

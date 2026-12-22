/** WGS84 latitude and longitude in decimal degrees, east and north positive. */
export interface GeoPoint { readonly lat: number; readonly lon: number }

/** Axis-aligned geographic bounds in decimal degrees. */
export interface Bbox { readonly south: number; readonly west: number; readonly north: number; readonly east: number }

/** Local east and north coordinates in metres. */
export interface Point { readonly x: number; readonly y: number }

export const radians = Math.PI / 180;
export const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

export function validPoint({ lat, lon }: GeoPoint): boolean {
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
}

export function inBbox(point: GeoPoint, box: Bbox): boolean {
  return point.lat >= box.south && point.lat <= box.north && point.lon >= box.west && point.lon <= box.east;
}

export function lerp(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Short-range projection using WGS84 radii of curvature at the area centre. */
export interface Projection {
  readonly origin: GeoPoint;
  project(point: GeoPoint): Point;
  unproject(point: Point): GeoPoint;
}

export function projectionFor(box: Bbox): Projection {
  const origin = { lat: (box.north + box.south) / 2, lon: (box.east + box.west) / 2 };
  const latitude = origin.lat * radians;
  const radius = 6378137;
  const eccentricitySquared = 0.00669437999014;
  const w = Math.sqrt(1 - eccentricitySquared * Math.sin(latitude) ** 2);
  const metresPerLat = radians * radius * (1 - eccentricitySquared) / w ** 3;
  const metresPerLon = radians * radius * Math.cos(latitude) / w;
  return {
    origin,
    project: (p) => ({ x: (p.lon - origin.lon) * metresPerLon, y: (p.lat - origin.lat) * metresPerLat }),
    unproject: (p) => ({ lat: origin.lat + p.y / metresPerLat, lon: origin.lon + p.x / metresPerLon }),
  };
}

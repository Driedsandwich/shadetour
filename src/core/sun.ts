import { clamp, radians, validPoint } from './geo.ts';

/** Geometric solar centre, in degrees. Azimuth increases clockwise from true north. */
export interface SunPosition { readonly azimuth: number; readonly altitude: number }

export const SOLAR_DATE_MESSAGE = 'Choose a UTC date in years 0001 through 3000 for the solar model.';

export function solarDateSupported(utc: Date): boolean {
  const year = utc.getUTCFullYear();
  return year >= 1 && year <= 3000;
}

const cycle = (degrees: number): number => ((degrees % 360) + 360) % 360;

/**
 * Approximate solar position from a UTC instant. UTC stands in for UT1.
 * Uses the NOAA Solar Calculation Details method for apparent solar longitude,
 * obliquity and equation of time, with no atmospheric refraction correction.
 */
export function sun(lat: number, lon: number, utc: Date): SunPosition {
  const milliseconds = utc.getTime();
  if (!validPoint({ lat, lon }) || !Number.isFinite(milliseconds)) {
    throw new RangeError('Expected a valid coordinate and UTC instant.');
  }
  if (!solarDateSupported(utc)) throw new RangeError(SOLAR_DATE_MESSAGE);

  const julianDay = milliseconds / 86400000 + 2440587.5;
  const t = (julianDay - 2451545) / 36525;
  const meanLongitude = cycle(280.46646 + t * (36000.76983 + t * 0.0003032)) * radians;
  const meanAnomaly = cycle(357.52911 + t * (35999.05029 - 0.0001537 * t)) * radians;
  const eccentricity = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  const centre = Math.sin(meanAnomaly) * (1.914602 - t * (0.004817 + 0.000014 * t))
    + Math.sin(2 * meanAnomaly) * (0.019993 - 0.000101 * t) + Math.sin(3 * meanAnomaly) * 0.000289;
  const omega = (125.04 - 1934.136 * t) * radians;
  const longitude = meanLongitude + (centre - 0.00569 - 0.00478 * Math.sin(omega)) * radians;
  const meanObliquity = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60;
  const obliquity = (meanObliquity + 0.00256 * Math.cos(omega)) * radians;
  const declination = Math.asin(Math.sin(obliquity) * Math.sin(longitude));
  const y = Math.tan(obliquity / 2) ** 2;
  const equation = y * Math.sin(2 * meanLongitude) - 2 * eccentricity * Math.sin(meanAnomaly)
    + 4 * eccentricity * y * Math.sin(meanAnomaly) * Math.cos(2 * meanLongitude)
    - y * y / 2 * Math.sin(4 * meanLongitude) - 1.25 * eccentricity ** 2 * Math.sin(2 * meanAnomaly);

  const utcDegrees = ((milliseconds % 86400000) / 86400000) * 360;
  const hourAngle = (cycle(utcDegrees + equation / radians + lon) - 180) * radians;
  const phi = lat * radians;
  const east = -Math.cos(declination) * Math.sin(hourAngle);
  const north = Math.sin(declination) * Math.cos(phi) - Math.cos(declination) * Math.cos(hourAngle) * Math.sin(phi);
  const up = Math.sin(declination) * Math.sin(phi) + Math.cos(declination) * Math.cos(hourAngle) * Math.cos(phi);
  return { azimuth: cycle(Math.atan2(east, north) / radians), altitude: Math.asin(clamp(up, -1, 1)) / radians };
}

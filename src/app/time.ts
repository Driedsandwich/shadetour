export const FIRST_MINUTE = 6 * 60;
export const LAST_MINUTE = 20 * 60;
export const STEP_MINUTES = 15;

export function formatTime(minute: number): string {
  return [
    Math.floor(minute / 60).toString().padStart(2, '0'),
    (minute % 60).toString().padStart(2, '0'),
  ].join(':');
}

const newYorkOffset = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  timeZoneName: 'longOffset',
});

function offsetAt(instant: number): number {
  const zone = newYorkOffset.formatToParts(instant).find(({ type }) => type === 'timeZoneName')?.value;
  const match = /^GMT([+-])(\d\d):(\d\d)(?::(\d\d))?$/.exec(zone ?? '');
  if (!match) throw new Error('New York time is unavailable.');
  const seconds = Number(match[2]) * 3600 + Number(match[3]) * 60 + Number(match[4] ?? 0);
  return (match[1] === '-' ? -1 : 1) * seconds * 1000;
}

/** Convert an unambiguous daytime wall time using the offset at the resulting instant. */
export function newYorkInstant(date: string, minute: number): Date | 'date' | 'time' | 'local-time' {
  const midnight = new Date(date + 'T00:00:00Z');
  if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(midnight.getTime())
    || midnight.toISOString().slice(0, 10) !== date) return 'date';
  if (!Number.isInteger(minute) || minute < FIRST_MINUTE || minute > LAST_MINUTE
    || minute % STEP_MINUTES !== 0) return 'time';

  const wall = midnight.getTime() + minute * 60_000;
  const oneDay = 24 * 60 * 60_000;
  const offsets = new Set([offsetAt(wall - oneDay), offsetAt(wall + oneDay)]);
  const instants = [...offsets].map((offset) => wall - offset)
    .filter((instant) => instant + offsetAt(instant) === wall);
  return instants.length === 1 ? new Date(instants[0]) : 'local-time';
}

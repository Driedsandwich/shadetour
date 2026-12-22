import { readFile } from 'node:fs/promises';
import { buildNetwork, buildingHeightStats, compareRoutes, exposureAt, loadArea, parseUtc, solarDateSupported, SOLAR_DATE_MESSAGE } from './core/index.ts';
import type { GeoPoint, RouteMode } from './core/index.ts';
import { validPoint } from './core/geo.ts';

const usage = [
  'shade stats [--area FILE] [--json]',
  'shade route --from LAT,LON --to LAT,LON --utc YYYY-MM-DDTHH:mm:ssZ',
  '            [--mode shade|winter] [--area FILE] [--json]',
];
const args = process.argv.slice(2);
const json = args.includes('--json');

function output(value: unknown, human: string): void {
  console.log(json ? JSON.stringify(value) : human);
}

function failure(code: number, kind: string, message: string): void {
  if (json) output({ status: 'error', kind, message, exitCode: code }, message);
  else console.error(message);
  process.exitCode = code;
}

function coordinate(value: string | undefined): GeoPoint {
  const fields = value?.split(',');
  const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
  if (!fields || fields.length !== 2 || fields.some((field) => !decimal.test(field.trim()))) {
    throw new Error('Expected LAT,LON coordinates in decimal degrees.');
  }
  const point = { lat: Number(fields[0]), lon: Number(fields[1]) };
  if (!validPoint(point)) throw new Error('Invalid latitude or longitude.');
  return point;
}

async function main(): Promise<void> {
  const command = args[0];
  if (command === '--help' || command === 'help' || args.length === 0) {
    output({ commands: usage }, usage.join('\n'));
    return;
  }
  const known = command === 'route' ? ['--area', '--from', '--to', '--utc', '--mode']
    : command === 'stats' ? ['--area'] : undefined;
  if (!known) {
    failure(2, 'usage', 'Expected stats or route. Use --help for usage.');
    return;
  }

  let from: GeoPoint | undefined;
  let to: GeoPoint | undefined;
  let instant: Date | undefined;
  let mode: RouteMode = 'shade';
  const flags = new Map<string, string>();
  try {
    for (let i = 1; i < args.length; i++) {
      const flag = args[i];
      if (flag === '--json') continue;
      const value = args[++i];
      if (!known.includes(flag) || !value || value.startsWith('--') || flags.has(flag)) throw new Error('Invalid or duplicate option.');
      flags.set(flag, value);
    }
    if (command === 'route') {
      from = coordinate(flags.get('--from'));
      to = coordinate(flags.get('--to'));
      instant = parseUtc(flags.get('--utc') ?? '');
      if (!solarDateSupported(instant)) throw new RangeError(SOLAR_DATE_MESSAGE);
      const requested = flags.get('--mode') ?? 'shade';
      if (requested !== 'shade' && requested !== 'winter') throw new Error('Mode must be shade or winter.');
      mode = requested;
    }
  } catch (error) {
    failure(2, 'usage', error instanceof Error ? error.message : 'Invalid arguments.');
    return;
  }

  try {
    const input = flags.get('--area') ?? new URL('../data/area.json', import.meta.url);
    const area = loadArea(JSON.parse(await readFile(input, 'utf8')));
    const { source, label, attribution, bbox, fetchedAt } = area;
    const metadata = { source, label, attribution, bbox, fetchedAt, buildings: buildingHeightStats(area) };
    if (!from || !to || !instant) {
      const coverage = metadata.buildings.explicitShare;
      output({ status: 'ok', ...metadata }, [
        label, attribution,
        coverage === null ? 'No buildings.' : `${metadata.buildings.height}/${metadata.buildings.total} buildings with explicit heights (${(coverage * 100).toFixed(1)}%).`,
        `${metadata.buildings.levels} estimated from levels. ${metadata.buildings.unknown} unknown.`,
      ].join('\n'));
      return;
    }

    const snapshot = exposureAt(buildNetwork(area), instant);
    const result = compareRoutes(snapshot, from, to, { mode });
    const value = { ...metadata, utc: instant.toISOString(), solar: snapshot.solar, daylight: snapshot.daylight, ...result };
    if (result.status === 'no-route') {
      output(value, `No route (${result.reason}).`);
      process.exitCode = 3;
      return;
    }
    const lines = [result.shortest, ...result.alternatives].map((route) =>
      `k=${route.k}  ${route.lengthM.toFixed(1)} m  ${route.minutes.toFixed(1)} min  ${route.sunM.toFixed(1)} m in sun`);
    output(value, [result.message, ...lines, ...result.warnings, attribution].join('\n'));
  } catch {
    failure(1, 'data', 'The area could not be loaded or processed.');
  }
}

await main();

import { readFile } from 'node:fs/promises';
import { buildNetwork, buildingHeightStats, compareRoutes, exposureAt, buildingHeightDescription, loadArea, parseInstant, solarDateSupported, solarDescription, SOLAR_DATE_MESSAGE } from './core/index.ts';
import type { GeoPoint, RouteMode } from './core/index.ts';
import { validPoint } from './core/geo.ts';

const usage = [
  'shade stats [--area FILE] [--json]',
  'shade route --from LAT,LON --to LAT,LON --utc ISO_INSTANT',
  '            [--mode shade|winter] [--area FILE] [--json]',
];
const args = process.argv.slice(2);
const json = args.includes('--json');
while (args[0] === '--json') args.shift();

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
      const arg = args[i];
      if (arg === '--json') continue;
      const separator = arg.indexOf('=');
      const flag = separator < 0 ? arg : arg.slice(0, separator);
      const value = separator < 0 ? args[++i] : arg.slice(separator + 1);
      if (!known.includes(flag) || !value || (separator < 0 && value.startsWith('--')) || flags.has(flag)) {
        throw new Error('Invalid or duplicate option.');
      }
      flags.set(flag, value);
    }
    if (command === 'route') {
      from = coordinate(flags.get('--from'));
      to = coordinate(flags.get('--to'));
      instant = parseInstant(flags.get('--utc') ?? '');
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
    let contents: string;
    try {
      contents = await readFile(input, 'utf8');
    } catch (error) {
      throw new Error((error as NodeJS.ErrnoException).code === 'ENOENT' ? 'Area file not found.' : 'The area file could not be read.');
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(contents);
    } catch {
      throw new Error('The area file is not JSON.');
    }
    const area = loadArea(parsed);
    const { source, label, attribution, bbox, fetchedAt, osmBaseAt, timeZone } = area;
    const metadata = { source, label, attribution, bbox, fetchedAt, osmBaseAt, timeZone: timeZone ?? null };
    const buildings = buildingHeightStats(area);
    if (!from || !to || !instant) {
      const coverage = buildings.explicitShare;
      output({ status: 'ok', ...metadata, buildings }, [
        label, attribution,
        coverage === null ? 'No buildings.' : `${buildings.height}/${buildings.total} buildings with explicit heights (${(coverage * 100).toFixed(1)}%).`,
        `${buildings.levels} estimated from levels. ${buildingHeightDescription(buildings)}`,
      ].join('\n'));
      return;
    }

    const snapshot = exposureAt(buildNetwork(area), instant);
    const result = compareRoutes(snapshot, from, to, { mode });
    const value = { ...metadata, ...result };
    const context = [solarDescription(result), buildingHeightDescription(result.buildings)];
    if (result.status !== 'ok') {
      output(value, [result.message, ...context].join('\n'));
      process.exitCode = 3;
      return;
    }
    const lines = [result.shortest, ...result.alternatives].map((route) =>
      `k=${route.k}  ${route.lengthM.toFixed(1)} m  ${route.minutes.toFixed(1)} min  ${route.sunM.toFixed(1)} m in sun`
      + `  ${route.centrelineM.toFixed(1)} m on street centrelines`
      + `  ${route.insideFootprintM.toFixed(1)} m inside footprints (${route.unverifiedFootprintM.toFixed(1)} m with unverified cover)`);
    output(value, [result.message, ...context, ...lines, ...result.warnings, attribution].join('\n'));
  } catch (error) {
    failure(1, 'data', error instanceof Error ? error.message : 'The area could not be loaded or processed.');
  }
}

await main();

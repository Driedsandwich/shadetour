// Writes the sun or shade answer at sampled street points as JSON, for crosscheck.py.
import { readFileSync } from 'node:fs';
import { loadArea } from '../../src/core/area.ts';
import { exposureAt } from '../../src/core/exposure.ts';
import { buildNetwork } from '../../src/core/graph.ts';

const times = ['2026-07-21T13:00:00Z', '2026-07-21T16:00:00Z', '2026-07-21T20:00:00Z', '2026-12-22T17:00:00Z'];
const network = buildNetwork(loadArea(JSON.parse(readFileSync(new URL('../../data/area.json', import.meta.url), 'utf8'))));
const samples = times.map((time) => {
  const result = exposureAt(network, new Date(time));
  const points: [number, number, boolean][] = [];
  network.edges.forEach((edge, index) => {
    // Every seventh street edge, without covered ways or footprints of unknown height.
    if (index % 7 || edge.covered || (result.edges[index].unverifiedFootprintM ?? 0) > 0) return;
    const pieces = result.edges[index].pieces;
    if (!pieces.length) return;
    const middle = pieces.length >> 1;
    const along = (middle + .5) / pieces.length;
    const from = network.nodes[edge.from];
    const to = network.nodes[edge.to];
    const { lon, lat } = network.projection.unproject({ x: from.x + (to.x - from.x) * along, y: from.y + (to.y - from.y) * along });
    points.push([lon, lat, pieces[middle].inSun]);
  });
  return { time, points };
});
process.stdout.write(JSON.stringify(samples));

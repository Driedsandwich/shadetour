import { lerp } from './geo.ts';
import type { Point } from './geo.ts';

export type Ring = readonly Point[];
export type Interval = readonly [start: number, end: number];
const epsilon = 1e-8;

function contains(rings: readonly Ring[], { x, y }: Point): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const [a, b] = [ring[i - 1], ring[i]];
      if (y < Math.min(a.y, b.y) - epsilon || y > Math.max(a.y, b.y) + epsilon) continue;
      if (Math.abs(a.y - b.y) <= epsilon) {
        if (Math.abs(y - a.y) <= epsilon && x >= Math.min(a.x, b.x) - epsilon && x <= Math.max(a.x, b.x) + epsilon) return true;
        continue;
      }
      const crossX = a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y);
      if (Math.abs(x - crossX) <= epsilon) return true;
      if ((a.y > y) !== (b.y > y) && x < crossX) inside = !inside;
    }
  }
  return inside;
}

export function footprintIndex(polygons: readonly (readonly Ring[])[]) {
  const boxes = polygons.map((rings) => {
    const box = { rings, minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
    for (const point of rings[0]) {
      box.minX = Math.min(box.minX, point.x);
      box.maxX = Math.max(box.maxX, point.x);
      box.minY = Math.min(box.minY, point.y);
      box.maxY = Math.max(box.maxY, point.y);
    }
    return box;
  });
  return {
    /** Return normalized intervals inside the union of the solid footprints. */
    intervals(a: Point, b: Point): Interval[] {
      const minX = Math.min(a.x, b.x);
      const maxX = Math.max(a.x, b.x);
      const minY = Math.min(a.y, b.y);
      const maxY = Math.max(a.y, b.y);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const length2 = dx * dx + dy * dy;
      const hits: Interval[] = [];
      for (const box of boxes) {
        if (box.maxX < minX - epsilon || box.minX > maxX + epsilon ||
          box.maxY < minY - epsilon || box.minY > maxY + epsilon) continue;
        const cuts = [0, 1];
        for (const ring of box.rings) {
          for (let i = 1; i < ring.length; i++) {
            const p = ring[i - 1];
            const q = ring[i];
            const u = p.x - a.x;
            const v = p.y - a.y;
            const sx = q.x - p.x;
            const sy = q.y - p.y;
            const determinant = dx * sy - dy * sx;
            if (Math.abs(determinant) > epsilon) {
              const t = (u * sy - v * sx) / determinant;
              const s = (u * dy - v * dx) / determinant;
              if (t > 0 && t < 1 && s >= -epsilon && s <= 1 + epsilon) cuts.push(t);
            } else if (length2 > 0 && Math.abs(u * dy - v * dx) <= epsilon) {
              for (const point of [p, q]) {
                const t = ((point.x - a.x) * dx + (point.y - a.y) * dy) / length2;
                if (t > 0 && t < 1) cuts.push(t);
              }
            }
          }
        }
        cuts.sort((x, y) => x - y);
        for (let i = 1; i < cuts.length; i++) {
          const [lo, hi] = [cuts[i - 1], cuts[i]];
          if (hi > lo && contains(box.rings, lerp(a, b, (lo + hi) / 2))) hits.push([lo, hi]);
          // A single touch also matters when deciding whether a modeled sidewalk is clear.
          if (contains(box.rings, lerp(a, b, hi))) hits.push([hi, hi]);
        }
        if (contains(box.rings, a)) hits.push([0, 0]);
      }
      hits.sort(([x], [y]) => x - y);
      const merged: Interval[] = [];
      for (const [lo, hi] of hits) {
        const previous = merged.at(-1);
        if (previous && previous[1] >= lo) merged[merged.length - 1] = [previous[0], Math.max(previous[1], hi)];
        else merged.push([lo, hi]);
      }
      return merged;
    },
  };
}

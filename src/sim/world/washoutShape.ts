import type { GullyInfo, GullySegment } from './features';

/**
 * The shape of a washout's lips and floor as they wear (v2.40). Each lip starts square; cars
 * rolling over its edge round it off into a slope, and wheels spinning at it dig a hole at
 * its foot and cut the edge back square. Shared by the colliders and the drawing, so the
 * wheels feel the shape you see.
 */

/** How far each lip reaches back from the gap (m): far enough to cover the cut heightfield. */
export const LIP_WIDTH = 3.2;
/**
 * Where each lip is cut into separate solids back from the gap (m), so its top can follow the
 * ground; the edge rounds within the first.
 */
export const LIP_STEPS = [0, 1, 2, LIP_WIDTH];
/** Length of each piece of lip and floor along the washout (m), worn on its own. */
export const SEGMENT_LENGTH = 1.5;
/** A fully rounded edge is cut back this far from the gap (m)... */
export const ROUND_RUN = 0.9;
/** ...and down this share of the washout's depth. */
export const ROUND_DROP = 0.75;
/** Width of the hole dug at the foot of a lip (m). */
export const SCOUR_WIDTH = 0.55;
/** The floor sits this far above the heightfield cut under it, so the two never flicker. */
const FLOOR_LIFT = 0.02;
/** Facets in a rounded edge. */
const ROUND_FACETS = 5;

/** Deepest hole that can be dug at the foot of a lip (m). */
export function scourDepth(depth: number): number {
  return depth * 0.5;
}

/** How worn one lip is: `round` 0 square .. 1 a slope; `scour` 0 none .. 1 the deepest hole. */
export interface LipWear {
  round: number;
  scour: number;
}

/** A convex solid: points in world space (x, y, z) and its faces, wound outwards. */
export interface Hull {
  points: Float32Array;
  faces: number[][];
}

/** A point `along` the washout and `lat` across it (signed, + towards side 1), to world x, z. */
export function washoutPoint(g: GullyInfo, along: number, lat: number): [number, number] {
  return [g.def.x + g.dirX * along - g.dirZ * lat, g.def.z + g.dirZ * along + g.dirX * lat];
}

/** World x, z to [along, lat] for this washout. */
export function washoutLocal(g: GullyInfo, x: number, z: number): [number, number] {
  const dx = x - g.def.x;
  const dz = z - g.def.z;
  return [dx * g.dirX + dz * g.dirZ, -dx * g.dirZ + dz * g.dirX];
}

/**
 * A prism from two matching outlines across the washout, at the segment's start and end.
 * Each outline is [lat, y] pairs going round the shape.
 */
function prism(g: GullyInfo, seg: GullySegment, ends: [number, number][][]): Hull {
  const n = ends[0].length;
  const points = new Float32Array(n * 2 * 3);
  for (let e = 0; e < 2; e++) {
    const a = e === 0 ? seg.a0 : seg.a1;
    ends[e].forEach(([lat, y], i) => {
      const [x, z] = washoutPoint(g, a, lat);
      points.set([x, y, z], (e * n + i) * 3);
    });
  }
  const faces: number[][] = [
    Array.from({ length: n }, (_, i) => i),
    Array.from({ length: n }, (_, i) => n + i),
  ];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    faces.push([i, j, n + j, n + i]);
  }
  // Wind each face outwards from the middle of the solid.
  let cx = 0,
    cy = 0,
    cz = 0;
  for (let i = 0; i < n * 2; i++) {
    cx += points[i * 3];
    cy += points[i * 3 + 1];
    cz += points[i * 3 + 2];
  }
  cx /= n * 2;
  cy /= n * 2;
  cz /= n * 2;
  for (const f of faces) {
    // Newell's normal, then compare with the way out from the middle.
    let nx = 0,
      ny = 0,
      nz = 0,
      fx = 0,
      fy = 0,
      fz = 0;
    for (let k = 0; k < f.length; k++) {
      const p = f[k] * 3;
      const q = f[(k + 1) % f.length] * 3;
      nx += (points[p + 1] - points[q + 1]) * (points[p + 2] + points[q + 2]);
      ny += (points[p + 2] - points[q + 2]) * (points[p] + points[q]);
      nz += (points[p] - points[q]) * (points[p + 1] + points[q + 1]);
      fx += points[p];
      fy += points[p + 1];
      fz += points[p + 2];
    }
    fx = fx / f.length - cx;
    fy = fy / f.length - cy;
    fz = fz / f.length - cz;
    if (nx * fx + ny * fy + nz * fz < 0) f.reverse();
  }
  return { points, faces };
}

/** Lowest ground at the segment's lips, less the washout's depth and room for the hole. */
function base(g: GullyInfo, seg: GullySegment): number {
  const lows = [...seg.tops.flat(2), ...seg.edges.flat()];
  return Math.min(...lows) - g.def.depth - scourDepth(g.def.depth);
}

/**
 * One lip of a segment (`side` 0 or 1), its edge rounded by `round` (0..1): a solid for each
 * step back from the gap, so its top follows the ground across the lip.
 */
export function lipHulls(g: GullyInfo, seg: GullySegment, side: 0 | 1, round: number): Hull[] {
  const sgn = side === 0 ? -1 : 1;
  const half = g.def.gap / 2;
  const bottom = base(g, seg) - 0.3;
  const run = ROUND_RUN * round;
  const drop = ROUND_DROP * g.def.depth * round;
  const hulls: Hull[] = [];
  for (let p = 0; p + 1 < LIP_STEPS.length; p++) {
    const u0 = LIP_STEPS[p];
    const u1 = LIP_STEPS[p + 1];
    const ends = seg.tops.map((t) => {
      const [h0, h1] = [t[side][p], t[side][p + 1]];
      const out: [number, number][] = [[sgn * (half + u0), bottom]];
      if (p > 0 || round < 0.01) out.push([sgn * (half + u0), h0]);
      else {
        const top = (u: number) => h0 + ((h1 - h0) * u) / u1;
        for (let j = 0; j <= ROUND_FACETS; j++) {
          // A quarter ellipse from the face (run back, drop down) to the top.
          const th = (j / ROUND_FACETS) * (Math.PI / 2);
          const u = run * (1 - Math.cos(th));
          out.push([sgn * (half + u), top(u) - drop * (1 - Math.sin(th))]);
        }
      }
      out.push([sgn * (half + u1), h1], [sgn * (half + u1), bottom]);
      return out;
    });
    hulls.push(prism(g, seg, ends));
  }
  return hulls;
}

/** The floor of a segment between its lips, dug down at the foot of each by `scour` (0..1). */
export function floorHull(g: GullyInfo, seg: GullySegment, scour: [number, number]): Hull {
  const half = g.def.gap / 2;
  const deep = scourDepth(g.def.depth);
  const bottom = base(g, seg) - 0.15;
  const w = Math.min(SCOUR_WIDTH, half * 0.9);
  const ends = seg.edges.map(([l, r]) => {
    const fl = l - g.def.depth + FLOOR_LIFT;
    const fr = r - g.def.depth + FLOOR_LIFT;
    const f = (lat: number) => fl + ((fr - fl) * (lat + half)) / (2 * half);
    const out: [number, number][] = [
      [-half, bottom],
      [-half, fl - deep * scour[0]],
      [-half + w, f(-half + w)],
      [half - w, f(half - w)],
      [half, fr - deep * scour[1]],
      [half, bottom],
    ];
    return out;
  });
  return prism(g, seg, ends);
}

/** Height of the step a wheel at the foot of a lip must climb (m), for tests and notes. */
export function stepHeight(depth: number, wear: LipWear): number {
  return depth * (1 - ROUND_DROP * wear.round) + scourDepth(depth) * wear.scour;
}

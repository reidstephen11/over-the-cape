import type { GullyInfo, GullySegment } from './features';

/**
 * The shape of a washout's lips as they wear (v2.41). Each lip starts as the box it has always
 * been; cars driving its edge round it off into a slope, and wheels spinning at it cut it
 * back square. The rounded outline is shared by the colliders and the drawing, so the wheels
 * feel the shape you see.
 */

/** A fully rounded edge is cut back this far from the gap (m)... */
export const ROUND_RUN = 0.9;
/** ...and down this share of the washout's depth. */
export const ROUND_DROP = 0.75;
/** Facets in a rounded edge. */
const ROUND_FACETS = 5;

/**
 * A lip's outline across the washout, as [lat, y] points: the foot of its face, the top of
 * its face (the edge), its top at the outer side, and the bottom there.
 */
export type LipSection = [[number, number], [number, number], [number, number], [number, number]];

/**
 * The outline of a lip box (centred `off` across the washout, on side `sgn`), as the
 * collider turns it (src/sim/physics.ts `boxQuat`: roll about the box's own z, then yaw).
 */
export function boxSection(
  box: { y: number; hx: number; hy: number; roll?: number },
  off: number,
  sgn: number,
): LipSection {
  const r = box.roll ?? 0;
  // The box's local +x runs towards side 0 (across = -x), its local y up.
  const at = (x: number, y: number): [number, number] => [
    off - (x * Math.cos(r) - y * Math.sin(r)),
    box.y + x * Math.sin(r) + y * Math.cos(r),
  ];
  const ib = at(sgn * box.hx, -box.hy);
  const it = at(sgn * box.hx, box.hy);
  const ot = at(-sgn * box.hx, box.hy);
  const ob = at(-sgn * box.hx, -box.hy);
  return [ib, it, ot, ob];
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

/** One lip of a segment (`side` 0 or 1), its edge rounded by `round` (0..1). */
export function lipHull(g: GullyInfo, seg: GullySegment, side: 0 | 1, round: number): Hull {
  const [ib, it, ot, ob] = seg.lips[side];
  const outline: [number, number][] = [ib];
  if (round < 0.01) outline.push(it);
  else {
    // A quarter ellipse from the face (`drop` down it) round to the top (`run` back along it).
    const run = ROUND_RUN * round;
    const drop = ROUND_DROP * g.def.depth * round;
    const unit = (to: [number, number]) => {
      const d = Math.hypot(to[0] - it[0], to[1] - it[1]);
      return [(to[0] - it[0]) / d, (to[1] - it[1]) / d];
    };
    const [tx, ty] = unit(ot);
    const [fx, fy] = unit(ib);
    for (let j = 0; j <= ROUND_FACETS; j++) {
      const th = (j / ROUND_FACETS) * (Math.PI / 2);
      const back = run * (1 - Math.cos(th));
      const down = drop * (1 - Math.sin(th));
      outline.push([it[0] + tx * back + fx * down, it[1] + ty * back + fy * down]);
    }
  }
  outline.push(ot, ob);
  return prism(g, seg, [outline, outline]);
}
/** Height of the step a wheel at the foot of a lip must climb (m), for tests and notes. */
export function stepHeight(depth: number, round: number): number {
  return depth * (1 - ROUND_DROP * round);
}

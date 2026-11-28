import type { GullyInfo } from './features';
import { ROUND_RUN, washoutLocal } from './washoutShape';

/**
 * How the washouts' edges have worn over the run (v2.42). A wheel rolling over a lip's edge,
 * or pushing steadily against it without spinning, wears it round, so the more an edge is
 * driven the easier it gets. A wheel spinning at a lip, on the floor at its foot or scrabbling
 * on its edge, cuts it back square, so an edge you spin at gets harder again. Kept for the
 * whole run, through restarts from camp.
 */

/** Rounding per metre a wheel rolls, not spinning, across a lip's edge. */
export const ROUND_PER_M = 0.12;
/** Rounding cut away per second by a fully spinning wheel at a lip. */
export const SHARPEN_PER_S = 0.08;
/**
 * Rounding per second by a wheel pushing steadily, without spinning, against a lip: the edge
 * crumbles under it, so a patient driver gets through a fresh washout in a minute or so.
 */
export const PUSH_PER_S = 0.02;
/**
 * A lip keeps its square shape until it is this far worn, so a car that only drops in once
 * leaves it as it was.
 */
export const SHOWS_FROM = 0.1;
/** A quarter throttle or more pushes as hard as it can without spinning. */
const PUSH_THROTTLE = 0.25;
/** Above this throttle, a stalled wheel is driven hard enough to dig rather than push. */
const HARD_THROTTLE = 0.5;
/** Pushing counts at this speed (m/s) or slower; faster, the wheel is rolling across the floor. */
const PUSH_SPEED = 0.5;
/** Share of a wheel's wear given to the segment either side of the one it is on. */
const SPREAD = 0.5;
/** Spin below this share is the tyre working normally, and digs nothing. */
const SPIN_FROM = 0.3;
/** The edge zone: this far back from where the edge now starts (m). */
const EDGE_ZONE = 0.35;
/** A segment's shape is remade when its wear moves this much since the last time. */
const REBUILD_STEP = 0.04;

/** A washout lip's collider: which gully, which side, and the segments it covers. */
export interface WashoutPiece {
  gully: number;
  side: 0 | 1;
  /** Indices into the gully's `segments` (one, or the two halves of an unworn box). */
  segs: number[];
}

export class WashoutWear {
  /** [gully][segment][side]: how round each lip is now (0 square .. 1 a slope). */
  private readonly now: number[][][];
  /** The rounding the shapes were last made with (0 until it shows). */
  private readonly built: number[][][];
  private readonly pieces = new Map<number, WashoutPiece>();
  /** The ground's collider: a wheel on it inside a washout's gap is on the floor. */
  terrainHandle = -1;
  private readonly dirty = new Set<string>();
  /** Bumped whenever a segment's shape changes, for the drawing. */
  version = 0;

  constructor(readonly gullies: readonly GullyInfo[]) {
    const fresh = () => gullies.map((g) => g.segments.map(() => [0, 0]));
    this.now = fresh();
    this.built = fresh();
  }

  /** The rounding a lip's shape is made with (in steps, so colliders aren't remade every frame). */
  shapeRound(gully: number, seg: number, side: 0 | 1): number {
    return this.built[gully][seg][side];
  }

  /** How round a lip is now. */
  round(gully: number, seg: number, side: 0 | 1): number {
    return this.now[gully][seg][side];
  }

  /** Set a lip's rounding straight away (tests, and the test hook). */
  set(gully: number, seg: number, side: 0 | 1, round: number): void {
    this.now[gully][seg][side] = clamp01(round);
    this.settle(gully, seg);
  }

  register(handle: number, piece: WashoutPiece): void {
    this.pieces.set(handle, piece);
  }

  unregister(handle: number): void {
    this.pieces.delete(handle);
  }

  /** The segment of a washout whose gap (x, z) is in, if any: [gully, segment, lat]. */
  floorAt(x: number, z: number): [number, number, number] | null {
    for (let gi = 0; gi < this.gullies.length; gi++) {
      const g = this.gullies[gi];
      const [along, lat] = washoutLocal(g, x, z);
      if (Math.abs(lat) >= g.def.gap / 2) continue;
      const k = g.segments.findIndex((s) => along >= s.a0 && along < s.a1);
      if (k >= 0) return [gi, k, lat];
    }
    return null;
  }

  /** Segments whose shapes need remaking, as [gully, segment], once each. */
  takeDirty(): [number, number][] {
    const out = [...this.dirty].map((k) => k.split(',').map(Number) as [number, number]);
    this.dirty.clear();
    return out;
  }

  /**
   * A wheel on the collider `handle` at (x, z) for `dt` s, spinning `spin` (0..1) with the car
   * moving at `speed` m/s and the driver's foot at `throttle` (0..1), driving the way (dx, dz)
   * (the car's nose, or its tail in reverse). Does nothing unless the wheel is on a washout's
   * lip, or on the ground in its gap.
   */
  work(
    handle: number,
    x: number,
    z: number,
    dx: number,
    dz: number,
    spin: number,
    speed: number,
    throttle: number,
    dt: number,
  ): void {
    const piece = this.pieces.get(handle);
    let gi: number;
    let k: number;
    let lat: number;
    let side: 0 | 1;
    if (piece) {
      gi = piece.gully;
      const g = this.gullies[gi];
      let along: number;
      [along, lat] = washoutLocal(g, x, z);
      k = piece.segs.find((s) => along >= g.segments[s].a0 && along < g.segments[s].a1) ?? piece.segs[0];
      side = piece.side;
      // Only near the edge: further back the lip is just ground.
      if (Math.abs(lat) - g.def.gap / 2 > ROUND_RUN * this.now[gi][k][side] + EDGE_ZONE) return;
    } else {
      const at = handle === this.terrainHandle ? this.floorAt(x, z) : null;
      if (!at) return;
      [gi, k, lat] = at;
      // At the foot of the lip the wheel is driving at (the nearer one if it drives along the
      // washout).
      const g = this.gullies[gi];
      const across = -dx * g.dirZ + dz * g.dirX;
      side = Math.abs(across) > 0.3 ? (across < 0 ? 0 : 1) : lat < 0 ? 0 : 1;
    }
    // Spinning digs the edge back square; so does a wheel held stalled under more than half
    // throttle, which the tyre's slip alone understates against a wall.
    const stalled = Math.abs(speed) < PUSH_SPEED;
    const digging = Math.max(
      0,
      (spin - SPIN_FROM) / (1 - SPIN_FROM),
      stalled ? (throttle - HARD_THROTTLE) / (1 - HARD_THROTTLE) : 0,
    );
    const pushing =
      digging === 0 && stalled && throttle > 0 ? PUSH_PER_S * Math.min(1, throttle / PUSH_THROTTLE) : 0;
    // Only a wheel up on the lip rolls across its edge.
    const rolling = piece ? ROUND_PER_M * Math.abs(speed) * (1 - Math.min(1, spin)) : 0;
    const change = rolling + pushing - SHARPEN_PER_S * digging;
    if (change === 0) return;
    // The edge gives way over more than a tyre's width: half as much either side.
    const segs = this.now[gi];
    for (let j = k - 1; j <= k + 1; j++) {
      if (j < 0 || j >= segs.length) continue;
      segs[j][side] = clamp01(segs[j][side] + change * (j === k ? 1 : SPREAD) * dt);
      this.settle(gi, j);
    }
  }

  /** Mark the segment for remaking once its rounding has moved far enough from its shape. */
  private settle(gully: number, seg: number): void {
    let moved = false;
    for (const side of [0, 1] as const) {
      const n = this.now[gully][seg][side];
      const shown = n < SHOWS_FROM ? 0 : n;
      const b = this.built[gully][seg][side];
      if (shown === b) continue;
      // Reaching either end counts too, so a fully worn edge gets its final shape.
      if (Math.abs(shown - b) >= REBUILD_STEP || shown === 0 || shown === 1) {
        this.built[gully][seg][side] = shown;
        moved = true;
      }
    }
    if (!moved) return;
    this.dirty.add(`${gully},${seg}`);
    this.version++;
  }
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

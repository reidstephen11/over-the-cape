import type { GullyInfo } from './features';
import { ROUND_RUN, washoutLocal, type LipWear } from './washoutShape';

/**
 * How the washouts' edges have worn over the run (v2.40). A wheel rolling over a lip's edge
 * wears it round, so the more an edge is driven the easier it gets; a wheel spinning at a
 * lip, on the floor at its foot or scrabbling on its edge, digs a hole at the foot and cuts
 * the edge back square, so the more it is dug the harder it gets. Kept for the whole run,
 * through restarts from camp.
 */

/** Rounding per metre a wheel rolls, not spinning, across a lip's edge. */
export const ROUND_PER_M = 0.12;
/** Hole dug per second by a fully spinning wheel at the foot of a lip. */
export const DIG_PER_S = 0.1;
/** Rounding cut away per second by a fully spinning wheel at a lip. */
export const SHARPEN_PER_S = 0.08;
/**
 * Rounding per second by a wheel pushing steadily, without spinning, against the foot
 * of a lip: the edge crumbles under it, so a patient driver gets through in about 40 s a wheel.
 */
export const PUSH_PER_S = 0.02;
/** A quarter throttle or more pushes as hard as it can without spinning. */
const PUSH_THROTTLE = 0.25;
/** Pushing counts at this speed (m/s) or slower; faster, the wheel is rolling across the floor. */
const PUSH_SPEED = 0.5;
/** Share of a wheel's wear given to the segment either side of the one it is on. */
const SPREAD = 0.5;
/** Spin below this share is the tyre working normally, and digs nothing. */
const SPIN_FROM = 0.3;
/** The edge zone: this far back from where the edge now starts (m). */
const EDGE_ZONE = 0.35;
/** A segment's solid shapes are remade when its wear moves this much since the last time. */
const REBUILD_STEP = 0.04;

/** Which piece of a washout a collider is. */
export interface WashoutPiece {
  gully: number;
  /** Index into the gully's `segments`. */
  seg: number;
  /** A lip (side 0 or 1), or the floor between them. */
  part: 0 | 1 | 'floor';
}

export class WashoutWear {
  /** [gully][segment][side]: the wear now. */
  private readonly now: LipWear[][][];
  /** The wear the solid shapes were last made with. */
  private readonly built: LipWear[][][];
  private readonly pieces = new Map<number, WashoutPiece>();
  private readonly dirty = new Set<string>();
  /** Bumped whenever a segment's shape changes, for the drawing. */
  version = 0;

  constructor(readonly gullies: readonly GullyInfo[]) {
    const fresh = () => gullies.map((g) => g.segments.map(() => [0, 1].map(() => ({ round: 0, scour: 0 }))));
    this.now = fresh();
    this.built = fresh();
  }

  /** The wear the shapes are made with (changes in steps, so colliders aren't remade every frame). */
  shapeWear(gully: number, seg: number, side: 0 | 1): LipWear {
    return this.built[gully][seg][side];
  }

  /** The wear as it is now. */
  wear(gully: number, seg: number, side: 0 | 1): LipWear {
    return this.now[gully][seg][side];
  }

  /** Set a lip's wear straight away (tests, and the dev panel). */
  set(gully: number, seg: number, side: 0 | 1, wear: Partial<LipWear>): void {
    const w = this.now[gully][seg][side];
    if (wear.round !== undefined) w.round = clamp01(wear.round);
    if (wear.scour !== undefined && this.gullies[gully].segments[seg].scourable)
      w.scour = clamp01(wear.scour);
    this.settle(gully, seg, true);
  }

  register(handle: number, piece: WashoutPiece): void {
    this.pieces.set(handle, piece);
  }

  unregister(handle: number): void {
    this.pieces.delete(handle);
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
   * (the car's nose, or its tail in reverse). Does nothing unless the collider is part of a
   * washout.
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
    if (!piece) return;
    const g = this.gullies[piece.gully];
    const [, lat] = washoutLocal(g, x, z);
    const half = g.def.gap / 2;
    const digging = Math.max(0, (spin - SPIN_FROM) / (1 - SPIN_FROM));
    let side: 0 | 1;
    let round: number;
    let scour = 0;
    if (piece.part === 'floor') {
      // At the foot of the lip the wheel is driving at (the nearer one if it drives along the
      // washout): spinning digs it out, pushing crumbles its edge.
      const across = -dx * g.dirZ + dz * g.dirX;
      side = Math.abs(across) > 0.3 ? (across < 0 ? 0 : 1) : lat < 0 ? 0 : 1;
      if (digging > 0) {
        scour = DIG_PER_S * digging;
        round = -SHARPEN_PER_S * digging;
      } else round = this.pushing(spin, speed, throttle);
    } else {
      side = piece.part;
      const back = Math.abs(lat) - half;
      if (back > ROUND_RUN * this.now[piece.gully][piece.seg][side].round + EDGE_ZONE) return;
      const rolling = 1 - Math.min(1, spin);
      round =
        ROUND_PER_M * Math.abs(speed) * rolling +
        this.pushing(spin, speed, throttle) -
        SHARPEN_PER_S * digging;
      // Scrabbling on the edge throws its earth down into the hole at its foot.
      scour = DIG_PER_S * 0.5 * digging;
    }
    if (round === 0 && scour === 0) return;
    // The edge gives way over more than a tyre's width: half as much either side.
    const segs = this.now[piece.gully];
    for (let k = piece.seg - 1; k <= piece.seg + 1; k++) {
      if (k < 0 || k >= segs.length) continue;
      const share = k === piece.seg ? 1 : SPREAD;
      const w = segs[k][side];
      w.round = clamp01(w.round + round * share * dt);
      if (g.segments[k].scourable) w.scour = clamp01(w.scour + scour * share * dt);
      this.settle(piece.gully, k, false);
    }
  }

  /** Rounding per second from a wheel held against an edge, pushing without spinning. */
  private pushing(spin: number, speed: number, throttle: number): number {
    if (spin >= SPIN_FROM || Math.abs(speed) >= PUSH_SPEED || throttle <= 0) return 0;
    return PUSH_PER_S * Math.min(1, throttle / PUSH_THROTTLE);
  }

  /** Mark the segment for remaking once its wear has moved far enough from its shape. */
  private settle(gully: number, seg: number, always: boolean): void {
    let moved = always;
    for (const side of [0, 1] as const) {
      const n = this.now[gully][seg][side];
      const b = this.built[gully][seg][side];
      if (moved || far(n.round, b.round) || far(n.scour, b.scour)) moved = true;
    }
    if (!moved) return;
    for (const side of [0, 1] as const)
      Object.assign(this.built[gully][seg][side], this.now[gully][seg][side]);
    this.dirty.add(`${gully},${seg}`);
    this.version++;
  }
}

function far(a: number, b: number): boolean {
  // Reaching either end counts too, so a fully worn edge gets its final shape.
  return Math.abs(a - b) >= REBUILD_STEP || (a !== b && (a === 0 || a === 1));
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

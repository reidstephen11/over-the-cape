import { describe, expect, it } from 'vitest';
import { telegraphEpisode } from '../src/data/episodes/telegraph';
import { emptyInput } from '../src/sim/input/vehicleInput';
import { loadRapier } from '../src/sim/physics';
import { Simulation } from '../src/sim/sim';
import { setPressure } from '../src/sim/vehicle/tyrePressure';
import {
  holeDepth,
  lipHull,
  scourDepth,
  ROUND_DROP,
  ROUND_RUN,
  stepHeight,
  washoutLocal,
  washoutPoint,
} from '../src/sim/world/washoutShape';
import {
  PUSH_PER_S,
  ROUND_PER_M,
  SHARPEN_PER_S,
  DIG_PER_S,
  RAMP_ROUND,
  SHOWS_FROM,
  WashoutWear,
} from '../src/sim/world/washoutWear';
import { DT } from './helpers/drive';
import { along, drivePath, episodeDay } from './helpers/pathDrive';
import { telegraphWorld } from './world';

/**
 * Washout edges that wear (v2.42): rolling over a lip, or pushing steadily at it, rounds it;
 * spinning at it cuts it back square.
 */
const world = telegraphWorld();
const g = world.features.gullies[0];
const dry = episodeDay(telegraphEpisode, 'dry');
const mid = g.segments.findIndex((s) => s.a0 <= 0 && s.a1 > 0);
const half = g.def.gap / 2;
const SLOW = 300_000;

/** A point on the washout: across the middle of the middle segment, `lat` from its line. */
function at(lat: number): [number, number] {
  const s = g.segments[mid];
  return washoutPoint(g, (s.a0 + s.a1) / 2, lat);
}

/** Driving across the washout towards side 0. */
const toSide0: [number, number] = [g.dirZ, -g.dirX];

/** Wear with collider 1 standing for the middle segment's side-0 lip and 2 for the ground. */
function wearWith(): WashoutWear {
  const w = new WashoutWear(world.features.gullies);
  w.register(1, { gully: 0, side: 0, segs: [mid] });
  w.terrainHandle = 2;
  return w;
}

describe('the wear rules', () => {
  it('rounds an edge a wheel rolls across, and half as much either side', () => {
    const w = wearWith();
    const [x, z] = at(-(half + 0.1));
    for (let t = 0; t < 1; t += DT) w.work(1, x, z, ...toSide0, 0, 1, 0.3, DT);
    expect(w.round(0, mid, 0)).toBeCloseTo(ROUND_PER_M, 2);
    expect(w.round(0, mid + 1, 0)).toBeCloseTo(ROUND_PER_M / 2, 2);
    expect(w.round(0, mid, 1)).toBe(0);
    // Well back from the edge, the lip is only ground.
    const [fx, fz] = at(-(half + 2));
    w.work(1, fx, fz, ...toSide0, 0, 1, 0.3, 1);
    expect(w.round(0, mid, 0)).toBeCloseTo(ROUND_PER_M, 2);
  });

  it('crumbles the edge under a wheel pushing at its foot without spinning', () => {
    const w = wearWith();
    const [x, z] = at(-half + 0.35);
    for (let t = 0; t < 10; t += DT) w.work(2, x, z, ...toSide0, 0, 0, 0.3, DT);
    expect(w.round(0, mid, 0)).toBeCloseTo(10 * PUSH_PER_S, 2);
  });

  it('cuts the edge back square under a wheel spinning at it, or held flat out against it', () => {
    const w = wearWith();
    w.set(0, mid, 0, 0.5);
    const [x, z] = at(-half + 0.3);
    for (let t = 0; t < 2; t += DT) w.work(2, x, z, ...toSide0, 1, 0, 1, DT);
    expect(w.round(0, mid, 0)).toBeCloseTo(0.5 - 2 * SHARPEN_PER_S, 2);
    w.set(0, mid, 0, 0.5);
    for (let t = 0; t < 2; t += DT) w.work(2, x, z, ...toSide0, 0.1, 0, 1, DT);
    expect(w.round(0, mid, 0)).toBeCloseTo(0.5 - 2 * SHARPEN_PER_S, 2);
  });

  it('digs a hole at the foot of the lip under a spinning wheel, half as fast from up on its edge', () => {
    const w = wearWith();
    const [x, z] = at(-half + 0.3);
    for (let t = 0; t < 2; t += DT) w.work(2, x, z, ...toSide0, 1, 0, 1, DT);
    expect(w.scour(0, mid, 0)).toBeCloseTo(2 * DIG_PER_S, 2);
    expect(w.scour(0, mid, 1)).toBe(0);
    const [ex, ez] = at(-(half + 0.1));
    for (let t = 0; t < 2; t += DT) w.work(1, ex, ez, ...toSide0, 1, 0, 1, DT);
    expect(w.scour(0, mid, 0)).toBeCloseTo(3 * DIG_PER_S, 2);
    // A moment's spinning leaves no hole; nine seconds or so does.
    expect(w.dug(0)).toBe(false);
    for (let t = 0; t < 8; t += DT) w.work(2, x, z, ...toSide0, 1, 0, 1, DT);
    expect(w.dug(0)).toBe(true);
  });

  it('digs a ramp into the lip a board is laid against, and fills the hole at its foot', () => {
    const w = new WashoutWear(world.features.gullies);
    w.set(0, mid, 0, 0.2);
    w.setScour(0, mid, 0, 1);
    // A board from mid-gap up onto the side-0 lip, as one laid ahead of a tyre at the far wall.
    const [x0, z0] = at(0.3);
    const [x1, z1] = at(-(half + 1));
    expect(w.digRamp(x0, z0, x1, z1, 0.8)).toBe(true);
    expect(w.round(0, mid, 0)).toBe(RAMP_ROUND);
    expect(w.scour(0, mid, 0)).toBe(0);
    // The lip behind it is left alone, and so is a board laid along the washout.
    expect(w.round(0, mid, 1)).toBe(0);
    const s = g.segments[mid + 3];
    const [ax, az] = washoutPoint(g, s.a0, 0);
    const [bx, bz] = washoutPoint(g, s.a1, 0);
    expect(w.digRamp(ax, az, bx, bz, 0.8)).toBe(false);
    // Dug already: nothing more to do.
    expect(w.digRamp(x0, z0, x1, z1, 0.8)).toBe(false);
  });

  it('works the lip the wheel is driving at, not the one behind it', () => {
    const w = wearWith();
    // In the middle of the gap, nearer side 1, but driving at side 0.
    const [x, z] = at(0.1);
    w.work(2, x, z, ...toSide0, 0, 0, 0.3, 5);
    expect(w.round(0, mid, 0)).toBeGreaterThan(0);
    expect(w.round(0, mid, 1)).toBe(0);
  });

  it('ignores a wheel on anything else in the gap (a board, say)', () => {
    const w = wearWith();
    const [x, z] = at(-half + 0.3);
    w.work(7, x, z, ...toSide0, 0, 0, 0.3, 5);
    expect(w.round(0, mid, 0)).toBe(0);
  });

  it('keeps the lip square until the wear shows, then remakes it a step at a time', () => {
    const w = wearWith();
    const [x, z] = at(-(half + 0.1));
    // One car dropping in: not enough to change the lip.
    w.work(1, x, z, ...toSide0, 0, 1, 0.3, (SHOWS_FROM * 0.9) / ROUND_PER_M);
    expect(w.takeDirty()).toEqual([]);
    expect(w.shapeRound(0, mid, 0)).toBe(0);
    w.work(1, x, z, ...toSide0, 0, 1, 0.3, (SHOWS_FROM * 0.2) / ROUND_PER_M);
    expect(w.takeDirty()).toContainEqual([0, mid]);
    expect(w.shapeRound(0, mid, 0)).toBeCloseTo(SHOWS_FROM * 1.1, 3);
    w.work(1, x, z, ...toSide0, 0, 1, 0.3, 0.01 / ROUND_PER_M);
    expect(w.takeDirty()).toEqual([]);
  });
});

describe('the worn shapes', () => {
  const seg = g.segments[mid];
  const edge = (side: 0 | 1) => seg.lips[side][1];

  /** Highest point of a lip within `back` m of its edge, across the washout. */
  function topNear(side: 0 | 1, round: number, back: number): number {
    const p = lipHull(g, seg, side, round).points;
    let top = -Infinity;
    for (let i = 0; i < p.length; i += 3) {
      const [, lat] = washoutLocal(g, p[i], p[i + 2]);
      if (Math.abs(lat) - Math.abs(edge(side)[0]) <= back + 1e-6) top = Math.max(top, p[i + 1]);
    }
    return top;
  }

  it('starts as the lip box, and rounds back from the gap', () => {
    // Unworn, the outline is the box's own corners.
    expect(lipHull(g, seg, 0, 0).points.length).toBe(4 * 2 * 3);
    expect(topNear(0, 0, 0.01)).toBeCloseTo(edge(0)[1], 5);
    // Fully round: the old edge is gone, cut down most of the depth, and the top meets the
    // lip again a little short of ROUND_RUN back.
    expect(topNear(0, 1, 0.05)).toBeLessThan(edge(0)[1] - ROUND_DROP * g.def.depth * 0.5);
    expect(topNear(0, 1, ROUND_RUN)).toBeGreaterThan(edge(0)[1] - 0.1);
  });

  it('digs the floor deepest against the wall, nothing mid-gap', () => {
    const d = scourDepth(g.def.depth);
    expect(holeDepth(g, -half, [1, 0])).toBeCloseTo(d, 5);
    expect(holeDepth(g, -half + 0.3, [1, 0])).toBeGreaterThan(0.5 * d);
    expect(holeDepth(g, 0, [1, 1])).toBe(0);
    expect(holeDepth(g, half, [1, 0])).toBe(0);
    expect(holeDepth(g, half, [0, 0.5])).toBeCloseTo(0.5 * d, 5);
  });

  it('makes the step lower as it rounds', () => {
    const d = g.def.depth;
    expect(stepHeight(d, 0)).toBeCloseTo(d);
    expect(stepHeight(d, 1)).toBeLessThan(0.2);
  });
});

describe('the washout on the sand, worn', () => {
  const path = along(world, [['the-sand', 130, 175]]);
  const roundAll = (round: number) => (sim: Simulation) =>
    g.segments.forEach((_, k) => {
      for (const side of [0, 1] as const) sim.washouts.set(0, k, side, round);
    });

  it(
    'stops a car square, and spinning at it leaves the edge square and digs a hole at its foot',
    async () => {
      let worn = 0;
      let dug = 0;
      const r = await drivePath(world, path, {
        psi: 18,
        day: dry,
        limit: 60,
        after: (sim) =>
          g.segments.forEach((_, k) => {
            worn = Math.max(worn, sim.washouts.round(0, k, 0), sim.washouts.round(0, k, 1));
            dug = Math.max(dug, sim.washouts.scour(0, k, 0), sim.washouts.scour(0, k, 1));
          }),
      });
      expect(r.done).toBe(false);
      expect(worn).toBeLessThan(SHOWS_FROM);
      expect(dug).toBeGreaterThan(0.2);
    },
    SLOW,
  );

  it(
    'lets a car through once its edges are worn round',
    async () => {
      expect((await drivePath(world, path, { psi: 18, day: dry, limit: 60, before: roundAll(1) })).done).toBe(
        true,
      );
    },
    SLOW,
  );

  it(
    'wears down under patient nudging, so the car can then crawl out',
    async () => {
      /** Nudge at a quarter throttle for `secs` (from the start, so the first ten or so are
       * the drive up), then crawl flat out for 20 s; whether the car got through, and how
       * round the far edge got. */
      async function attempt(secs: number): Promise<[boolean, number]> {
        const sim = new Simulation(await loadRapier(), world, dry.env);
        try {
          const [x0, z0] = path[0];
          const [x1, z1] = path[4];
          const v = sim.addVehicle(
            'p',
            sim.poseAt(x0, z0, (Math.atan2(x1 - x0, -(z1 - z0)) * 180) / Math.PI),
          );
          setPressure(v.condition, 18);
          const inputs = new Map([['p', { ...emptyInput(), brake: 1, handbrake: true }]]);
          for (let i = 0; i < 90; i++) sim.step(inputs, DT);
          v.drivetrain.range = 'low';
          v.transfer.mode = '4L';
          v.differentials.front = v.differentials.rear = true;
          const lat = () => washoutLocal(g, v.position.x, v.position.z)[1];
          const from = Math.sign(lat());
          const run = (t: number) => {
            for (let s = 0; s < t; s += DT) sim.step(inputs, DT);
          };
          inputs.set('p', { ...emptyInput(), throttle: 0.25 });
          run(secs);
          const far = from > 0 ? 0 : 1;
          const nudged = Math.max(...g.segments.map((_, k) => sim.washouts.round(0, k, far)));
          v.precisionCrawl = true;
          inputs.set('p', { ...emptyInput(), throttle: 1 });
          run(20);
          return [lat() * from < -2.5, nudged];
        } finally {
          sim.physics.free();
        }
      }
      // Straight at it: stuck.
      expect((await attempt(15))[0]).toBe(false);
      // A minute and a half of patient nudging first: the edge gives way and the car climbs out.
      const [through, nudged] = await attempt(90);
      expect(nudged).toBeGreaterThan(0.5);
      expect(through).toBe(true);
    },
    SLOW,
  );

  it(
    'keeps its wear through a restart from camp',
    async () => {
      const sim = new Simulation(await loadRapier(), world, dry.env);
      try {
        const camp = world.map.pois.find((p) => p.kind === 'campsite')!;
        sim.addVehicle('p', sim.poseAt(camp.x, camp.z, 0));
        sim.washouts.set(0, mid, 1, 0.6);
        sim.step(new Map([['p', emptyInput()]]), DT);
        const version = sim.washouts.version;
        sim.returnToCampsite('p', camp.id);
        sim.step(new Map([['p', emptyInput()]]), DT);
        expect(sim.washouts.round(0, mid, 1)).toBe(0.6);
        expect(sim.washouts.version).toBe(version);
      } finally {
        sim.physics.free();
      }
    },
    SLOW,
  );
});

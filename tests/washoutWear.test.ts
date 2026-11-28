import { describe, expect, it } from 'vitest';
import { telegraphEpisode } from '../src/data/episodes/telegraph';
import { emptyInput } from '../src/sim/input/vehicleInput';
import { loadRapier } from '../src/sim/physics';
import { Simulation } from '../src/sim/sim';
import { setPressure } from '../src/sim/vehicle/tyrePressure';
import {
  floorHull,
  lipHulls,
  ROUND_DROP,
  ROUND_RUN,
  scourDepth,
  stepHeight,
  washoutLocal,
  washoutPoint,
} from '../src/sim/world/washoutShape';
import { DIG_PER_S, PUSH_PER_S, ROUND_PER_M, WashoutWear } from '../src/sim/world/washoutWear';
import { DT } from './helpers/drive';
import { along, drivePath, episodeDay } from './helpers/pathDrive';
import { telegraphWorld } from './world';

/**
 * Washout edges that wear (v2.41): rolling over a lip, or pushing steadily at its foot, rounds
 * it; spinning at it digs a hole at its foot and cuts it back square.
 */
const world = telegraphWorld();
const g = world.features.gullies[0];
const dry = episodeDay(telegraphEpisode, 'dry');
const mid = g.segments.findIndex((s) => s.a0 <= 0 && s.a1 > 0);
const half = g.def.gap / 2;
const SLOW = 300_000;

/** A point on the washout: `along` the middle segment, `lat` across (signed). */
function at(lat: number): [number, number] {
  const s = g.segments[mid];
  return washoutPoint(g, (s.a0 + s.a1) / 2, lat);
}

/** Driving across the washout towards side 0. */
const toSide0: [number, number] = [g.dirZ, -g.dirX];

function wearWith(): WashoutWear {
  const w = new WashoutWear(world.features.gullies);
  w.register(1, { gully: 0, seg: mid, part: 0 });
  w.register(2, { gully: 0, seg: mid, part: 'floor' });
  return w;
}

describe('the wear rules', () => {
  it('rounds an edge a wheel rolls across', () => {
    const w = wearWith();
    const [x, z] = at(-(half + 0.1));
    for (let t = 0; t < 1; t += DT) w.work(1, x, z, ...toSide0, 0, 1, 0.3, DT);
    expect(w.wear(0, mid, 0).round).toBeCloseTo(ROUND_PER_M, 2);
    expect(w.wear(0, mid, 0).scour).toBe(0);
    // Well back from the edge, the lip is only ground.
    const [fx, fz] = at(-(half + 2));
    w.work(1, fx, fz, ...toSide0, 0, 1, 0.3, 1);
    expect(w.wear(0, mid, 0).round).toBeCloseTo(ROUND_PER_M, 2);
  });

  it('digs a hole at the foot of the nearer lip under a spinning wheel, and squares its edge', () => {
    const w = wearWith();
    w.set(0, mid, 0, { round: 0.5 });
    const [x, z] = at(-half + 0.3);
    for (let t = 0; t < 2; t += DT) w.work(2, x, z, ...toSide0, 1, 0, 1, DT);
    expect(w.wear(0, mid, 0).scour).toBeCloseTo(2 * DIG_PER_S, 2);
    expect(w.wear(0, mid, 0).round).toBeLessThan(0.5);
    expect(w.wear(0, mid, 1)).toEqual({ round: 0, scour: 0 });
  });

  it('crumbles the edge under a wheel pushing at its foot without spinning', () => {
    const w = wearWith();
    const [x, z] = at(-half + 0.35);
    for (let t = 0; t < 10; t += DT) w.work(2, x, z, ...toSide0, 0, 0, 0.3, DT);
    expect(w.wear(0, mid, 0).round).toBeCloseTo(10 * PUSH_PER_S, 2);
    expect(w.wear(0, mid, 0).scour).toBe(0);
  });

  it('leaves the far ends, out in the scrub, undug', () => {
    const w = new WashoutWear(world.features.gullies);
    const end = g.segments.findIndex((s) => !s.scourable);
    expect(end).toBeGreaterThanOrEqual(0);
    w.register(3, { gully: 0, seg: end, part: 'floor' });
    const s = g.segments[end];
    const [x, z] = washoutPoint(g, (s.a0 + s.a1) / 2, -half + 0.3);
    w.work(3, x, z, ...toSide0, 1, 0, 1, 5);
    expect(w.wear(0, end, 0).scour).toBe(0);
  });

  it('remakes a segment only when its wear has moved a step', () => {
    const w = wearWith();
    w.takeDirty();
    const [x, z] = at(-(half + 0.1));
    w.work(1, x, z, ...toSide0, 0, 1, 0.3, 0.1);
    expect(w.takeDirty()).toEqual([]);
    w.work(1, x, z, ...toSide0, 0, 1, 0.3, 0.3);
    expect(w.takeDirty()).toEqual([[0, mid]]);
    expect(w.shapeWear(0, mid, 0).round).toBeCloseTo(0.4 * ROUND_PER_M, 3);
  });
});

describe('the worn shapes', () => {
  const seg = g.segments[mid];
  const inner = (side: 0 | 1) => Math.max(seg.tops[0][side][0], seg.tops[1][side][0]);

  /** Highest point of a hull within `back` m of the gap on its side. */
  function edgeTop(side: 0 | 1, round: number, back: number): number {
    const p = lipHulls(g, seg, side, round)[0].points;
    let top = -Infinity;
    for (let i = 0; i < p.length; i += 3) {
      const [, lat] = washoutLocal(g, p[i], p[i + 2]);
      if (Math.abs(lat) - half <= back + 1e-6) top = Math.max(top, p[i + 1]);
    }
    return top;
  }

  it('starts square, and rounds back from the gap', () => {
    expect(edgeTop(0, 0, 0)).toBeCloseTo(inner(0), 5);
    expect(edgeTop(0, 1, 0)).toBeCloseTo(inner(0) - ROUND_DROP * g.def.depth, 5);
    expect(edgeTop(0, 1, ROUND_RUN)).toBeGreaterThan(edgeTop(0, 1, 0) + 0.3);
  });

  it('digs the floor down at the foot of a lip', () => {
    const low = (scour: [number, number]) => {
      const p = floorHull(g, seg, scour).points;
      // The floor's top at the gap's edge on side 0 (the highest point there).
      let top = -Infinity;
      for (let i = 0; i < p.length; i += 3) {
        const [, lat] = washoutLocal(g, p[i], p[i + 2]);
        if (lat < -half + 0.01) top = Math.max(top, p[i + 1]);
      }
      return top;
    };
    expect(low([0, 0]) - low([1, 0])).toBeCloseTo(scourDepth(g.def.depth), 5);
    expect(low([0, 1])).toBeCloseTo(low([0, 0]), 5);
  });

  it('makes the step lower as it rounds and taller as it is dug', () => {
    const d = g.def.depth;
    expect(stepHeight(d, { round: 0, scour: 0 })).toBeCloseTo(d);
    expect(stepHeight(d, { round: 1, scour: 0 })).toBeLessThan(0.2);
    expect(stepHeight(d, { round: 0, scour: 1 })).toBeGreaterThan(d);
  });
});

describe('the washout on the sand, worn', () => {
  const path = along(world, [['the-sand', 130, 175]]);
  const wearAll = (round: number, scour: number) => (sim: Simulation) =>
    g.segments.forEach((_, k) => {
      for (const side of [0, 1] as const) sim.washouts.set(0, k, side, { round, scour });
    });

  it(
    'stops a car square, and its wheelspin digs a hole at the lip it is stopped by',
    async () => {
      let dug = 0;
      const r = await drivePath(world, path, {
        psi: 18,
        day: dry,
        limit: 60,
        after: (sim) =>
          g.segments.forEach((_, k) => {
            for (const side of [0, 1] as const) dug = Math.max(dug, sim.washouts.wear(0, k, side).scour);
          }),
      });
      expect(r.done).toBe(false);
      expect(dug).toBeGreaterThan(0.2);
    },
    SLOW,
  );

  it(
    'lets a car through once its edges are worn round, but not once they are dug out again',
    async () => {
      expect(
        (await drivePath(world, path, { psi: 18, day: dry, limit: 60, before: wearAll(0.5, 0) })).done,
      ).toBe(true);
      expect(
        (await drivePath(world, path, { psi: 18, day: dry, limit: 60, before: wearAll(0.5, 1) })).done,
      ).toBe(false);
    },
    SLOW,
  );

  it(
    'wears down under patient pushing, so a car nudging gently at it gets through in a minute or so',
    async () => {
      const sim = new Simulation(await loadRapier(), world, dry.env);
      try {
        const [x0, z0] = path[0];
        const [x1, z1] = path[4];
        const v = sim.addVehicle('p', sim.poseAt(x0, z0, (Math.atan2(x1 - x0, -(z1 - z0)) * 180) / Math.PI));
        setPressure(v.condition, 18);
        const inputs = new Map([['p', { ...emptyInput(), brake: 1, handbrake: true }]]);
        for (let i = 0; i < 90; i++) sim.step(inputs, DT);
        v.drivetrain.range = 'low';
        v.transfer.mode = '4L';
        v.differentials.front = v.differentials.rear = true;
        // A steady quarter throttle, never enough to spin the tyres.
        inputs.set('p', { ...emptyInput(), throttle: 0.25 });
        const lat = () => washoutLocal(g, v.position.x, v.position.z)[1];
        const from = Math.sign(lat());
        let reached = -1;
        let through = -1;
        for (let t = 0; t < 150 && through < 0; t += DT) {
          sim.step(inputs, DT);
          if (reached < 0 && Math.abs(lat()) < 2.5) reached = t;
          if (lat() * from < -2.5) through = t;
        }
        expect(through, 'never got through').toBeGreaterThan(0);
        // Stopped at the far wall first (it is no free pass), then through within a minute and a half.
        expect(through - reached).toBeGreaterThan(20);
        expect(through - reached).toBeLessThan(90);
      } finally {
        sim.physics.free();
      }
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
        sim.washouts.set(0, mid, 1, { round: 0.6, scour: 0.3 });
        sim.step(new Map([['p', emptyInput()]]), DT);
        const version = sim.washouts.version;
        sim.returnToCampsite('p', camp.id);
        sim.step(new Map([['p', emptyInput()]]), DT);
        expect(sim.washouts.wear(0, mid, 1)).toEqual({ round: 0.6, scour: 0.3 });
        expect(sim.washouts.version).toBe(version);
      } finally {
        sim.physics.free();
      }
    },
    SLOW,
  );
});

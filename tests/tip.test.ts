import { describe, expect, it } from 'vitest';
import { episodeOrder, episodes } from '../src/data/episodes';
import { tipEpisode } from '../src/data/episodes/tip';
import { tipMap } from '../src/data/episodes/tipMap';
import { CREEK_A_FORD, CREEK_B_FORD, MOUTH_BAR_DEPTH, SEA_EDGE } from '../src/data/episodes/tipRoute';
import { maps } from '../src/data/maps';
import { trailPoint } from '../src/sim/world/crawlTrail';
import { tipWorld } from './world';

/** Episode 4, The Tip (docs/PLAN-tip.md), stage 1's first update: the route, the beach and the sea. */
const world = tipWorld();
const t = world.terrain;
const track = (id: string) => world.features.tracks.find((x) => x.def.id === id)!;

/** The main route, south to north. */
const ROUTE = ['ferry-road', 'beach', 'lockerbie-track'];

describe('The Tip map', () => {
  it('joins the route end to end, about 2 km from the ferry landing to the car park', () => {
    let length = 0;
    for (let k = 0; k < ROUTE.length; k++) {
      const a = track(ROUTE[k]);
      length += a.poly.length;
      if (k === 0) continue;
      const prev = track(ROUTE[k - 1]);
      const end = trailPoint(prev, prev.poly.length);
      const start = trailPoint(a, 0);
      expect(Math.hypot(end.x - start.x, end.z - start.z), `${ROUTE[k - 1]} → ${ROUTE[k]}`).toBeLessThan(0.5);
    }
    expect(length).toBeGreaterThan(1900);
    expect(length).toBeLessThan(2400);
    const spawn = tipMap.pois.find((p) => p.id === tipMap.spawnCampsite)!;
    const goal = tipMap.pois.find((p) => p.id === tipEpisode.goal)!;
    const first = trailPoint(track('ferry-road'), 0);
    const last = trailPoint(track('lockerbie-track'), track('lockerbie-track').poly.length);
    expect(Math.hypot(first.x - spawn.x, first.z - spawn.z)).toBeLessThan(spawn.radius);
    expect(Math.hypot(last.x - goal.x, last.z - goal.z)).toBeLessThan(goal.radius);
  });

  it('has one camp between the ends, behind the dunes past the creek mouth', () => {
    const camps = tipMap.pois.filter((p) => p.kind === 'campsite').map((p) => p.id);
    expect(camps).toEqual(['ferry-landing', 'dune-camp', 'tip-car-park']);
    const before = track('ferry-road').poly.length + track('beach').poly.length;
    const total = ROUTE.reduce((sum, id) => sum + track(id).poly.length, 0);
    expect(before / total).toBeGreaterThan(0.45);
    expect(before / total).toBeLessThan(0.65);
  });

  it('runs the beach beside the sea, whose bed shelves gently out from the water’s edge', () => {
    // The sea stands at 0, to meet the horizon's sea.
    expect(t.heightAt(SEA_EDGE - 10, 400)).toBeGreaterThan(0.2);
    expect(t.waterDepthAt(SEA_EDGE + 10, 400)).toBeGreaterThan(0.2);
    expect(t.waterDepthAt(SEA_EDGE + 10, 400)).toBeLessThan(0.7);
    expect(t.waterDepthAt(SEA_EDGE + 70, 400)).toBeGreaterThan(2);
    // Along the beach the track keeps within 20 m of the water and dry, but at the creek mouth.
    const beach = track('beach');
    let near = 0;
    for (let s = 40; s < 480; s += 2) {
      const p = trailPoint(beach, s);
      if (SEA_EDGE - p.x < 20) near += 2;
      if (Math.abs(p.z - 145) > 25) expect(t.waterDepthAt(p.x, p.z), `beach at ${s} m`).toBe(0);
    }
    expect(near).toBeGreaterThan(380);
  });

  it('crosses the creek mouth on a shallow bar, with deeper water either side', () => {
    const beach = track('beach');
    let deepest = 0;
    for (let s = 0; s < beach.poly.length; s += 0.5) {
      const p = trailPoint(beach, s);
      deepest = Math.max(deepest, t.waterDepthAt(p.x, p.z));
    }
    expect(deepest).toBeGreaterThan(MOUTH_BAR_DEPTH - 0.05);
    expect(deepest).toBeLessThan(MOUTH_BAR_DEPTH + 0.1);
    expect(t.waterDepthAt(308, 145)).toBeGreaterThan(0.8);
    expect(t.waterDepthAt(328, 145)).toBeGreaterThan(0.8);
  });

  it('fords two small rainforest creeks, ankle deep', () => {
    for (const [x, z] of [CREEK_A_FORD, CREEK_B_FORD]) {
      expect(t.waterDepthAt(x, z)).toBeGreaterThan(0.15);
      expect(t.waterDepthAt(x, z)).toBeLessThan(0.5);
    }
  });

  it('is episode 4 on its own map, with a lean load and a note for every place but the car park', () => {
    expect(episodeOrder).toEqual(['creb', 'telegraph', 'telegraphNorth', 'tip']);
    expect(episodes.tip).toBe(tipEpisode);
    expect(maps.tip.def).toBe(tipMap);
    expect(tipEpisode.number).toBe(4);
    expect(tipEpisode.loadout).toEqual({ fuel: 16, jerryCans: 0, spares: 1, plugs: 2 });
    for (const p of tipMap.pois)
      if (p.id !== tipEpisode.goal) expect(tipEpisode.notes[p.id], p.id).toBeTruthy();
  });
});

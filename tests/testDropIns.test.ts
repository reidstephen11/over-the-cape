import { describe, expect, it } from 'vitest';
import { lateAfternoon } from '../src/data/environment';
import { SurfaceId } from '../src/data/surfaces';
import { telegraphNorthEpisode } from '../src/data/episodes/telegraphNorth';
import { loadRapier } from '../src/sim/physics';
import { Simulation } from '../src/sim/sim';
import { emptyInput, type VehicleInput } from '../src/sim/input/vehicleInput';
import { trailProgress } from '../src/sim/world/crawlTrail';
import { crebWorld, telegraphNorthWorld } from './world';

/**
 * Test mode's jumps to a place (v2.44). A playtest found the Daintree jump set the car down in
 * the river under the current, and the long drive's jump short of the falling tree, so neither
 * crossing could be read from dry ground before committing.
 */
describe('test-mode jumps', () => {
  it('the Daintree crossing starts on the dry bank, out of the water', async () => {
    const world = crebWorld();
    const poi = world.pois.find((p) => p.id === 'daintree-crossing')!;
    const R = await loadRapier();
    const sim = new Simulation(R, world, lateAfternoon);
    const v = sim.addVehicle('p', sim.poseAt(poi.reset!.x, poi.reset!.z, poi.reset!.headingDeg));
    const inputs = new Map<string, VehicleInput>();
    for (let i = 0; i < 120; i++) {
      inputs.set('p', { ...emptyInput(), handbrake: true });
      sim.step(inputs, 1 / 60);
    }
    for (const w of v.wheels) {
      expect(w.water).toBe(0);
      expect(w.surface).not.toBe(SurfaceId.Water);
    }
    sim.physics.free();
  });

  it('the long drive starts past where the tree can fall and short of the bog', () => {
    const world = telegraphNorthWorld();
    const poi = world.pois.find((p) => p.id === 'long-drive')!;
    const track = world.features.tracks.find((t) => t.def.id === 'long-drive')!;
    const at = trailProgress(track, poi.reset!.x, poi.reset!.z);
    expect(at.distance).toBeLessThan(0.5);
    const furthestTree = Math.max(
      ...telegraphNorthEpisode.surprises!.sites.filter((s) => s.track === 'long-drive').map((s) => s.to),
    );
    expect(at.along).toBeGreaterThan(furthestTree + 5);
    const bog = world.map.bogs.find((b) => b.id === 'long-drive-bog')!;
    const bogAt = trailProgress(track, bog.x, bog.z).along;
    expect(at.along).toBeLessThan(bogAt - bog.radiusZ - 10);
  });
});

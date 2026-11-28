import * as THREE from 'three';
import type { WashoutWear } from '../sim/world/washoutWear';
import { lipHull, washoutLocal, type Hull } from '../sim/world/washoutShape';
import { pal } from './colors';
import { patchFog } from './fog';
import { MeshBuilder } from './lowpoly';

/**
 * The washouts' lips (v2.42), and their dug floors (v2.43), drawn from the same shapes the
 * wheels feel (src/sim/world/washoutShape.ts), and redrawn when the wear changes them.
 */
export class WashoutView {
  readonly mesh: THREE.Mesh;
  private drawn = -1;

  constructor(private readonly wear: WashoutWear) {
    this.mesh = new THREE.Mesh(
      new THREE.BufferGeometry(),
      patchFog(new THREE.MeshLambertMaterial({ vertexColors: true })),
    );
    this.mesh.name = 'washouts';
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.matrixAutoUpdate = false;
    this.update();
  }

  update(): void {
    if (this.drawn === this.wear.version) return;
    this.drawn = this.wear.version;
    const b = new MeshBuilder(7);
    // The trench floor's colour where the drawn ground no longer shows it.
    const floorColour = pal('dirtDark').clone().lerp(pal('mud'), 0.3);
    const w = this.wear;
    w.gullies.forEach((g, gi) =>
      g.segments.forEach((seg, k) => {
        for (const side of [0, 1] as const) draw(b, lipHull(g, seg, side, w.shapeRound(gi, k, side)));
      }),
    );
    // Once a hole has been dug in a washout its floor is a shape of its own: the ground as it
    // was, dug at the lips' feet, darker where it is dug.
    w.gullies.forEach((g, gi) => {
      const m = w.floors[gi];
      if (!m) return;
      const p = m.points;
      const half = g.def.gap / 2;
      for (let t = 0; t < m.indices.length; t += 3) {
        const [ia, ib, ic] = [m.indices[t] * 3, m.indices[t + 1] * 3, m.indices[t + 2] * 3];
        a.set(p[ia], p[ia + 1] + 0.01, p[ia + 2]);
        bv.set(p[ib], p[ib + 1] + 0.01, p[ib + 2]);
        c.set(p[ic], p[ic + 1] + 0.01, p[ic + 2]);
        // Only the gap's floor: the rest is inside or under the lips.
        const [, lat] = washoutLocal(g, (p[ia] + p[ib] + p[ic]) / 3, (p[ia + 2] + p[ib + 2] + p[ic + 2]) / 3);
        if (Math.abs(lat) > half + 0.05) continue;
        // Darker towards a dug lip's foot.
        const k = g.segments.findIndex((s) => {
          const [along] = washoutLocal(g, p[ia], p[ia + 2]);
          return along >= s.a0 && along < s.a1;
        });
        const dug = k < 0 || Math.abs(lat) >= half ? 0 : w.shapeScour(gi, k, lat < 0 ? 0 : 1);
        const near = Math.max(0, 1 - (half - Math.abs(lat)) / half);
        b.tri(a, bv, c, floorColour.clone().multiplyScalar(1 - 0.4 * dug * near));
      }
    });
    this.mesh.geometry.dispose();
    this.mesh.geometry = b.build();
  }
}

const a = new THREE.Vector3();

const bv = new THREE.Vector3();
const c = new THREE.Vector3();
const e1 = new THREE.Vector3();
const e2 = new THREE.Vector3();

/** One solid, its faces fanned into triangles and coloured by which way they face. */
function draw(b: MeshBuilder, hull: Hull): void {
  const p = hull.points;
  for (const f of hull.faces) {
    a.fromArray(p, f[0] * 3);
    for (let k = 1; k + 1 < f.length; k++) {
      bv.fromArray(p, f[k] * 3);
      c.fromArray(p, f[k + 1] * 3);
      const up = e1.subVectors(bv, a).cross(e2.subVectors(c, a)).normalize().y;
      if (!Number.isFinite(up)) continue;
      // Level tops are the ground; worn slopes are lighter, scuffed earth; faces are dark.
      const colour =
        up > 0.9
          ? pal('dirtDark')
          : up > 0.25
            ? pal('dirtTrack')
            : pal('dirtDark').clone().lerp(pal('mud'), 0.4);
      b.tri(a, bv, c, colour);
    }
  }
}

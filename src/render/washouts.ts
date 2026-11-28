import * as THREE from 'three';
import type { WashoutWear } from '../sim/world/washoutWear';
import { lipHull, type Hull } from '../sim/world/washoutShape';
import { pal } from './colors';
import { patchFog } from './fog';
import { MeshBuilder } from './lowpoly';

/**
 * The washouts' lips (v2.42), drawn from the same worn shapes the wheels feel
 * (src/sim/world/washoutShape.ts), and redrawn when the wear changes them.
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
    const w = this.wear;
    w.gullies.forEach((g, gi) =>
      g.segments.forEach((seg, k) => {
        for (const side of [0, 1] as const) draw(b, lipHull(g, seg, side, w.shapeRound(gi, k, side)));
      }),
    );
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

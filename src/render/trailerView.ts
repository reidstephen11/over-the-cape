import * as THREE from 'three';
import { DRUM, drumSpots, type TrailerTuning } from '../data/trailers';
import type { VehicleTuning } from '../data/vehicle';
import type { Trailer } from '../sim/trailer';
import { followBody } from './followBody';
import { patchFog } from './fog';
import { perentieColors } from './perentiePaint';
import {
  BodyZone as Z,
  groupVehicleMaterials,
  VehicleBuilder,
  VehicleMaterial as M,
} from './vehicleGeometry';
import { mountSpare } from './spares';
import { buildVehicleWheel } from './vehicleWheel';
import { wheelBack, withBrake } from './wheelBack';

const galv = new THREE.Color('#A3A8A4');
const dark = new THREE.Color('#3A3D3B');
const red = new THREE.Color('#A3261B');
const drumBlue = new THREE.Color('#2F4F7A');
const amber = new THREE.Color('#E39B37');
const army = perentieColors.paint;

/**
 * A trailer (src/sim/trailer.ts) drawn in code like the vehicles: the galvanised 6×4 box
 * trailer with its A-frame drawbar, ball coupling and jockey wheel, or the Army's No. 5 in
 * flat green with its single-tube drawbar, lunette ring, prop leg and spare wheel. The jockey
 * wheel or prop leg is up while it's hitched. Drums stand in the box when it carries them.
 */
export class TrailerView {
  readonly root = new THREE.Group();
  private readonly materials: THREE.Material[];
  private readonly wheels: { pivot: THREE.Group; spin: THREE.Group }[] = [];
  /** The jockey wheel, or the No. 5's prop leg, on a pivot where it meets the drawbar. */
  private readonly jockey = new THREE.Group();
  private readonly drums = new THREE.Group();
  private drumCount = -1;

  constructor(readonly trailer: Trailer) {
    const t = trailer.tuning;
    this.root.name = t.name;
    const metal = () =>
      patchFog(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.6 }));
    const matte = () => patchFog(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
    // One material per vehicle material slot, as the vehicle bodies use.
    // The galvanised box trailer shines; the Army's flat green doesn't.
    const flat = () =>
      patchFog(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.15 }));
    this.materials = Object.values(M).map((slot) =>
      slot === M.Metal ? metal() : slot === M.Paint ? (t.id === 'no5' ? flat() : metal()) : matte(),
    );
    // Army green rims on the No. 5; white steel ones on the box trailer. The road wheels have
    // their brake drums inside; the No. 5's spare, part of its body, has none.
    const spareGeo = wheelBack(
      buildVehicleWheel(
        { wheelRadius: t.wheelRadius, wheelWidth: t.wheelWidth } as VehicleTuning,
        t.id === 'no5' ? army.clone() : new THREE.Color('#D9D8D0'),
      ),
    );
    const body = new THREE.Mesh(t.id === 'no5' ? buildNo5(t, spareGeo) : build(t), this.materials);
    body.castShadow = true;
    body.receiveShadow = true;
    this.root.add(body);
    const wheelGeo = withBrake(spareGeo);
    spareGeo.dispose();
    groupVehicleMaterials(wheelGeo);
    for (const w of t.wheels) {
      const pivot = new THREE.Group();
      pivot.position.set(w.x, w.y - t.suspensionRestLength, w.z);
      const spin = new THREE.Group();
      const mesh = new THREE.Mesh(wheelGeo, this.materials);
      mesh.castShadow = true;
      // Outer face to +x as drawn: the left wheel is turned round.
      if (w.x < 0) mesh.rotation.y = Math.PI;
      spin.add(mesh);
      pivot.add(spin);
      this.root.add(pivot);
      this.wheels.push({ pivot, spin });
    }
    const jb = new VehicleBuilder();
    const j = t.jockey;
    const pivotY = t.id === 'no5' ? no5PropPivot(t) : t.coupling.y + 0.1;
    if (t.id === 'no5') {
      // The prop leg: a tube from its bolt under the drawbar's clamp (buildNo5) down onto a
      // foot plate.
      const plate = j.y - j.r + 0.01;
      jb.rod({ x: j.x, y: plate + 0.01, z: j.z }, { x: j.x, y: pivotY, z: j.z }, 0.022, army);
      jb.block(j.x, plate, j.z, 0.14, 0.02, 0.14, dark, M.Metal, Z.Trim);
    } else {
      // The post down to a fork: a crown over the tyre and a leg down each side of it to the
      // axle through the wheel's hub, as on a real jockey wheel.
      const crown = j.y + j.r + 0.04;
      jb.rod({ x: j.x, y: crown, z: j.z }, { x: j.x, y: t.coupling.y + 0.12, z: j.z }, 0.03, galv);
      jb.block(j.x, crown, j.z, 0.112, 0.03, 0.06, galv, M.Metal, Z.Trim, 0.006);
      for (const side of [-1, 1])
        jb.block(
          j.x + side * 0.05,
          (crown + j.y) / 2,
          j.z,
          0.012,
          crown - j.y + 0.03,
          0.05,
          galv,
          M.Metal,
          Z.Trim,
        );
      jb.rod({ x: j.x - 0.062, y: j.y, z: j.z }, { x: j.x + 0.062, y: j.y, z: j.z }, 0.009, galv);
      jb.slot = M.Rubber;
      jb.tag = Z.Trim;
      jb.push()
        .translate(j.x, j.y, j.z)
        .rotate(0, 0, Math.PI / 2);
      jb.geometry(new THREE.CylinderGeometry(j.r, j.r, 0.05, 16), dark);
      jb.pop();
    }
    const jockeyGeo = jb.build();
    groupVehicleMaterials(jockeyGeo);
    const jockeyMesh = new THREE.Mesh(jockeyGeo, this.materials);
    jockeyMesh.castShadow = true;
    this.jockey.position.set(j.x, pivotY, j.z);
    jockeyMesh.position.set(-j.x, -pivotY, -j.z);
    this.jockey.add(jockeyMesh);
    this.root.add(this.jockey);
    this.root.add(this.drums);
    this.update(1);
  }

  /** Stand `count` drums in the box (none, or up to six). */
  setDrums(count: number): void {
    if (count === this.drumCount) return;
    this.drumCount = count;
    for (const c of [...this.drums.children]) {
      this.drums.remove(c);
      (c as THREE.Mesh).geometry.dispose();
    }
    if (count <= 0) return;
    const b = new VehicleBuilder();
    const bed = this.trailer.tuning.bed;
    for (const [x, z] of drumSpots(count, bed)) {
      b.slot = M.Paint;
      b.tag = Z.Sides;
      b.push().translate(x, bed.y + DRUM.height / 2, z);
      b.geometry(new THREE.CylinderGeometry(DRUM.radius, DRUM.radius, DRUM.height, 20), drumBlue);
      b.pop();
      // Rolling hoops and the bung on the lid.
      for (const y of [0.3, 0.58])
        b.ring(x, bed.y + y, z, DRUM.radius + 0.008, 0.012, drumBlue, M.Paint, 'y');
      b.block(x + 0.15, bed.y + DRUM.height + 0.01, z, 0.06, 0.02, 0.06, dark, M.Metal, Z.Trim);
    }
    const geo = b.build();
    groupVehicleMaterials(geo);
    const mesh = new THREE.Mesh(geo, this.materials);
    mesh.castShadow = true;
    this.drums.add(mesh);
  }

  /** Follow the trailer between physics steps (`alpha` 0 = the last step, 1 = now). */
  update(alpha: number): void {
    const tr = this.trailer;
    this.setDrums(tr.drums);
    followBody(this.root, tr, alpha);
    const t = tr.tuning;
    for (let i = 0; i < this.wheels.length; i++) {
      this.wheels[i].pivot.position.y = t.wheels[i].y - tr.wheels[i].suspension;
      this.wheels[i].spin.rotation.x = -tr.wheels[i].rotation;
      this.wheels[i].pivot.scale.y = tr.tyres[i] > 0 ? 1 : 0.65;
    }
    // Wound up off the ground while it's on the ball; the No. 5's prop leg swings up backwards
    // under the drawbar, away from the towing vehicle's pintle hook.
    const up = tr.hitchedTo !== null;
    if (t.id === 'no5') this.jockey.rotation.x = up ? no5PropUp(t) : 0;
    else this.jockey.position.y = t.coupling.y + 0.1 + (up ? 0.22 : 0);
  }

  dispose(): void {
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    for (const m of this.materials) m.dispose();
  }
}

/**
 * A leaf spring over the axle at `x`, `z` (v2.55): a cambered pack clamped to the axle by two
 * U-bolts, its front eye on a hanger and its back eye on a swinging shackle under a hanger, both
 * hangers bolted up under the body at `under`. Until v2.55 each spring was a flat bar on its
 * own, 1.5 cm over the axle and 20 cm or more under the body, and so far out that it ran
 * into the tyre's inner face; now it is 4 cm or more inside it.
 */
function leafSpring(
  b: VehicleBuilder,
  x: number,
  z: number,
  axleY: number,
  axleR: number,
  under: number,
): void {
  const w = 0.05,
    pack = 0.045,
    half = 0.45,
    seat = 0.08,
    camber = 0.07;
  const mid = axleY + axleR + pack / 2;
  const eyeY = mid + camber;
  // The pack: a flat seat on the axle and the leaves rising to an eye at each end, thinning.
  b.block(x, mid, z, w, pack, 2 * seat, dark, M.Metal, Z.Trim);
  const run = half - seat;
  const len = Math.hypot(run, camber);
  for (const end of [-1, 1]) {
    b.push()
      .translate(x, mid + camber / 2 + 0.006, z + end * (seat + run / 2))
      .rotate(-end * Math.atan2(camber, run), 0, 0);
    b.block(0, 0, 0, w, pack * 0.6, len + 0.01, dark, M.Metal, Z.Trim);
    b.pop();
    b.rod(
      { x: x - w / 2 - 0.004, y: eyeY, z: z + end * half },
      { x: x + w / 2 + 0.004, y: eyeY, z: z + end * half },
      0.018,
      dark,
    );
  }
  // The U-bolts over the pack, down either side of the axle to a clamp plate under it.
  const plate = axleY - axleR - 0.008;
  b.block(x, mid + pack / 2 + 0.006, z, w + 0.03, 0.012, 0.13, dark, M.Metal, Z.Trim);
  b.block(x, plate, z, w + 0.03, 0.016, 0.13, dark, M.Metal, Z.Trim);
  for (const dz of [-0.05, 0.05])
    for (const s of [-1, 1])
      b.rod(
        { x: x + s * (w / 2 + 0.008), y: plate, z: z + dz },
        { x: x + s * (w / 2 + 0.008), y: mid + pack / 2 + 0.012, z: z + dz },
        0.007,
        dark,
      );
  // A hanger at each end: two plates either side of the eye (or of the shackle's top pin) from
  // under the body down to it, and the bolt through. The back eye hangs on a shackle: two
  // links from its pin up to the hanger's, so the spring can lengthen as it flattens.
  const link = 0.08;
  for (const end of [-1, 1]) {
    const ez = z + end * half;
    const pinY = end > 0 ? eyeY + link : eyeY;
    const pinZ = end > 0 ? ez + 0.02 : ez;
    for (const s of [-1, 1]) {
      const px = x + s * (w / 2 + 0.008);
      b.block(px, (pinY - 0.025 + under) / 2, pinZ, 0.008, under - pinY + 0.025, 0.07, dark, M.Metal, Z.Trim);
      if (end > 0) b.rod({ x: px, y: eyeY, z: ez }, { x: px, y: pinY, z: pinZ }, 0.012, dark);
    }
    b.rod(
      { x: x - w / 2 - 0.016, y: pinY, z: pinZ },
      { x: x + w / 2 + 0.016, y: pinY, z: pinZ },
      0.009,
      dark,
    );
    b.block(x, under - 0.006, pinZ, w + 0.05, 0.012, 0.1, dark, M.Metal, Z.Trim);
  }
}

/** The box, guards, drawbar, coupling, axle and lamps (local, as the physics). */
function build(t: TrailerTuning): THREE.BufferGeometry {
  const b = new VehicleBuilder();
  const bed = t.bed;
  const len = bed.hz * 2 + 0.06;
  const wid = bed.hx * 2 + 0.06;
  const front = bed.cz - bed.hz - 0.03;
  const back = bed.cz + bed.hz + 0.03;
  // Floor, the four sides and the rolled top rail round them.
  b.block(0, bed.y - 0.02, bed.cz, wid, 0.04, len, galv, M.Metal, Z.Sides);
  for (const side of [-1, 1]) {
    b.block(
      side * (bed.hx + 0.015),
      bed.y + bed.sides / 2 - 0.02,
      bed.cz,
      0.03,
      bed.sides,
      len,
      galv,
      M.Metal,
    );
    b.rod(
      { x: side * (bed.hx + 0.015), y: bed.y + bed.sides - 0.02, z: front },
      { x: side * (bed.hx + 0.015), y: bed.y + bed.sides - 0.02, z: back },
      0.025,
      galv,
    );
    // Two swages pressed along each side, and the corner posts.
    for (const y of [0.33, 0.66])
      b.block(
        side * (bed.hx + 0.033),
        bed.y + bed.sides * y,
        bed.cz,
        0.012,
        0.025,
        len - 0.08,
        galv,
        M.Metal,
      );
    for (const z of [front, back])
      b.block(side * (bed.hx + 0.02), bed.y + bed.sides / 2 - 0.02, z, 0.05, bed.sides, 0.05, galv, M.Metal);
  }
  for (const z of [front, back]) {
    b.block(
      0,
      bed.y + bed.sides / 2 - 0.02,
      z,
      wid,
      bed.sides,
      0.03,
      galv,
      M.Metal,
      z === back ? Z.Rear : Z.Front,
    );
    b.rod(
      { x: -bed.hx, y: bed.y + bed.sides - 0.02, z },
      { x: bed.hx, y: bed.y + bed.sides - 0.02, z },
      0.025,
      galv,
    );
  }
  // Chassis rails under the floor, out to the drawbar.
  for (const side of [-1, 1])
    b.block(side * 0.45, bed.y - 0.08, bed.cz, 0.06, 0.08, len, dark, M.Metal, Z.Trim);
  // Mudguards outside the box: a flat top over the tyre and an angled plate down in front
  // of and behind it, red and white reflective tape on the back edge.
  const hubY = t.wheels[0].y - t.suspensionRestLength + 0.03;
  const gw = t.wheelWidth + 0.1;
  const top = hubY + t.wheelRadius + 0.07;
  for (const w of t.wheels) {
    const x = w.x;
    b.block(x, top, w.z, gw, 0.02, 0.42, galv, M.Metal, Z.Sides);
    for (const dz of [-1, 1]) {
      const a = { x, y: top, z: w.z + dz * 0.21 };
      const e = { x, y: hubY - 0.02, z: w.z + dz * 0.42 };
      b.push()
        .translate((a.x + e.x) / 2, (a.y + e.y) / 2, (a.z + e.z) / 2)
        .rotate(Math.atan2(e.z - a.z, e.y - a.y), 0, 0);
      b.slot = M.Metal;
      b.tag = Z.Sides;
      b.box(gw, Math.hypot(a.y - e.y, a.z - e.z), 0.02, galv);
      // The skirt turned down along its outer edge.
      b.translate(Math.sign(x) * (gw / 2), 0, 0.05 * dz);
      b.box(0.012, Math.hypot(a.y - e.y, a.z - e.z), 0.1, galv);
      b.pop();
    }
    b.block(x + Math.sign(x) * (gw / 2), top - 0.05, w.z, 0.012, 0.1, 0.42, galv, M.Metal, Z.Sides);
    b.block(x, hubY + 0.02, w.z + 0.4, gw + 0.005, 0.06, 0.012, red, M.Red, Z.Rear);
    // An amber reflector at the front of the guard, a red one at the back.
    b.block(x + Math.sign(x) * (gw / 2 + 0.005), top - 0.05, w.z - 0.18, 0.01, 0.05, 0.05, amber, M.Paint);
  }
  // Leaf springs under the chassis rails, and the axle.
  for (const side of [-1, 1]) leafSpring(b, side * 0.45, t.wheels[0].z, hubY, 0.03, bed.y - 0.12);
  b.rod({ x: t.wheels[0].x, y: hubY, z: 0 }, { x: t.wheels[1].x, y: hubY, z: 0 }, 0.03, dark);
  // The A-frame drawbar from the front corners to the coupling.
  const c = t.coupling;
  for (const side of [-1, 1])
    b.rod({ x: side * 0.45, y: bed.y - 0.08, z: front + 0.3 }, { x: 0, y: c.y, z: c.z + 0.16 }, 0.035, dark);
  b.block(0, c.y + 0.04, c.z + 0.08, 0.1, 0.09, 0.26, dark, M.Metal, Z.Front, 0.02);
  b.block(0, c.y + 0.1, c.z + 0.12, 0.04, 0.03, 0.12, galv, M.Metal, Z.Front);
  // Safety chains: welded under each arm of the A-frame, hanging in a sag to their shackles,
  // hooked on eyes on the sides of the coupling while the trailer stands unhitched.
  const arm = (side: number, z: number) => {
    const k = (z - (c.z + 0.16)) / (front + 0.3 - (c.z + 0.16));
    return { x: side * 0.45 * k, y: c.y + (bed.y - 0.08 - c.y) * k, z };
  };
  for (const side of [-1, 1]) {
    const weld = arm(side, c.z + 0.45);
    weld.y -= 0.035;
    const eye = { x: side * 0.064, y: c.y + 0.03, z: c.z + 0.04 };
    b.block(weld.x, weld.y + 0.01, weld.z, 0.03, 0.025, 0.04, dark, M.Metal, Z.Trim);
    b.ring(side * 0.056, eye.y, eye.z, 0.014, 0.004, dark, M.Metal, 'z', Z.Trim);
    hangingChain(b, weld, { x: eye.x, y: eye.y - 0.014, z: eye.z }, 0.14);
  }
  // The tailgate drops on hinges along the floor and latches at the top corners; red and
  // white tape across it.
  b.rod(
    { x: -bed.hx, y: bed.y - 0.01, z: back + 0.02 },
    { x: bed.hx, y: bed.y - 0.01, z: back + 0.02 },
    0.015,
    galv,
  );
  for (const side of [-1, 1]) {
    b.block(
      side * (bed.hx - 0.04),
      bed.y + bed.sides - 0.08,
      back + 0.025,
      0.06,
      0.05,
      0.02,
      dark,
      M.Metal,
      Z.Rear,
    );
    for (let k = 0; k < 3; k++)
      b.block(
        side * (0.12 + k * 0.2),
        bed.y + 0.08,
        back + 0.02,
        0.1,
        0.05,
        0.008,
        k % 2 ? red : new THREE.Color('#EDEDE6'),
        k % 2 ? M.Red : M.Paint,
        Z.Rear,
      );
  }
  // Tail lamps on the crossmember under the box, the number plate on a bracket between them.
  b.block(0, bed.y - 0.1, back - 0.02, wid - 0.06, 0.05, 0.05, galv, M.Metal, Z.Rear);
  for (const side of [-1, 1])
    b.block(side * (bed.hx - 0.08), bed.y - 0.1, back + 0.015, 0.16, 0.07, 0.03, red, M.Red, Z.Rear);
  b.block(0, bed.y - 0.17, back + 0.015, 0.37, 0.13, 0.01, new THREE.Color('#E8E2C8'), M.Paint, Z.Rear);
  const geo = b.build();
  groupVehicleMaterials(geo);
  return geo;
}

/**
 * The Army's No. 5 (reference/vehicles/army-no5-trailer): a deep steel box in flat green with
 * a rolled lip round the top, pressed ribs and rope hooks on the sides, the wheels tucked under
 * its edges with the arches inside, reflectors and lamps on the back, and a single-tube drawbar
 * to a lunette ring.
 */
/** Height of the No. 5's drawbar tube's centre line at z: it rises from the ring to the box. */
function no5DrawbarY(t: TrailerTuning, z: number): number {
  const c = t.coupling;
  const front = t.bed.cz - t.bed.hz - 0.03;
  const low = t.bed.y - 0.12;
  return c.y + ((low - c.y) * (z - (c.z + 0.1))) / (front + 0.1 - (c.z + 0.1));
}

/**
 * The height of the bolt the No. 5's prop leg swings on: in two lugs under a clamp round the
 * drawbar, low enough that the leg, swung up, lies under the tube with its foot plate clear of
 * it (v2.55: the leg ran up through the tube to a pivot on its top).
 */
export function no5PropPivot(t: TrailerTuning): number {
  return no5DrawbarY(t, t.jockey.z) - 0.13;
}

/**
 * How far the prop leg turns up: backwards, past level by the drawbar's slope, so it lies along
 * the rising tube towards the box. Forwards, its foot plate came under the lunette ring, where
 * the pintle hook goes.
 */
function no5PropUp(t: TrailerTuning): number {
  const dz = 0.5;
  return -Math.PI / 2 - Math.atan2(no5DrawbarY(t, t.jockey.z + dz) - no5DrawbarY(t, t.jockey.z), dz);
}

/** The No. 5's body, with its spare (as the game gives a body its wheel, `wheelBack`) on the drawbar. */
export function buildNo5(t: TrailerTuning, spare?: THREE.BufferGeometry): THREE.BufferGeometry {
  const b = new VehicleBuilder();
  const bed = t.bed;
  const half = bed.hx + 0.03;
  const len = bed.hz * 2 + 0.06;
  const front = bed.cz - bed.hz - 0.03;
  const back = bed.cz + bed.hz + 0.03;
  const bottom = bed.y - 0.08;
  const top = bed.y + bed.sides + 0.03;
  const h = top - bottom;
  const midY = (top + bottom) / 2;
  const rib = army.clone().multiplyScalar(0.9);
  // Floor, sides, front and back.
  b.block(0, bed.y - 0.02, bed.cz, half * 2, 0.04, len, army, M.Paint, Z.Sides);
  for (const side of [-1, 1]) {
    b.block(side * (half - 0.015), midY, bed.cz, 0.03, h, len, army, M.Paint, Z.Sides);
    // Pressed ribs, the channel along the bottom and the rope hooks under the lip.
    for (const dz of [-0.62, 0, 0.62])
      b.block(side * (half + 0.012), midY, bed.cz + dz, 0.025, h - 0.08, 0.07, rib, M.Paint, Z.Sides);
    b.block(side * (half + 0.02), bottom + 0.04, bed.cz, 0.04, 0.08, len, rib, M.Paint, Z.Sides);
    for (const dz of [-0.82, -0.3, 0.3, 0.82])
      b.ring(side * (half + 0.03), top - 0.1, bed.cz + dz, 0.025, 0.006, dark, M.Metal, 'z', Z.Trim);
  }
  for (const [z, zone] of [
    [front, Z.Front],
    [back, Z.Rear],
  ] as const) {
    b.block(0, midY, z, half * 2, h, 0.03, army, M.Paint, zone);
    const out = z === back ? 1 : -1;
    for (const x of [-0.22, 0.22])
      b.block(x, midY, z + out * 0.015, 0.08, h - 0.08, 0.025, rib, M.Paint, zone);
    b.block(0, bottom + 0.16, z + out * 0.02, half * 2 - 0.04, 0.05, 0.03, rib, M.Paint, zone);
  }
  // The rolled lip round the top: it stands out past the ribs to the published 1.55 m
  // overall width (SOURCES.md), 85 mm beyond the box's sides.
  const lip = 0.085;
  for (const side of [-1, 1]) {
    b.block(
      side * (half + lip / 2),
      top,
      bed.cz,
      lip + 0.005,
      0.03,
      len + 0.06,
      army,
      M.Paint,
      Z.Sides,
      0.01,
    );
    b.block(
      0,
      top,
      side < 0 ? front - 0.015 : back + 0.015,
      half * 2 + lip * 2,
      0.03,
      0.06,
      army,
      M.Paint,
      Z.Sides,
      0.01,
    );
  }
  // Wheel arches inside the box.
  const a = t.arch;
  if (a)
    for (const side of [-1, 1])
      b.block(side * a.x, a.y, a.z, a.hx * 2, a.hy * 2, a.hz * 2, army, M.Paint, Z.Sides, 0.03);
  // Underneath: the spine from the drawbar, the springs and the axle.
  const hubY = t.wheels[0].y - t.suspensionRestLength + 0.03;
  b.rod({ x: 0, y: bottom - 0.04, z: front }, { x: 0, y: bottom - 0.04, z: 0.2 }, 0.04, army, M.Paint);
  for (const side of [-1, 1]) leafSpring(b, side * 0.45, t.wheels[0].z, hubY, 0.035, bottom);
  b.rod({ x: t.wheels[0].x, y: hubY, z: 0 }, { x: t.wheels[1].x, y: hubY, z: 0 }, 0.035, dark);
  // The drawbar: one tube from under the front to the ring.
  const c = t.coupling;
  b.rod(
    { x: 0, y: bottom - 0.04, z: front + 0.1 },
    { x: 0, y: c.y, z: c.z + 0.1 },
    0.045,
    army,
    M.Paint,
    Z.Front,
  );
  b.block(0, c.y, c.z + 0.07, 0.06, 0.04, 0.08, dark, M.Metal, Z.Front);
  b.ring(c.x, c.y, c.z, 0.05, 0.016, dark, M.Metal, 'y', Z.Front);
  // The prop leg's clamp: a collar round the drawbar, two lugs under it and the bolt the leg
  // swings on (the leg itself is TrailerView's, as it turns).
  const j = t.jockey;
  const pivot = no5PropPivot(t);
  const collar = no5DrawbarY(t, j.z);
  b.block(j.x, collar, j.z, 0.1, 0.1, 0.06, dark, M.Metal, Z.Trim, 0.008);
  const lugTop = collar - 0.045,
    lugBottom = pivot - 0.025;
  for (const side of [-1, 1])
    b.block(
      j.x + side * 0.025,
      (lugTop + lugBottom) / 2,
      j.z,
      0.004,
      lugTop - lugBottom,
      0.05,
      dark,
      M.Metal,
      Z.Trim,
    );
  b.rod({ x: j.x - 0.032, y: pivot, z: j.z }, { x: j.x + 0.032, y: pivot, z: j.z }, 0.008, dark);
  if (t.spare && spare) {
    // The spare stands across the drawbar, its outer face forward, bolted through its disc to
    // a hub plate on a square post welded on top of the drawbar between the tyre and the box
    // (v2.55: it stood with its tread in a block on the drawbar and nothing at its hub).
    const s = t.spare;
    const p = spare.getAttribute('position');
    let inner = 0,
      disc = Infinity;
    for (let i = 0; i < p.count; i++) {
      inner = Math.max(inner, -p.getX(i));
      if (Math.hypot(p.getY(i), p.getZ(i)) < 0.1) disc = Math.min(disc, p.getX(i));
    }
    // Facing forward, the wheel's outer side is towards −z: its inner face and the back of its
    // disc are at these z.
    const innerZ = s.z + inner,
      discZ = s.z - disc;
    const postZ = (innerZ + front - 0.035) / 2;
    const foot = no5DrawbarY(t, postZ);
    b.block(0, foot + 0.045, postZ, 0.07, 0.025, 0.07, dark, M.Metal, Z.Trim);
    b.block(0, (foot + s.y + 0.07) / 2, postZ, 0.06, s.y + 0.07 - foot, 0.04, army, M.Paint, Z.Trim, 0.004);
    b.rod({ x: s.x, y: s.y, z: postZ - 0.02 }, { x: s.x, y: s.y, z: discZ }, 0.075, dark);
    mountSpare(b, spare, s, 'front', army);
  }
  // Safety chains: welded under the drawbar's sides, hanging in a sag to their shackles, hooked
  // on eyes on the ring's mount while the trailer stands unhitched. The lamp lead is clipped
  // along the drawbar's right side and hangs in a loop to its plug, parked in a holder.
  const tubeY = (z: number) => no5DrawbarY(t, z);
  for (const side of [-1, 1]) {
    const weld = { x: side * 0.036, y: tubeY(c.z + 0.5) - 0.036, z: c.z + 0.5 };
    const eye = { x: side * 0.042, y: c.y, z: c.z + 0.08 };
    b.block(weld.x, weld.y + 0.01, weld.z, 0.02, 0.025, 0.04, dark, M.Metal, Z.Trim);
    b.ring(side * 0.034, eye.y, eye.z, 0.012, 0.004, dark, M.Metal, 'z', Z.Trim);
    hangingChain(b, weld, { x: eye.x, y: eye.y - 0.012, z: eye.z }, 0.15);
  }
  const lead = (z: number) => ({ x: 0.052, y: tubeY(z), z });
  b.rod(lead(front + 0.1), lead(c.z + 0.45), 0.009, dark);
  for (const z of [1.1, 0.92, 0.76, 0.6])
    b.block(0.05, tubeY(c.z + z), c.z + z, 0.026, 0.03, 0.022, dark, M.Metal, Z.Trim);
  const plug = { x: 0.07, y: tubeY(c.z + 0.2), z: c.z + 0.2 };
  b.block(0.058, plug.y, plug.z, 0.03, 0.05, 0.05, dark, M.Metal, Z.Trim);
  b.block(plug.x + 0.012, plug.y, plug.z, 0.025, 0.04, 0.04, dark, M.Rubber, Z.Trim);
  hangingChain(b, lead(c.z + 0.45), { x: plug.x + 0.012, y: plug.y - 0.02, z: plug.z }, 0.1, 0.009);
  // The back: two round red reflectors, lamps in the bottom corners and the plate between them.
  for (const side of [-1, 1]) {
    b.ring(side * 0.5, midY + 0.05, back + 0.02, 0.035, 0.025, red, M.Red, 'z', Z.Rear);
    b.block(side * 0.58, bottom + 0.02, back + 0.03, 0.08, 0.07, 0.03, red, M.Red, Z.Rear);
    b.block(side * 0.47, bottom + 0.02, back + 0.03, 0.06, 0.06, 0.03, amber, M.Paint, Z.Rear);
  }
  b.block(0, bottom - 0.02, back + 0.035, 0.37, 0.11, 0.01, new THREE.Color('#E8E2C8'), M.Paint, Z.Rear);
  const geo = b.build();
  groupVehicleMaterials(geo);
  return geo;
}

/**
 * A chain (or a lead) hanging between two fixed points: it sags by `sag` at its middle, as a
 * slack chain does under its own weight, instead of standing out straight.
 */
function hangingChain(
  b: VehicleBuilder,
  a: THREE.Vector3Like,
  e: THREE.Vector3Like,
  sag: number,
  radius = 0.008,
): void {
  const points: THREE.Vector3[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    points.push(
      new THREE.Vector3(
        a.x + (e.x - a.x) * t,
        a.y + (e.y - a.y) * t - 4 * sag * t * (1 - t),
        a.z + (e.z - a.z) * t,
      ),
    );
  }
  b.chain(points, radius, dark, M.Metal, Z.Trim);
}

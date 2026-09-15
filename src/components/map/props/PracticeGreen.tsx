'use client';

import { useCallback, useEffect, useMemo } from 'react';
import * as THREE from 'three';

// The club's practice area, lifted out of the old clubhouse precinct so it can
// be dropped anywhere on the course. Centred on its own origin, turf at y = 0,
// with the chipping lawn and the open approach facing +Z.
//
// It is read from directly above, so the ground plan carries it: a striped
// kidney putting surface inside a collar and a wide fairway apron, five gold
// flags on white pins, a pot bunker with a rake lying across it tucked into the
// kidney's notch, and a separate mown chipping lawn set at an angle off the
// green's shoulder with three target rings on it.
//
// Every part is laid out in the design frame the kidney was originally drawn
// in, because all of its curve control points are quoted there. The whole
// group is then shifted by DESIGN_SHIFT and spun about Y so the model really
// is centred on its own origin and faces the way the convention asks.

// Measured extents at scale 1: the apron sets the width and the north edge,
// the chipping lawn sets the south edge, and the flag pins set the height.
export const PRACTICE_GREEN_FOOTPRINT = { w: 0.865, d: 0.71, h: 0.09 };

type Vec3 = [number, number, number];
type Pt = [number, number];
type Placement = { p: Vec3; r?: Vec3; s?: Vec3 };

// Design frame extents are x 0.591 to 1.456 and z 0.226 to 0.936, so the
// bounding box centre sits at (1.0234, 0.5814). Shifting by the inverse
// centres the model on its own origin, which is what keeps the editor's drag
// gizmo and selection ring lined up with the turf.
const DESIGN_SHIFT: Vec3 = [-1.0234, 0, -0.5814];

/* ---------- shared primitives ---------- */

// Unit primitives shared by every practice green instance for the lifetime of
// the app (never disposed on purpose), scaled per mesh.
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_ICO = new THREE.IcosahedronGeometry(1, 0);
const ROUND_CYL = new THREE.CylinderGeometry(1, 1, 1, 16);
const PIN_CYL = new THREE.CylinderGeometry(1, 1, 1, 6);

/* ---------- putting surface outline ---------- */

// The surface is a kidney of six quadratic curves with a concave bite on its
// back left, drawn as (x, z) pairs. The collar and the apron are the same
// outline grown radially about the green's centre, which keeps the notch.
const GREEN_CENTRE: Pt = [1.02, 0.65];
const GREEN_START: Pt = [0.7, 0.68];
const GREEN_CURVES: { c: Pt; e: Pt }[] = [
  { c: [0.69, 0.82], e: [0.87, 0.855] }, // north west lobe
  { c: [1.18, 0.885], e: [1.34, 0.755] }, // north east
  { c: [1.42, 0.62], e: [1.24, 0.5] }, // east
  { c: [1.06, 0.42], e: [0.94, 0.5] }, // south
  { c: [0.86, 0.62], e: [0.73, 0.58] }, // the concave bite round the bunker
  { c: [0.66, 0.62], e: [0.7, 0.68] }, // west, closing
];

const GROW_COLLAR = 0.035;
const GROW_APRON = 0.095;

// Stacked tops, each a clear step above the last so nothing is ever coplanar
// with the pad beneath it. The pads themselves run below ground so no edge
// floats on the painted terrain.
const APRON_TOP = 0.002;
const COLLAR_TOP = 0.006;
const GREEN_TOP = 0.012;
const PAD_BOTTOM = -0.01;

function growPoint(p: Pt, amount: number): Pt {
  const dx = p[0] - GREEN_CENTRE[0];
  const dz = p[1] - GREEN_CENTRE[1];
  const len = Math.hypot(dx, dz) || 1;
  return [p[0] + (dx / len) * amount, p[1] + (dz / len) * amount];
}

// Extruded flat and translated so its top lands on topY and its box runs down
// to PAD_BOTTOM, which is what stops any pad edge floating on the ground.
function makeGreenGeometry(amount: number, topY: number) {
  const shape = new THREE.Shape();
  const start = growPoint(GREEN_START, amount);
  shape.moveTo(start[0], -start[1]);
  GREEN_CURVES.forEach(({ c, e }) => {
    const gc = growPoint(c, amount);
    const ge = growPoint(e, amount);
    shape.quadraticCurveTo(gc[0], -gc[1], ge[0], -ge[1]);
  });
  shape.closePath();
  const depth = topY - PAD_BOTTOM;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    steps: 1,
    curveSegments: 14,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, topY - depth, 0);
  return geo;
}

/* ---------- mesh helpers ---------- */

function Block({
  size,
  position,
  rotation = [0, 0, 0],
  material,
}: {
  size: Vec3;
  position: Vec3;
  rotation?: Vec3;
  material: THREE.Material;
}) {
  return (
    <mesh
      geometry={UNIT_BOX}
      material={material}
      scale={size}
      position={position}
      rotation={rotation}
      castShadow
      receiveShadow
    />
  );
}

// A flat elliptical slab: sand, a bunker lip or a target ring
function Disc({
  size,
  position,
  material,
}: {
  size: Vec3;
  position: Vec3;
  material: THREE.Material;
}) {
  return (
    <mesh
      geometry={ROUND_CYL}
      material={material}
      scale={size}
      position={position}
      castShadow
      receiveShadow
    />
  );
}

// A faceted swell in the putting surface, which is what gives the green its
// borrow when the light rakes across it
function Mound({
  size,
  position,
  rotation,
  material,
}: {
  size: Vec3;
  position: Vec3;
  rotation: Vec3;
  material: THREE.Material;
}) {
  return (
    <mesh
      geometry={UNIT_ICO}
      material={material}
      scale={size}
      position={position}
      rotation={rotation}
      castShadow
      receiveShadow
    />
  );
}

// One instanced mesh for a repeated part. Matrices are built once from a
// module level placement list, so nothing is allocated per frame and a run of
// practice balls costs a single draw call.
const INSTANCE_SCALE: Vec3 = [1, 1, 1];

function Instanced({
  geometry,
  material,
  items,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  items: readonly Placement[];
}) {
  const matrices = useMemo(() => {
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const scale = new THREE.Vector3();
    return items.map((item) => {
      const m = new THREE.Matrix4();
      pos.set(item.p[0], item.p[1], item.p[2]);
      const r = item.r ?? [0, 0, 0];
      euler.set(r[0], r[1], r[2]);
      quat.setFromEuler(euler);
      const s = item.s ?? INSTANCE_SCALE;
      scale.set(s[0], s[1], s[2]);
      return m.compose(pos, quat, scale);
    });
  }, [items]);

  const setRef = useCallback(
    (mesh: THREE.InstancedMesh | null) => {
      if (!mesh) return;
      for (let i = 0; i < matrices.length; i++) mesh.setMatrixAt(i, matrices[i]);
      mesh.instanceMatrix.needsUpdate = true;
    },
    [matrices]
  );

  if (items.length === 0) return null;
  const args: [THREE.BufferGeometry, THREE.Material, number] = [geometry, material, items.length];
  return <instancedMesh ref={setRef} args={args} castShadow receiveShadow frustumCulled={false} />;
}

/* ---------- materials ---------- */

// Turf, not architecture: the club's fairway green carries the surround, the
// old practice green limes carry the mown turf on top of it, and the only club
// gold in the model is on the five flags and the bunker rake.
function makeMaterials() {
  const flat = (color: string) =>
    new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 1 });
  return {
    putting: flat('#93cb52'),
    mow: flat('#7fb247'),
    // the same cut of turf does the collar round the surface and the whole of
    // the chipping lawn, which is what ties the two pads together
    fringe: flat('#6fa245'),
    // fairway-500 carries the surround the whole practice area sits on
    apron: flat('#5d7f58'),
    sand: flat('#ecc99b'),
    sandLip: flat('#d8b184'),
    chalk: flat('#fcf8ee'),
    gold: flat('#c9a24b'),
  };
}

type Mats = ReturnType<typeof makeMaterials>;

/* ---------- the putting surface ---------- */

// A true half and half alternation of mown bands, which is what makes a
// putting surface legible from directly above. They stand proud of the surface
// rather than sitting coplanar with it, because the painted ground takes no
// cast shadow and all the depth has to come from value steps.
const MOW_STRIPES: { z: number; len: number; cx: number }[] = [
  { z: 0.53, len: 0.29, cx: 1.095 },
  { z: 0.63, len: 0.62, cx: 1.02 },
  { z: 0.73, len: 0.59, cx: 1.025 },
  { z: 0.83, len: 0.19, cx: 0.975 },
];
const STRIPE_H = 0.006;

const MOUNDS: { x: number; z: number; r: number; h: number; spin: number }[] = [
  { x: 1.12, z: 0.72, r: 0.11, h: 0.02, spin: 0.6 },
  { x: 0.99, z: 0.59, r: 0.075, h: 0.018, spin: 1.9 },
];

function PuttingSurface({ mats }: { mats: Mats }) {
  return (
    <group>
      {MOW_STRIPES.map((s) => (
        <Block
          key={s.z}
          size={[s.len, STRIPE_H, 0.05]}
          position={[s.cx, GREEN_TOP, s.z]}
          material={mats.mow}
        />
      ))}
      {MOUNDS.map((m) => (
        <Mound
          key={`${m.x}:${m.z}`}
          size={[m.r, m.h, m.r]}
          position={[m.x, m.h - 0.006, m.z]}
          rotation={[0, m.spin, 0]}
          material={mats.mow}
        />
      ))}
    </group>
  );
}

/* ---------- flags ---------- */

// Five holes, so nobody mistakes it for a green out on the course. All five
// fly the same club gold on a white pin, which reads from any orbit height.
const GREEN_FLAGS: Pt[] = [
  [0.8, 0.72],
  [0.97, 0.81],
  [1.14, 0.57],
  [1.25, 0.7],
  [0.88, 0.6],
];

const FLAG_CUPS: Placement[] = GREEN_FLAGS.map(([x, z]) => ({
  p: [x, GREEN_TOP, z],
  s: [0.009, 0.006, 0.009],
}));
const FLAG_PINS: Placement[] = GREEN_FLAGS.map(([x, z]) => ({
  p: [x, 0.0525, z],
  s: [0.0035, 0.075, 0.0035],
}));
const FLAG_CLOTHS: Placement[] = GREEN_FLAGS.map(([x, z]) => ({
  p: [x + 0.019, 0.077, z],
  s: [0.038, 0.026, 0.006],
}));

const PRACTICE_BALLS: Placement[] = (
  [
    [0.92, 0.68],
    [0.95, 0.73],
    [1.0, 0.8],
    [1.18, 0.62],
    [1.24, 0.76],
    [1.11, 0.5],
    [0.86, 0.78],
  ] as Pt[]
).map(([x, z]) => ({ p: [x, 0.018, z] as Vec3, s: [0.008, 0.008, 0.008] as Vec3 }));

function Flags({ mats }: { mats: Mats }) {
  return (
    <group>
      <Instanced geometry={ROUND_CYL} material={mats.chalk} items={FLAG_CUPS} />
      <Instanced geometry={PIN_CYL} material={mats.chalk} items={FLAG_PINS} />
      <Instanced geometry={UNIT_BOX} material={mats.gold} items={FLAG_CLOTHS} />
      <Instanced geometry={UNIT_ICO} material={mats.chalk} items={PRACTICE_BALLS} />
    </group>
  );
}

/* ---------- practice bunker ---------- */

// A pot bunker filling the kidney's notch, on a turf mound of its own so it
// never hangs off the apron edge, with a rake left lying across the sand.
const BUNKER: Pt = [0.85, 0.5];

function PracticeBunker({ mats }: { mats: Mats }) {
  const [x, z] = BUNKER;
  return (
    <group position={[x, 0, z]}>
      <Disc size={[0.128, 0.014, 0.088]} position={[0, -0.003, 0]} material={mats.apron} />
      <Disc size={[0.098, 0.016, 0.063]} position={[0, -0.002, 0]} material={mats.sandLip} />
      <Disc size={[0.086, 0.012, 0.051]} position={[0, -0.004, 0]} material={mats.sand} />
      <Block size={[0.11, 0.008, 0.008]} position={[0.01, 0.006, -0.01]} rotation={[0, 0.5, 0]} material={mats.gold} />
      <Block
        size={[0.012, 0.008, 0.04]}
        position={[-0.038, 0.006, -0.036]}
        rotation={[0, 0.5, 0]}
        material={mats.chalk}
      />
    </group>
  );
}

/* ---------- chipping lawn ---------- */

// A mown pad off the green's south east shoulder, turned to sit parallel to
// the apron edge and lapped onto it so the pair reads as one practice area
// rather than two loose shapes. Everything on it is laid out in the pad's own space.
const LAWN_POS: Vec3 = [1.235, 0, 0.365];
const LAWN_ROT: Vec3 = [0, -0.42, 0];
const LAWN_W = 0.3;
const LAWN_D = 0.17;
const LAWN_TOP = 0.004;
const LAWN_BAND_XS = [-0.1, 0, 0.1];
const LAWN_TARGETS: Pt[] = [
  [-0.09, -0.03],
  [0, 0.04],
  [0.09, -0.02],
];

const CHIP_BALLS: Placement[] = (
  [
    [-0.12, 0.05],
    [-0.05, -0.06],
    [0.035, 0.07],
    [0.07, -0.055],
    [0.12, 0.05],
    [-0.02, -0.03],
    [0.13, -0.06],
    [-0.13, 0],
  ] as Pt[]
).map(([x, z]) => ({ p: [x, 0.012, z] as Vec3, s: [0.008, 0.008, 0.008] as Vec3 }));

function ChippingLawn({ mats }: { mats: Mats }) {
  return (
    <group position={LAWN_POS} rotation={LAWN_ROT}>
      <Block
        size={[LAWN_W, LAWN_TOP - PAD_BOTTOM, LAWN_D]}
        position={[0, (LAWN_TOP + PAD_BOTTOM) / 2, 0]}
        material={mats.fringe}
      />
      {LAWN_BAND_XS.map((x) => (
        <Block key={x} size={[0.05, STRIPE_H, 0.15]} position={[x, 0.005, 0]} material={mats.mow} />
      ))}
      {LAWN_TARGETS.map(([x, z]) => (
        <group key={`${x}:${z}`}>
          <Disc size={[0.022, 0.008, 0.022]} position={[x, 0.006, z]} material={mats.chalk} />
          <Disc size={[0.015, 0.008, 0.015]} position={[x, 0.0075, z]} material={mats.fringe} />
        </group>
      ))}
      <Instanced geometry={UNIT_ICO} material={mats.chalk} items={CHIP_BALLS} />
    </group>
  );
}

/* ---------- the practice area ---------- */

export default function PracticeGreen() {
  const mats = useMemo(() => makeMaterials(), []);

  const geos = useMemo(
    () => ({
      apron: makeGreenGeometry(GROW_APRON, APRON_TOP),
      fringe: makeGreenGeometry(GROW_COLLAR, COLLAR_TOP),
      green: makeGreenGeometry(0, GREEN_TOP),
    }),
    []
  );

  // this repo has a StrictMode disposal history, so everything this component
  // allocated goes back on unmount and nothing shared is touched
  useEffect(
    () => () => {
      Object.values(mats).forEach((m) => m.dispose());
      Object.values(geos).forEach((g) => g.dispose());
    },
    [mats, geos]
  );

  return (
    // spun a half turn so the chipping lawn and the open approach face +Z,
    // then shifted inside it so the design frame lands on the origin
    <group rotation={[0, Math.PI, 0]}>
      <group position={DESIGN_SHIFT}>
        <mesh geometry={geos.apron} material={mats.apron} castShadow receiveShadow />
        <mesh geometry={geos.fringe} material={mats.fringe} castShadow receiveShadow />
        <mesh geometry={geos.green} material={mats.putting} castShadow receiveShadow />
        <PuttingSurface mats={mats} />
        <PracticeBunker mats={mats} />
        <Flags mats={mats} />
        <ChippingLawn mats={mats} />
      </group>
    </group>
  );
}

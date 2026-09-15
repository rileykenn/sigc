'use client';

import { useEffect, useMemo } from 'react';
import * as THREE from 'three';

// The club's cart parking and charging yard. Centred on the origin, ground at
// y = 0, with the open side the carts drive in and out of facing +Z. A paved
// apron with a kerb on the three closed sides carries five marked bays under a
// shallow skillion canopy in the same navy corrugated iron as the clubhouse,
// each bay served by its own charging post standing against a cream
// weatherboard back wall, and a short approach strip runs out of the open side
// so the yard reads as joined to whatever cart route reaches it.

// Open car park: paving, painted bays and charging posts, no canopy. The
// tallest thing is now the yard sign, well under the old roof line.
export const CART_YARD_FOOTPRINT = { w: 0.62, d: 0.44, h: 0.095 };

type Vec3 = [number, number, number];

/* ---------- paved apron ---------- */

const SLAB_W = 0.62;
const SLAB_D = 0.44;
const SLAB_HALF_W = SLAB_W / 2;
const SLAB_HALF_D = SLAB_D / 2;
const SLAB_T = 0.018;
// the apron stands a hair proud of the ground so it never fights the terrain
const SLAB_TOP = 0.003;

const KERB_W = 0.014;
const KERB_TOP = 0.01;
const KERB_BOTTOM = -0.012;

/* ---------- bays and line marking ---------- */

const BAY_COUNT = 5;
// a cart is 0.088 across its roof, so this leaves 0.0135 of clearance a side
const BAY_PITCH = 0.115;
// where a parked cart's origin sits: nosed up towards the chargers, with its
// whole body well inside the canopy
const BAY_Z = -0.04;
// painted extent of a bay along z
const BAY_HEAD_Z = -0.15;
const BAY_OPEN_Z = 0.11;

const LINE_W = 0.005;
const LINE_H = 0.004;
// buried in the slab and standing 0.001 proud of it, so the paint never z-fights
const LINE_Y = SLAB_TOP - 0.001;

const BAY_XS: number[] = Array.from(
  { length: BAY_COUNT },
  (_, i) => (i - (BAY_COUNT - 1) / 2) * BAY_PITCH
);
// the six dividing lines, one down each side of every bay
const LINE_XS: number[] = Array.from(
  { length: BAY_COUNT + 1 },
  (_, i) => (i - BAY_COUNT / 2) * BAY_PITCH
);

/* ---------- back wall ---------- */


/* ---------- charging posts ---------- */

const CHARGER_Z = -0.168;
const CHARGER_H = 0.055;
const CHARGER_SIZE = 0.014;

/* ---------- canopy ---------- */





/* ---------- approach ---------- */

// Not geometry: just the waypoint the docking curve aims at on its way from
// the route into a bay. The yard meets the route directly, with no apron.
const APPROACH_Z = 0.3;

/* ---------- docking contract ---------- */

// Where a parked cart's origin belongs and the yaw it holds while it sits
// there, in this model's own space at scale 1. The caller transforms these by
// the prop's position, rotation and scale.
export type CartBay = { x: number; z: number; yaw: number };

// A cart faces +Z at yaw 0, so a cart nosed in with its back to the open side
// faces -Z and holds yaw Math.PI.
export const CART_YARD_BAYS: CartBay[] = BAY_XS.map((x) => ({ x, z: BAY_Z, yaw: Math.PI }));

// The staging point just outside the open side. Yaw 0 is the outbound heading
// (+Z, pointing away from the yard); a cart pulling in runs the reverse, which
// is the same yaw the bay itself asks for.
export const CART_YARD_APPROACH = { x: 0, z: APPROACH_Z, yaw: 0 };

/* ---------- shared primitives ---------- */

// One unit cube plus a couple of round primitives, shared by every cart yard
// instance for the lifetime of the app (never disposed on purpose).
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_ICO = new THREE.IcosahedronGeometry(1, 0);
// the charging lead, coiled and hung off the front of its post
const CABLE_LOOP = new THREE.TorusGeometry(0.008, 0.0016, 4, 10);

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

/* ---------- materials ---------- */

function makeMaterials() {
  const flat = (color: string) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 1 });
  return {
    paving: flat('#b9b1a4'),
    pavingAlt: flat('#aaa294'),
    kerb: flat('#9c9488'),
    line: flat('#f4f1e6'),
    cream: flat('#f1ebdd'),
    board: flat('#ded4be'),
    roof: flat('#2f3a4a'),
    roofAlt: flat('#3a4557'),
    rib: flat('#27303e'),
    steel: flat('#aeb4bd'),
    charger: flat('#2a2f38'),
    chargerHead: flat('#39404d'),
    cable: flat('#1d2024'),
    gold: flat('#c9a24b'),
    goldDeep: flat('#ac863a'),
    shrubA: flat('#4f8a3c'),
    shrubB: flat('#417732'),
    lamp: new THREE.MeshStandardMaterial({
      color: '#f6d98a',
      emissive: new THREE.Color('#c9a24b'),
      emissiveIntensity: 0.7,
      flatShading: true,
      roughness: 1,
    }),
  };
}

type Mats = ReturnType<typeof makeMaterials>;

/* ---------- parts ---------- */

// A charging post at the head of one bay: a squat footing, a slim dark stem, a
// head with a gold indicator lamp on the face the cart noses up to, and the
// lead coiled on a hook below it.
function Charger({ x, mats }: { x: number; mats: Mats }) {
  return (
    <group position={[x, 0, CHARGER_Z]}>
      <Block size={[0.024, 0.01, 0.022]} position={[0, 0.005, 0]} material={mats.chargerHead} />
      <Block size={[CHARGER_SIZE, CHARGER_H, CHARGER_SIZE]} position={[0, CHARGER_H / 2, 0]} material={mats.charger} />
      <Block size={[0.02, 0.012, 0.018]} position={[0, 0.049, 0]} material={mats.chargerHead} />
      <mesh
        geometry={UNIT_ICO}
        material={mats.lamp}
        scale={0.0038}
        position={[0, 0.0515, 0.0098]}
        castShadow
        receiveShadow
      />
      <mesh
        geometry={CABLE_LOOP}
        material={mats.cable}
        position={[0, 0.03, 0.008]}
        castShadow
        receiveShadow
      />
    </group>
  );
}

// A painted bay divider, buried in the slab so only the top skims of it show
function BayLine({ x, mats }: { x: number; mats: Mats }) {
  return (
    <Block
      size={[LINE_W, LINE_H, BAY_OPEN_Z - BAY_HEAD_Z]}
      position={[x, LINE_Y, (BAY_HEAD_Z + BAY_OPEN_Z) / 2]}
      material={mats.line}
    />
  );
}




/* ---------- planting ---------- */

function Shrub({ x, z, r, material }: { x: number; z: number; r: number; material: THREE.Material }) {
  return (
    <mesh
      geometry={UNIT_ICO}
      material={material}
      scale={[r, r * 0.85, r]}
      position={[x, r * 0.85, z]}
      rotation={[0, r * 21, 0]}
      castShadow
      receiveShadow
    />
  );
}

/* ---------- the yard ---------- */

// A low sign on its own post at the closed end, since there is no wall to
// hang it on. Reads as the charging station's nameplate.
function YardSign({ mats }: { mats: Mats }) {
  const z = -0.2;
  return (
    <group>
      <Block size={[0.008, 0.07, 0.008]} position={[0, 0.035, z]} material={mats.charger} />
      <Block size={[0.12, 0.034, 0.006]} position={[0, 0.078, z]} material={mats.goldDeep} />
      <Block size={[0.104, 0.022, 0.004]} position={[0, 0.078, z + 0.004]} material={mats.gold} />
    </group>
  );
}

export default function CartYard() {
  const mats = useMemo(() => makeMaterials(), []);

  useEffect(
    () => () => {
      Object.values(mats).forEach((m) => m.dispose());
    },
    [mats]
  );

  return (
    <group>
      {/* paved apron, sunk below ground so no edge ever floats */}
      <Block
        size={[SLAB_W, SLAB_T, SLAB_D]}
        position={[0, SLAB_TOP - SLAB_T / 2, 0]}
        material={mats.paving}
      />

      {/* kerb along the three closed sides */}
      {[1, -1].map((s) => (
        <Block
          key={s}
          size={[KERB_W, KERB_TOP - KERB_BOTTOM, SLAB_D]}
          position={[s * (SLAB_HALF_W - KERB_W / 2), (KERB_TOP + KERB_BOTTOM) / 2, 0]}
          material={mats.kerb}
        />
      ))}
      <Block
        size={[SLAB_W, KERB_TOP - KERB_BOTTOM, KERB_W]}
        position={[0, (KERB_TOP + KERB_BOTTOM) / 2, -(SLAB_HALF_D - KERB_W / 2)]}
        material={mats.kerb}
      />

      {/* bay marking: a line down each side of every bay and a stop bar */}
      {LINE_XS.map((x) => (
        <BayLine key={x} x={x} mats={mats} />
      ))}
      <Block
        size={[BAY_PITCH * BAY_COUNT, LINE_H, LINE_W]}
        position={[0, LINE_Y, BAY_HEAD_Z]}
        material={mats.line}
      />

      {/* charging posts at the head of each bay, and the yard sign */}
      {BAY_XS.map((x) => (
        <Charger key={x} x={x} mats={mats} />
      ))}
      <YardSign mats={mats} />


      {/* planting at the closed end */}
      <Shrub x={-0.235} z={-0.252} r={0.03} material={mats.shrubA} />
      <Shrub x={0.2} z={-0.248} r={0.024} material={mats.shrubB} />
      <Shrub x={-0.12} z={-0.262} r={0.019} material={mats.shrubB} />
    </group>
  );
}

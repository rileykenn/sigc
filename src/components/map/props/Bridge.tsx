'use client';

import { useEffect, useMemo } from 'react';
import * as THREE from 'three';

// Low-poly timber footbridge for golfers. Centred on the origin, spanning
// along the X axis (walk direction is +X / -X), y up, ground at y = 0. The
// deck follows a shallow circular arc, with square-post railings on both
// sides, two stringer beams underneath, stone abutments that reach below
// ground so the bridge never floats, packed-earth ramps at each end and a
// small lantern post on the +X abutment.

export const BRIDGE_FOOTPRINT = { w: 0.6, d: 0.16, h: 0.12 };

type Vec3 = [number, number, number];

/* ---------- dimensions ---------- */

// planked deck spans x in [-DECK_HALF, DECK_HALF]
const DECK_HALF = 0.225;
const DECK_WIDTH = 0.14;
// deck top height at the ends and how much it rises in the middle
const Y_END = 0.022;
const RISE = 0.05;
const Y_MID = Y_END + RISE;
// circle through the three deck points (chord 2 * DECK_HALF, sagitta RISE)
const ARC_R = (DECK_HALF * DECK_HALF + RISE * RISE) / (2 * RISE);
const ARC_CY = Y_MID - ARC_R;

const PLANK_COUNT = 13;
const PLANK_PITCH = (2 * DECK_HALF) / PLANK_COUNT;
const PLANK_LEN = 0.032; // along x, leaves a hairline gap between planks
const PLANK_T = 0.012;

const POST_SIZE = 0.014;
const POST_H = 0.036;
const POST_XS = [-0.21, -0.14, -0.07, 0, 0.07, 0.14, 0.21];
const RAIL_Z = DECK_WIDTH / 2 + 0.003;
const HANDRAIL_LIFT = 0.038;
const MIDRAIL_LIFT = 0.017;
const CAP_LIFT = 0.047;

const STRINGER_Z = 0.045;
const STRINGER_W = 0.016;
const STRINGER_D = 0.022;
const BEARER_XS = [-0.12, 0, 0.12];

// just past the last plank's edge (0.2237) so the kerbs never z-fight the deck
const ABUT_IN = 0.2245;
const ABUT_OUT = 0.26;
const ABUT_LEN = ABUT_OUT - ABUT_IN;
const ABUT_CX = (ABUT_IN + ABUT_OUT) / 2;
const ABUT_BOTTOM = -0.03;

const RAMP_LEN = 0.045;
const RAMP_W = 0.13;

/* ---------- deck contract ---------- */

// Where the deck meets the ground at each end, in this model's own space at
// scale 1. A route point snapped to one of these is what puts a cart on the
// bridge. Index 0 is the -x end, index 1 the +x end.
export const BRIDGE_ENDS: { x: number; z: number }[] = [
  { x: -DECK_HALF, z: 0 },
  { x: DECK_HALF, z: 0 },
];

// Half the drivable span and half the usable deck width, so the cart driver
// can tell when a cart is actually on the planks.
export const BRIDGE_DECK_HALF = DECK_HALF;
export const BRIDGE_DECK_HALF_WIDTH = DECK_WIDTH / 2;

// Height of the deck surface at a local x, flat beyond the span. The planks
// sit PLANK_T thick on top of the arc line, which is what a cart rides on.
export function bridgeDeckY(x: number): number {
  const clamped = Math.min(DECK_HALF, Math.max(-DECK_HALF, x));
  return arcY(clamped) + PLANK_T / 2;
}

// Slope of the deck at a local x, as a rotation about the across-deck axis.
// Positive x is downhill, matching arcTilt.
export function bridgeDeckPitch(x: number): number {
  const clamped = Math.min(DECK_HALF, Math.max(-DECK_HALF, x));
  return arcTilt(clamped);
}

/* ---------- arc helpers ---------- */

// deck top height at x
function arcY(x: number) {
  return ARC_CY + Math.sqrt(ARC_R * ARC_R - x * x);
}

// rotation about z that lays a piece tangent to the deck at x
function arcTilt(x: number) {
  return -Math.asin(x / ARC_R);
}

/* ---------- shared primitives ---------- */

// One unit cube scaled per mesh, shared by every bridge instance for the
// lifetime of the app (never disposed on purpose).
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
// four-sided pyramid for the lantern roof
const LANTERN_ROOF = new THREE.ConeGeometry(0.018, 0.012, 4);

// A solid timber stringer: the deck profile, thickened downward and extruded
// across z. Flat shading turns the arc into clean facets.
function makeStringerGeometry() {
  const shape = new THREE.Shape();
  const steps = 12;
  const top = (x: number) => arcY(x) - PLANK_T;
  for (let i = 0; i <= steps; i++) {
    const x = -DECK_HALF + (2 * DECK_HALF * i) / steps;
    if (i === 0) shape.moveTo(x, top(x));
    else shape.lineTo(x, top(x));
  }
  for (let i = steps; i >= 0; i--) {
    const x = -DECK_HALF + (2 * DECK_HALF * i) / steps;
    shape.lineTo(x, top(x) - STRINGER_D);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: STRINGER_W, bevelEnabled: false, steps: 1 });
  geo.translate(0, 0, -STRINGER_W / 2);
  return geo;
}

// Packed-earth ramp for the +X end (local x grows away from the bridge).
// It tucks into the abutment and dips below ground so no edge shows.
function makeRampGeometry() {
  const shape = new THREE.Shape();
  const top = Y_END - 0.004;
  shape.moveTo(-0.012, -0.02);
  shape.lineTo(-0.012, top);
  shape.lineTo(0.012, top - 0.003);
  shape.lineTo(RAMP_LEN, 0.002);
  shape.lineTo(RAMP_LEN + 0.006, -0.02);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: RAMP_W, bevelEnabled: false, steps: 1 });
  geo.translate(0, 0, -RAMP_W / 2);
  return geo;
}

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

/* ---------- parts ---------- */

// One deck board, laid tangent to the arc with its top face on the curve
function Plank({ index, material }: { index: number; material: THREE.Material }) {
  const x = -DECK_HALF + PLANK_PITCH * (index + 0.5);
  const tilt = arcTilt(x);
  // shift the centre half a thickness down along the plank's own up axis
  const cx = x + (PLANK_T / 2) * Math.sin(tilt);
  const cy = arcY(x) - (PLANK_T / 2) * Math.cos(tilt);
  return (
    <Block
      size={[PLANK_LEN, PLANK_T, DECK_WIDTH]}
      position={[cx, cy, 0]}
      rotation={[0, 0, tilt]}
      material={material}
    />
  );
}

// A rail run: straight lengths between consecutive posts, each rotated to
// the chord between its post tops so the run follows the arc
function Rail({
  z,
  lift,
  height,
  width,
  material,
}: {
  z: number;
  lift: number;
  height: number;
  width: number;
  material: THREE.Material;
}) {
  const segments = useMemo(() => {
    const out: { x: number; y: number; len: number; angle: number }[] = [];
    for (let i = 0; i < POST_XS.length - 1; i++) {
      const x1 = POST_XS[i];
      const x2 = POST_XS[i + 1];
      const y1 = arcY(x1) + lift;
      const y2 = arcY(x2) + lift;
      const dx = x2 - x1;
      const dy = y2 - y1;
      out.push({
        x: (x1 + x2) / 2,
        y: (y1 + y2) / 2,
        // run the rail through the posts so the joints close
        len: Math.hypot(dx, dy) + POST_SIZE * 0.75,
        angle: Math.atan2(dy, dx),
      });
    }
    return out;
  }, [lift]);

  return (
    <>
      {segments.map((s, i) => (
        <Block
          key={i}
          size={[s.len, height, width]}
          position={[s.x, s.y, z]}
          rotation={[0, 0, s.angle]}
          material={material}
        />
      ))}
    </>
  );
}

// Posts with caps plus a handrail and a mid rail down one side of the deck
function Railing({
  z,
  post,
  cap,
  handrail,
}: {
  z: number;
  post: THREE.Material;
  cap: THREE.Material;
  handrail: THREE.Material;
}) {
  return (
    <group>
      {POST_XS.map((x) => {
        const y = arcY(x);
        return (
          <group key={x}>
            {/* sunk a touch into the deck so it never floats on a tilted plank */}
            <Block size={[POST_SIZE, POST_H, POST_SIZE]} position={[x, y + POST_H / 2 - 0.003, z]} material={post} />
            <Block size={[0.02, 0.008, 0.02]} position={[x, y + CAP_LIFT, z]} material={cap} />
          </group>
        );
      })}
      <Rail z={z} lift={HANDRAIL_LIFT} height={0.01} width={0.016} material={handrail} />
      <Rail z={z} lift={MIDRAIL_LIFT} height={0.009} width={0.009} material={post} />
    </group>
  );
}

// Stone abutment: a wide footing below ground, a block carrying the deck
// end and two kerb stones flush with the deck top
function Abutment({
  side,
  footing,
  stone,
  kerb,
}: {
  side: 1 | -1;
  footing: THREE.Material;
  stone: THREE.Material;
  kerb: THREE.Material;
}) {
  const cx = side * ABUT_CX;
  const blockTop = Y_END - PLANK_T;
  const footTop = -0.008;
  return (
    <group>
      <Block
        size={[ABUT_LEN + 0.006, footTop - ABUT_BOTTOM, 0.16]}
        position={[cx, (footTop + ABUT_BOTTOM) / 2, 0]}
        material={footing}
      />
      <Block
        size={[ABUT_LEN, blockTop + 0.01, 0.15]}
        position={[cx, (blockTop - 0.01) / 2, 0]}
        material={stone}
      />
      {[1, -1].map((zs) => (
        <Block
          key={zs}
          size={[ABUT_LEN, Y_END - blockTop, 0.014]}
          position={[cx, (Y_END + blockTop) / 2, zs * 0.068]}
          material={kerb}
        />
      ))}
    </group>
  );
}

function Ramp({ side, geometry, material }: { side: 1 | -1; geometry: THREE.BufferGeometry; material: THREE.Material }) {
  return (
    <mesh
      geometry={geometry}
      material={material}
      position={[side * ABUT_OUT, 0, 0]}
      rotation={[0, side > 0 ? 0 : Math.PI, 0]}
      castShadow
      receiveShadow
    />
  );
}

// A little lantern on a post, standing on the +X abutment's kerb stone
function Lantern({
  position,
  iron,
  glass,
}: {
  position: Vec3;
  iron: THREE.Material;
  glass: THREE.Material;
}) {
  return (
    <group position={position}>
      <Block size={[0.018, 0.008, 0.018]} position={[0, 0.004, 0]} material={iron} />
      <Block size={[0.012, 0.06, 0.012]} position={[0, 0.03, 0]} material={iron} />
      <Block size={[0.024, 0.008, 0.024]} position={[0, 0.062, 0]} material={iron} />
      <Block size={[0.02, 0.02, 0.02]} position={[0, 0.076, 0]} material={glass} />
      <mesh
        geometry={LANTERN_ROOF}
        material={iron}
        position={[0, 0.092, 0]}
        rotation={[0, Math.PI / 4, 0]}
        castShadow
        receiveShadow
      />
    </group>
  );
}

/* ---------- the bridge ---------- */

export default function Bridge() {
  const mats = useMemo(() => {
    const flat = (color: string) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 1 });
    return {
      plankA: flat('#b98a5a'),
      plankB: flat('#a87b4d'),
      post: flat('#6e4a2f'),
      cap: flat('#5e3f28'),
      handrail: flat('#8a6440'),
      stringer: flat('#7a5236'),
      footing: flat('#7a736a'),
      stone: flat('#8c8478'),
      kerb: flat('#9b948a'),
      earth: flat('#8b7355'),
      iron: flat('#3a3330'),
      glass: new THREE.MeshStandardMaterial({
        color: '#ffd98a',
        emissive: '#ffb347',
        emissiveIntensity: 0.6,
        flatShading: true,
        roughness: 1,
      }),
    };
  }, []);

  const geos = useMemo(() => ({ stringer: makeStringerGeometry(), ramp: makeRampGeometry() }), []);

  useEffect(
    () => () => {
      Object.values(mats).forEach((m) => m.dispose());
      Object.values(geos).forEach((g) => g.dispose());
    },
    [mats, geos]
  );

  return (
    <group>
      {/* deck */}
      {Array.from({ length: PLANK_COUNT }, (_, i) => (
        <Plank key={i} index={i} material={i % 2 === 0 ? mats.plankA : mats.plankB} />
      ))}

      {/* stringers and cross bearers under the deck */}
      {[1, -1].map((zs) => (
        <mesh
          key={zs}
          geometry={geos.stringer}
          material={mats.stringer}
          position={[0, 0, zs * STRINGER_Z]}
          castShadow
          receiveShadow
        />
      ))}
      {BEARER_XS.map((x) => (
        <Block
          key={x}
          size={[0.014, STRINGER_D, STRINGER_Z * 2 + STRINGER_W]}
          position={[x, arcY(x) - PLANK_T - STRINGER_D / 2, 0]}
          rotation={[0, 0, arcTilt(x)]}
          material={mats.stringer}
        />
      ))}

      {/* railings */}
      <Railing z={RAIL_Z} post={mats.post} cap={mats.cap} handrail={mats.handrail} />
      <Railing z={-RAIL_Z} post={mats.post} cap={mats.cap} handrail={mats.handrail} />

      {/* abutments and ramps */}
      <Abutment side={1} footing={mats.footing} stone={mats.stone} kerb={mats.kerb} />
      <Abutment side={-1} footing={mats.footing} stone={mats.stone} kerb={mats.kerb} />
      <Ramp side={1} geometry={geos.ramp} material={mats.earth} />
      <Ramp side={-1} geometry={geos.ramp} material={mats.earth} />

      {/* a lantern to greet golfers at the +X end */}
      <Lantern position={[ABUT_CX, Y_END, 0.068]} iron={mats.iron} glass={mats.glass} />
    </group>
  );
}

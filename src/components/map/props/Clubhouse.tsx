'use client';

import { useEffect, useMemo } from 'react';
import { useTexture } from '@react-three/drei';
import * as THREE from 'three';

// One clubhouse. Centred on the origin, floor at y = 0, front facing +Z.
//
// A single pale weatherboard block under one steep navy gable, with a broken
// back verandah along the front and a cross gabled entry bay in the middle of
// it. The bay's gable carries the club crest in a gold framed sign board,
// which is the only image texture in the scene. Gold picks out the ridge
// cappings, the barge boards and the verandah fascias, so the roof plan is
// what says "club colours" from straight above.
//
// The roof takes the navy and the walls take the sand, because the view is a
// shallow aerial and the roof is most of what the eye gets, while pale walls
// keep the building bright rather than a dark lump on green grass.

export const CLUBHOUSE_FOOTPRINT = { w: 1.1, d: 0.8, h: 0.4 };

type Vec3 = [number, number, number];

/* ---------- deck ---------- */

const DECK_HALF_W = 0.52;
const DECK_FRONT_Z = 0.34;
const DECK_BACK_Z = -0.34;
const DECK_TOP = 0.022;
// the deck runs below ground so no edge of it can ever float on the terrain
const DECK_BOTTOM = -0.02;

/* ---------- body ---------- */

const BODY_HALF_W = 0.49;
const BODY_FRONT_Z = 0.16;
const BODY_BACK_Z = -0.32;
const WALL_TOP = 0.18;
const SKIRT_TOP = 0.042;

/* ---------- main roof ---------- */

const ROOF_SLOPE = 0.7;
const ROOF_T = 0.016;
// a slab of perpendicular thickness ROOF_T is this thick measured vertically
const ROOF_TV = ROOF_T * Math.hypot(1, ROOF_SLOPE);
const EAVE_OVER = 0.06;
const ROOF_HALF_W = BODY_HALF_W + EAVE_OVER;
const ROOF_BACK_Z = BODY_BACK_Z - EAVE_OVER;
// the ridge sits over the middle of the body; the front slope stops at the
// wall, where the shallower verandah roof takes over
const RIDGE_Z = (BODY_FRONT_Z + BODY_BACK_Z) / 2;
const RIDGE_Y = WALL_TOP + ROOF_TV + ROOF_SLOPE * (BODY_FRONT_Z - RIDGE_Z);
const GABLE_APEX_Y = RIDGE_Y - ROOF_TV;
const FRONT_EAVE_Y = RIDGE_Y - ROOF_SLOPE * (BODY_FRONT_Z - RIDGE_Z);
const BACK_EAVE_Y = RIDGE_Y - ROOF_SLOPE * (RIDGE_Z - ROOF_BACK_Z);

/* ---------- entry bay ---------- */

const BAY_HALF_W = 0.22;
const BAY_FRONT_Z = 0.32;
const BAY_BACK_Z = 0.14;
// no side overhang: the bay's flanks are buried in the verandah roof anyway,
// and an overhang there would cut into it
const BAY_ROOF_FRONT_Z = BAY_FRONT_Z + EAVE_OVER;
// same pitch and same eave height as the main roof, so the narrower span puts
// this ridge lower and the bay reads as subordinate
const BAY_RIDGE_Y = WALL_TOP + ROOF_TV + ROOF_SLOPE * BAY_HALF_W;
const BAY_GABLE_APEX_Y = BAY_RIDGE_Y - ROOF_TV;
const BAY_EAVE_Y = BAY_RIDGE_Y - ROOF_SLOPE * BAY_HALF_W;
// where this ridge dies into the main front slope
const BAY_ROOF_BACK_Z = RIDGE_Z + (RIDGE_Y - BAY_RIDGE_Y) / ROOF_SLOPE;
const BAY_ROOF_MID_Z = (BAY_ROOF_FRONT_Z + BAY_ROOF_BACK_Z) / 2;
const BAY_ROOF_LEN = BAY_ROOF_FRONT_Z - BAY_ROOF_BACK_Z;

/* ---------- verandah ---------- */

const VER_SPRING_Y = 0.176;
const VER_SLOPE = 0.21;
const VER_T = 0.012;
const VER_TV = VER_T * Math.hypot(1, VER_SLOPE);
const VER_BACK_Z = BODY_FRONT_Z - 0.008;
const VER_FRONT_Z = 0.36;
const POST_Z = 0.315;
const POST_SIZE = 0.018;
const POST_XS = [0.25, 0.36, 0.47];
// the wing ends just inside the bay wall so no two faces finish flush
const WING_INNER = BAY_HALF_W - 0.005;
const WING_W = ROOF_HALF_W - WING_INNER;
const WING_CX = (ROOF_HALF_W + WING_INNER) / 2;

// top surface of the verandah roof at a given z
function verandahY(z: number) {
  return VER_SPRING_Y - VER_SLOPE * (z - BODY_FRONT_Z);
}

const VER_EAVE_Y = verandahY(VER_FRONT_Z);
const POST_TOP = verandahY(POST_Z) - VER_TV;

/* ---------- windows ---------- */

const WINDOW_XS = [0.275, 0.365, 0.455];

/* ---------- sign board ---------- */

// the crest file is 800 by 748
const CREST_W = 0.2;
const CREST_H = (CREST_W * 748) / 800;
const FRAME_W = 0.24;
const FRAME_H = 0.23;
// The bay gable apex is y 0.334 and its rake falls to y 0.1995 at the bay
// edge, so a 0.24 wide board can reach y 0.2607 before its top corners cut
// the rake. Centred at 0.145 it spans 0.030 to 0.260, which clears the rake
// above and the deck below.
const BANNER_Y = 0.145;
const FRAME_Z = 0.3255;
const BOARD_Z = 0.32425;
const CREST_Z = 0.3292;

/* ---------- entrance banner ---------- */

// The gable board is only as wide as the entry bay, which is 0.44, so at map
// zoom it is a few pixels. A free standing banner in front of the verandah
// carries the crest at a size that actually reads, which is what the club
// would put at its entrance anyway.
const BANNER_W = 0.52;
const BANNER_H = 0.3;
const BANNER_CREST_W = 0.3;
const BANNER_CREST_H = (BANNER_CREST_W * 748) / 800;
const BANNER_MID_Y = 0.215;
const BANNER_Z = 0.46;
const BANNER_POST_X = 0.285;

/* ---------- shared primitives ---------- */

// Unit primitives shared by every clubhouse instance for the lifetime of the
// app (never disposed on purpose), scaled per mesh.
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_ICO = new THREE.IcosahedronGeometry(1, 0);
const UNIT_PLANE = new THREE.PlaneGeometry(1, 1);

/* ---------- geometry factories ---------- */

// A gabled roof slab: a chevron profile in the shape's XY plane, extruded
// through its depth. Shape x is the across ridge axis and shape y is world up,
// so the caller either leaves it running along z or turns it a quarter turn.
function makeRoofGeometry(
  halfA: number,
  halfB: number,
  ridgeY: number,
  slope: number,
  vThickness: number,
  depth: number
) {
  const yA = ridgeY - slope * halfA;
  const yB = ridgeY - slope * halfB;
  const shape = new THREE.Shape();
  shape.moveTo(-halfA, yA);
  shape.lineTo(0, ridgeY);
  shape.lineTo(halfB, yB);
  shape.lineTo(halfB, yB - vThickness);
  shape.lineTo(0, ridgeY - vThickness);
  shape.lineTo(-halfA, yA - vThickness);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, steps: 1 });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

// A gable infill: the triangle of wall between the eave line and the roof
// underside, extruded through the wall and sitting on its own y = 0.
function makeGableGeometry(halfSpan: number, apex: number, thickness: number) {
  const shape = new THREE.Shape();
  shape.moveTo(-halfSpan, 0);
  shape.lineTo(halfSpan, 0);
  shape.lineTo(0, apex);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, steps: 1 });
  geo.translate(0, 0, -thickness / 2);
  return geo;
}

const MAIN_ROOF = makeRoofGeometry(
  RIDGE_Z - ROOF_BACK_Z,
  BODY_FRONT_Z - RIDGE_Z,
  RIDGE_Y,
  ROOF_SLOPE,
  ROOF_TV,
  ROOF_HALF_W * 2
);
const BAY_ROOF = makeRoofGeometry(BAY_HALF_W, BAY_HALF_W, BAY_RIDGE_Y, ROOF_SLOPE, ROOF_TV, BAY_ROOF_LEN);
const END_GABLE = makeGableGeometry(BODY_FRONT_Z - RIDGE_Z, GABLE_APEX_Y - WALL_TOP, 0.02);
const BAY_GABLE = makeGableGeometry(BAY_HALF_W, BAY_GABLE_APEX_Y - WALL_TOP, 0.02);

/* ---------- rake helpers ---------- */

// Turns a rotation end for end when it would leave a board's own up axis
// pointing downwards. A box is symmetric, so this only fixes which way the
// half thickness offset below has to move.
function upright(angle: number) {
  if (Math.cos(angle) >= 0) return angle;
  const flipped = angle + Math.PI;
  return flipped > Math.PI ? flipped - 2 * Math.PI : flipped;
}

// A board or slab laid on a slope running in the ZY plane, given the two ends
// of its top surface. It is pushed down half its thickness along its own up
// axis so its top face lands on that line, and `over` lengthens it past the
// first end so a rake board can run through the ridge joint.
function rakeZ(z1: number, y1: number, z2: number, y2: number, thickness: number, over: number) {
  const dz = z2 - z1;
  const dy = y2 - y1;
  const base = Math.hypot(dz, dy);
  const rot = upright(-Math.atan2(dy, dz));
  return {
    len: base + over,
    cz: (z1 + z2) / 2 - (over / 2) * (dz / base) - (thickness / 2) * Math.sin(rot),
    cy: (y1 + y2) / 2 - (over / 2) * (dy / base) - (thickness / 2) * Math.cos(rot),
    rot,
  };
}

// The same, for a slope running in the XY plane
function rakeX(x1: number, y1: number, x2: number, y2: number, thickness: number, over: number) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const base = Math.hypot(dx, dy);
  const rot = upright(Math.atan2(dy, dx));
  return {
    len: base + over,
    cx: (x1 + x2) / 2 - (over / 2) * (dx / base) + (thickness / 2) * Math.sin(rot),
    cy: (y1 + y2) / 2 - (over / 2) * (dy / base) - (thickness / 2) * Math.cos(rot),
    rot,
  };
}

const VER_SLAB = rakeZ(VER_BACK_Z, verandahY(VER_BACK_Z), VER_FRONT_Z, VER_EAVE_Y, VER_T, 0);
const BACK_RAKE = rakeZ(RIDGE_Z, RIDGE_Y, ROOF_BACK_Z, BACK_EAVE_Y, 0.014, 0.01);
const FRONT_RAKE = rakeZ(RIDGE_Z, RIDGE_Y, BODY_FRONT_Z, FRONT_EAVE_Y, 0.014, 0.01);
const BAY_RAKE = rakeX(0, BAY_RIDGE_Y, BAY_HALF_W, BAY_EAVE_Y, 0.014, 0.01);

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
    wall: flat('#faf9f7'),
    wallWarm: flat('#f4f2ed'),
    deck: flat('#e8e4db'),
    skirt: flat('#0a1628'),
    roof: flat('#0f2240'),
    roofLow: flat('#1a3a5c'),
    post: flat('#1a3a5c'),
    door: flat('#1e4d78'),
    gold: flat('#c9a24b'),
    goldLight: flat('#ddc078'),
    goldDeep: flat('#ab852f'),
    glass: flat('#cfe0ea'),
    leaf: flat('#5d7f58'),
    leafDark: flat('#3a4f38'),
  };
}

type Mats = ReturnType<typeof makeMaterials>;

/* ---------- parts ---------- */

// A window: a pale frame standing proud of the wall, glass set into it and one
// glazing bar across the middle
function Sash({ position, rotation, mats }: { position: Vec3; rotation?: Vec3; mats: Mats }) {
  return (
    <group position={position} rotation={rotation}>
      <Block size={[0.066, 0.1, 0.008]} position={[0, 0, 0]} material={mats.wallWarm} />
      <Block size={[0.052, 0.086, 0.005]} position={[0, 0, 0.0035]} material={mats.glass} />
      <Block size={[0.054, 0.005, 0.006]} position={[0, 0, 0.005]} material={mats.wall} />
    </group>
  );
}

// One half of the verandah: the skillion roof, its gold fascia and the posts
// under it. The two wings flank the entry bay.
function VerandahWing({ side, mats }: { side: 1 | -1; mats: Mats }) {
  return (
    <group>
      <Block
        size={[WING_W, VER_T, VER_SLAB.len]}
        position={[side * WING_CX, VER_SLAB.cy, VER_SLAB.cz]}
        rotation={[VER_SLAB.rot, 0, 0]}
        material={mats.roofLow}
      />
      <Block
        size={[WING_W, 0.014, 0.007]}
        position={[side * WING_CX, VER_EAVE_Y - 0.006, VER_FRONT_Z - 0.0035]}
        material={mats.gold}
      />
      {POST_XS.map((x) => (
        <Block
          key={x}
          size={[POST_SIZE, POST_TOP - DECK_TOP, POST_SIZE]}
          position={[side * x, (POST_TOP + DECK_TOP) / 2, POST_Z]}
          material={mats.post}
        />
      ))}
    </group>
  );
}

// The club crest in a gold surround on a recessed navy field, fixed to the
// entry gable. The crest is the one image texture in the scene, so it is left
// unlit and untone mapped and keeps its own colours.
function SignBoard({ mats, crest }: { mats: Mats; crest: THREE.Material }) {
  return (
    <group>
      <Block size={[FRAME_W, FRAME_H, 0.011]} position={[0, BANNER_Y, FRAME_Z]} material={mats.gold} />
      <Block size={[0.152, 0.144, 0.0085]} position={[0, BANNER_Y, BOARD_Z]} material={mats.roof} />
      <mesh geometry={UNIT_PLANE} material={crest} scale={[CREST_W, CREST_H, 1]} position={[0, BANNER_Y, CREST_Z]} />
    </group>
  );
}

// A free standing banner on two gold posts, carrying the club crest at a size
// that reads from across the course. Faces +Z like the rest of the front.
function EntranceBanner({ mats, crest }: { mats: Mats; crest: THREE.Material }) {
  const postTop = BANNER_MID_Y + BANNER_H / 2 + 0.03;
  return (
    <group>
      {[-1, 1].map((side) => (
        <group key={side}>
          <Block
            size={[0.018, postTop, 0.018]}
            position={[side * BANNER_POST_X, postTop / 2, BANNER_Z]}
            material={mats.gold}
          />
          <mesh
            geometry={UNIT_ICO}
            material={mats.goldDeep}
            scale={0.016}
            position={[side * BANNER_POST_X, postTop + 0.012, BANNER_Z]}
          />
        </group>
      ))}
      {/* navy field in a gold surround, with the crest sitting proud of it */}
      <Block
        size={[BANNER_W + 0.022, BANNER_H + 0.022, 0.012]}
        position={[0, BANNER_MID_Y, BANNER_Z]}
        material={mats.gold}
      />
      <Block
        size={[BANNER_W, BANNER_H, 0.009]}
        position={[0, BANNER_MID_Y, BANNER_Z + 0.004]}
        material={mats.roof}
      />
      <mesh
        geometry={UNIT_PLANE}
        material={crest}
        scale={[BANNER_CREST_W, BANNER_CREST_H, 1]}
        position={[0, BANNER_MID_Y, BANNER_Z + 0.0105]}
      />
    </group>
  );
}

// A planter of clipped shrubs on the verandah deck
function Planter({ side, mats }: { side: 1 | -1; mats: Mats }) {
  const x = side * 0.305;
  const z = 0.272;
  return (
    <group>
      <Block size={[0.05, 0.028, 0.05]} position={[x, DECK_TOP + 0.014, z]} material={mats.deck} />
      <Block size={[0.054, 0.007, 0.054]} position={[x, DECK_TOP + 0.0275, z]} material={mats.goldDeep} />
      <mesh
        geometry={UNIT_ICO}
        material={mats.leaf}
        scale={[0.026, 0.022, 0.026]}
        position={[x, DECK_TOP + 0.048, z]}
        rotation={[0, side * 0.6, 0]}
        castShadow
        receiveShadow
      />
      <mesh
        geometry={UNIT_ICO}
        material={mats.leafDark}
        scale={0.014}
        position={[x + side * 0.016, DECK_TOP + 0.04, z - 0.013]}
        rotation={[0, 1.1, 0]}
        castShadow
        receiveShadow
      />
    </group>
  );
}

// A short flagstaff standing on the entry ridge, flying a gold pennant
function FlagStaff({ mats }: { mats: Mats }) {
  const foot = BAY_RIDGE_Y - 0.008;
  const top = 0.39;
  return (
    <group position={[0, 0, 0.235]}>
      <Block size={[0.009, top - foot, 0.009]} position={[0, (top + foot) / 2, 0]} material={mats.goldDeep} />
      <Block size={[0.046, 0.019, 0.005]} position={[0.028, 0.372, 0]} material={mats.goldLight} />
      <Block size={[0.02, 0.01, 0.005]} position={[0.06, 0.372, 0]} material={mats.goldLight} />
      <mesh
        geometry={UNIT_ICO}
        material={mats.gold}
        scale={0.0055}
        position={[0, 0.3935, 0]}
        castShadow
        receiveShadow
      />
    </group>
  );
}

/* ---------- crest texture ---------- */

// Runs once when drei hands over the (cached) texture, before it uploads it.
function prepareCrest(texture: THREE.Texture) {
  if (texture.colorSpace === THREE.SRGBColorSpace && texture.anisotropy === 4) return;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
}

/* ---------- the clubhouse ---------- */

export default function Clubhouse() {
  // drei suspends until the crest is decoded. The whole scene already hangs
  // off one Suspense boundary in CourseMapViewer, so this only joins the queue
  // the base map textures are already in. The texture belongs to drei's loader
  // cache and must never be disposed here.
  const crestMap = useTexture('/images/SIGC-crest.webp', prepareCrest);

  const mats = useMemo(() => makeMaterials(), []);

  const crestMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: crestMap,
        transparent: true,
        toneMapped: false,
        side: THREE.FrontSide,
      }),
    [crestMap]
  );

  useEffect(
    () => () => {
      Object.values(mats).forEach((m) => m.dispose());
      crestMat.dispose();
    },
    [mats, crestMat]
  );

  return (
    <group>
      {/* deck, sunk below ground so no edge of it ever floats */}
      <Block
        size={[DECK_HALF_W * 2, DECK_TOP - DECK_BOTTOM, DECK_FRONT_Z - DECK_BACK_Z]}
        position={[0, (DECK_TOP + DECK_BOTTOM) / 2, (DECK_FRONT_Z + DECK_BACK_Z) / 2]}
        material={mats.deck}
      />
      {/* one step down in front of the entry */}
      <Block size={[0.22, 0.024, 0.045]} position={[0, 0, 0.352]} material={mats.deck} />

      {/* body: one block of weatherboard on a dark skirting */}
      <Block
        size={[BODY_HALF_W * 2, WALL_TOP - DECK_TOP, BODY_FRONT_Z - BODY_BACK_Z]}
        position={[0, (WALL_TOP + DECK_TOP) / 2, (BODY_FRONT_Z + BODY_BACK_Z) / 2]}
        material={mats.wall}
      />
      <Block
        size={[BODY_HALF_W * 2 + 0.008, SKIRT_TOP - DECK_TOP, BODY_FRONT_Z - BODY_BACK_Z + 0.008]}
        position={[0, (SKIRT_TOP + DECK_TOP) / 2, (BODY_FRONT_Z + BODY_BACK_Z) / 2]}
        material={mats.skirt}
      />

      {/* entry bay, buried a little into the body so no two faces sit flush */}
      <Block
        size={[BAY_HALF_W * 2, WALL_TOP - DECK_TOP, BAY_FRONT_Z - BAY_BACK_Z]}
        position={[0, (WALL_TOP + DECK_TOP) / 2, (BAY_FRONT_Z + BAY_BACK_Z) / 2]}
        material={mats.wallWarm}
      />
      <Block
        size={[BAY_HALF_W * 2 + 0.008, SKIRT_TOP - DECK_TOP, BAY_FRONT_Z - BAY_BACK_Z + 0.008]}
        position={[0, (SKIRT_TOP + DECK_TOP) / 2, (BAY_FRONT_Z + BAY_BACK_Z) / 2]}
        material={mats.skirt}
      />

      {/* gable infills: both ends of the main roof, and the bay's front */}
      {[1, -1].map((s) => (
        <mesh
          key={s}
          geometry={END_GABLE}
          material={mats.wallWarm}
          position={[s * (BODY_HALF_W - 0.01), WALL_TOP, RIDGE_Z]}
          rotation={[0, Math.PI / 2, 0]}
          castShadow
          receiveShadow
        />
      ))}
      <mesh
        geometry={BAY_GABLE}
        material={mats.wallWarm}
        position={[0, WALL_TOP, BAY_FRONT_Z - 0.01]}
        castShadow
        receiveShadow
      />

      {/* the one roof, and the bay's cross gable dying into its front slope */}
      <mesh
        geometry={MAIN_ROOF}
        material={mats.roof}
        position={[0, 0, RIDGE_Z]}
        rotation={[0, -Math.PI / 2, 0]}
        castShadow
        receiveShadow
      />
      <mesh
        geometry={BAY_ROOF}
        material={mats.roof}
        position={[0, 0, BAY_ROOF_MID_Z]}
        castShadow
        receiveShadow
      />

      {/* gold ridge cappings, bedded into the slabs so no gap can show */}
      <Block size={[ROOF_HALF_W * 2, 0.022, 0.03]} position={[0, RIDGE_Y - 0.004, RIDGE_Z]} material={mats.gold} />
      <Block
        size={[0.03, 0.022, BAY_ROOF_LEN]}
        position={[0, BAY_RIDGE_Y - 0.004, BAY_ROOF_MID_Z]}
        material={mats.gold}
      />

      {/* gold barge boards down both ends of the main roof, finials on top */}
      {[1, -1].map((s) => (
        <group key={s}>
          <Block
            size={[0.008, 0.014, BACK_RAKE.len]}
            position={[s * (ROOF_HALF_W - 0.004), BACK_RAKE.cy, BACK_RAKE.cz]}
            rotation={[BACK_RAKE.rot, 0, 0]}
            material={mats.gold}
          />
          <Block
            size={[0.008, 0.014, FRONT_RAKE.len]}
            position={[s * (ROOF_HALF_W - 0.004), FRONT_RAKE.cy, FRONT_RAKE.cz]}
            rotation={[FRONT_RAKE.rot, 0, 0]}
            material={mats.gold}
          />
          <mesh
            geometry={UNIT_ICO}
            material={mats.goldLight}
            scale={0.012}
            position={[s * (ROOF_HALF_W - 0.016), RIDGE_Y + 0.004, RIDGE_Z]}
            castShadow
            receiveShadow
          />
        </group>
      ))}

      {/* and down both rakes of the entry gable, which frames the sign */}
      {[1, -1].map((s) => (
        <Block
          key={s}
          size={[BAY_RAKE.len, 0.014, 0.008]}
          position={[s * BAY_RAKE.cx, BAY_RAKE.cy, BAY_ROOF_FRONT_Z - 0.004]}
          rotation={[0, 0, s * BAY_RAKE.rot]}
          material={mats.gold}
        />
      ))}

      {/* verandah, one wing each side of the entry */}
      <VerandahWing side={1} mats={mats} />
      <VerandahWing side={-1} mats={mats} />

      {/* doors under the sign, with a gold head over them */}
      {[1, -1].map((s) => (
        <Block key={s} size={[0.058, 0.078, 0.01]} position={[s * 0.03, 0.061, 0.323]} material={mats.door} />
      ))}
      <Block size={[0.136, 0.009, 0.013]} position={[0, 0.1045, 0.3235]} material={mats.gold} />

      <SignBoard mats={mats} crest={crestMat} />
      <EntranceBanner mats={mats} crest={crestMat} />

      {/* windows: three down each verandah wing, one to each end, two behind */}
      {WINDOW_XS.flatMap((x) =>
        [1, -1].map((s) => <Sash key={`${s}-${x}`} position={[s * x, 0.1, BODY_FRONT_Z + 0.004]} mats={mats} />)
      )}
      {[1, -1].map((s) => (
        <Sash
          key={s}
          position={[s * (BODY_HALF_W + 0.004), 0.108, -0.12]}
          rotation={[0, (s * Math.PI) / 2, 0]}
          mats={mats}
        />
      ))}
      {[1, -1].map((s) => (
        <Sash key={s} position={[s * 0.2, 0.108, BODY_BACK_Z - 0.004]} rotation={[0, Math.PI, 0]} mats={mats} />
      ))}

      {/* planters and the flagstaff */}
      <Planter side={1} mats={mats} />
      <Planter side={-1} mats={mats} />
      <FlagStaff mats={mats} />
    </group>
  );
}

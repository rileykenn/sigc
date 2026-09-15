'use client';

import { forwardRef, useEffect, useImperativeHandle, useMemo, useState, type ReactNode } from 'react';
import * as THREE from 'three';

// Low-poly two-seat golf cart in the same flat-shaded style as the kangaroos.
// It faces +Z (front bumper at +Z), is about 0.14 long, 0.08 wide and 0.09
// tall to the roof at scale 1, and the bottom of its wheels sits on y = 0.
// The golf bags on the rear rack poke a little above the roof, as they do.

export type GolfCartHandle = {
  // the four tyre meshes; spin them with rotation.x += distance / WHEEL_RADIUS
  wheels: THREE.Mesh[];
};

export type GolfCartProps = {
  // 0..3 picks the passengers' shirt, cap and skin colours
  variant?: number;
};

export const WHEEL_RADIUS = 0.014;
const WHEEL_WIDTH = 0.011;
const WHEEL_X = 0.033;
export const WHEEL_Z = 0.044;
const POST_HEIGHT = 0.045;

const CREAM = '#f3efe4';
const CREAM_SHADE = '#e6dfcd';
const NAVY = '#0f2240';
const NAVY_LIGHT = '#1b3560';
const GOLD = '#c9a24b';
const GOLD_DARK = '#a7843a';
const CHASSIS = '#3a3d44';

type Palette = {
  shirtA: string;
  capA: string;
  shirtB: string;
  capB: string;
  trousers: string;
};

const PALETTES: Palette[] = [
  { shirtA: '#d9534f', capA: '#f3efe4', shirtB: '#3b78b5', capB: '#0f2240', trousers: '#cbb98a' },
  { shirtA: '#f0c24f', capA: '#0f2240', shirtB: '#f3efe4', capB: '#c9a24b', trousers: '#2f3d57' },
  { shirtA: '#4c9a6a', capA: '#f3efe4', shirtB: '#e0824a', capB: '#3a3f4a', trousers: '#e6ddc4' },
  { shirtA: '#f3efe4', capA: '#d9534f', shirtB: '#7a5bb5', capB: '#f3efe4', trousers: '#7a8593' },
];

const SKINS = ['#e8b892', '#c98a5b', '#f1cfae', '#8d5a3b'];

function makeMaterial(color: string, extra?: THREE.MeshStandardMaterialParameters) {
  return new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 1, ...extra });
}

type Vec3 = [number, number, number];

function Part({
  geometry,
  material,
  position,
  rotation,
  children,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  position?: Vec3;
  rotation?: Vec3;
  children?: ReactNode;
}) {
  return (
    <mesh geometry={geometry} material={material} position={position} rotation={rotation} castShadow receiveShadow>
      {children}
    </mesh>
  );
}

const GolfCart = forwardRef<GolfCartHandle, GolfCartProps>(function GolfCart({ variant = 0 }, ref) {
  // a stable array the wheel ref callbacks fill in, so the handle never
  // changes identity and the animator can read it every frame
  const [wheels] = useState<THREE.Mesh[]>(() => []);
  useImperativeHandle(ref, () => ({ wheels }), [wheels]);

  const geo = useMemo(() => {
    const tyre = new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, WHEEL_WIDTH, 10);
    tyre.rotateZ(Math.PI / 2);
    const hub = new THREE.CylinderGeometry(0.0065, 0.0065, WHEEL_WIDTH + 0.003, 6);
    hub.rotateZ(Math.PI / 2);
    const axle = new THREE.CylinderGeometry(0.0018, 0.0018, 0.068, 5);
    axle.rotateZ(Math.PI / 2);
    return {
      tyre,
      hub,
      axle,
      chassis: new THREE.BoxGeometry(0.06, 0.006, 0.124),
      tub: new THREE.BoxGeometry(0.074, 0.018, 0.116),
      stripe: new THREE.BoxGeometry(0.002, 0.004, 0.1),
      hood: new THREE.BoxGeometry(0.07, 0.014, 0.036),
      hoodSlope: new THREE.BoxGeometry(0.058, 0.007, 0.03),
      bumper: new THREE.BoxGeometry(0.064, 0.008, 0.006),
      headlight: new THREE.BoxGeometry(0.009, 0.006, 0.003),
      dash: new THREE.BoxGeometry(0.066, 0.016, 0.011),
      bench: new THREE.BoxGeometry(0.062, 0.012, 0.03),
      seatBack: new THREE.BoxGeometry(0.062, 0.03, 0.008),
      deck: new THREE.BoxGeometry(0.074, 0.014, 0.03),
      roof: new THREE.BoxGeometry(0.088, 0.006, 0.124),
      roofTrim: new THREE.BoxGeometry(0.08, 0.003, 0.116),
      post: new THREE.CylinderGeometry(0.0022, 0.0022, POST_HEIGHT, 5),
      column: new THREE.CylinderGeometry(0.0018, 0.0018, 0.026, 5),
      wheelDisc: new THREE.CylinderGeometry(0.0085, 0.0085, 0.0022, 8),
      shelf: new THREE.BoxGeometry(0.066, 0.004, 0.014),
      rackBar: new THREE.BoxGeometry(0.066, 0.024, 0.003),
      rackRail: new THREE.BoxGeometry(0.07, 0.003, 0.004),
      bag: new THREE.CylinderGeometry(0.0085, 0.0075, 0.04, 7),
      bagRing: new THREE.CylinderGeometry(0.0092, 0.0092, 0.004, 7),
      shaft: new THREE.CylinderGeometry(0.0011, 0.0011, 0.016, 4),
      clubHead: new THREE.BoxGeometry(0.0045, 0.003, 0.006),
      torso: new THREE.BoxGeometry(0.018, 0.019, 0.013),
      thigh: new THREE.BoxGeometry(0.016, 0.007, 0.022),
      shin: new THREE.BoxGeometry(0.014, 0.014, 0.006),
      arm: new THREE.BoxGeometry(0.005, 0.005, 0.02),
      head: new THREE.IcosahedronGeometry(0.0062, 1),
      cap: new THREE.CylinderGeometry(0.0055, 0.0068, 0.0045, 7),
      brim: new THREE.BoxGeometry(0.011, 0.0015, 0.007),
    };
  }, []);

  useEffect(
    () => () => {
      Object.values(geo).forEach((g) => g.dispose());
    },
    [geo]
  );

  const mat = useMemo(() => {
    const v = ((Math.floor(variant) % PALETTES.length) + PALETTES.length) % PALETTES.length;
    const palette = PALETTES[v];
    return {
      cream: makeMaterial(CREAM),
      creamShade: makeMaterial(CREAM_SHADE),
      navy: makeMaterial(NAVY),
      navyLight: makeMaterial(NAVY_LIGHT),
      chassis: makeMaterial(CHASSIS),
      tyre: makeMaterial('#1d1f24'),
      hub: makeMaterial('#c9ccd2'),
      seat: makeMaterial('#2a2e36'),
      seatBack: makeMaterial('#353a46'),
      post: makeMaterial('#b9bec7'),
      headlight: makeMaterial('#fff1b8', { emissive: new THREE.Color('#ffd98a'), emissiveIntensity: 0.35 }),
      gold: makeMaterial(GOLD),
      goldDark: makeMaterial(GOLD_DARK),
      club: makeMaterial('#9ea4ad'),
      shirtA: makeMaterial(palette.shirtA),
      capA: makeMaterial(palette.capA),
      shirtB: makeMaterial(palette.shirtB),
      capB: makeMaterial(palette.capB),
      trousers: makeMaterial(palette.trousers),
      skinA: makeMaterial(SKINS[v]),
      skinB: makeMaterial(SKINS[(v + 2) % SKINS.length]),
    };
  }, [variant]);

  useEffect(
    () => () => {
      Object.values(mat).forEach((m) => m.dispose());
    },
    [mat]
  );

  const wheelPositions: Vec3[] = [
    [WHEEL_X, WHEEL_RADIUS, WHEEL_Z],
    [-WHEEL_X, WHEEL_RADIUS, WHEEL_Z],
    [WHEEL_X, WHEEL_RADIUS, -WHEEL_Z],
    [-WHEEL_X, WHEEL_RADIUS, -WHEEL_Z],
  ];

  // the driver sits on the +X side (the cart's left when facing +Z)
  const people: { x: number; driver: boolean; shirt: THREE.Material; cap: THREE.Material; skin: THREE.Material }[] = [
    { x: 0.017, driver: true, shirt: mat.shirtA, cap: mat.capA, skin: mat.skinA },
    { x: -0.017, driver: false, shirt: mat.shirtB, cap: mat.capB, skin: mat.skinB },
  ];

  return (
    <group>
      {/* running gear */}
      {wheelPositions.map((p, i) => (
        <mesh
          key={i}
          ref={(m) => {
            if (m) wheels[i] = m;
          }}
          geometry={geo.tyre}
          material={mat.tyre}
          position={p}
          castShadow
          receiveShadow
        >
          <Part geometry={geo.hub} material={mat.hub} />
        </mesh>
      ))}
      <Part geometry={geo.axle} material={mat.chassis} position={[0, WHEEL_RADIUS, WHEEL_Z]} />
      <Part geometry={geo.axle} material={mat.chassis} position={[0, WHEEL_RADIUS, -WHEEL_Z]} />
      <Part geometry={geo.chassis} material={mat.chassis} position={[0, 0.019, 0]} />

      {/* body */}
      <Part geometry={geo.tub} material={mat.cream} position={[0, 0.031, -0.002]} />
      <Part geometry={geo.stripe} material={mat.navy} position={[0.0375, 0.036, -0.004]} />
      <Part geometry={geo.stripe} material={mat.navy} position={[-0.0375, 0.036, -0.004]} />
      <Part geometry={geo.hood} material={mat.cream} position={[0, 0.047, 0.047]} />
      <Part geometry={geo.hoodSlope} material={mat.creamShade} position={[0, 0.0565, 0.05]} rotation={[0.28, 0, 0]} />
      <Part geometry={geo.bumper} material={mat.chassis} position={[0, 0.03, 0.067]} />
      <Part geometry={geo.bumper} material={mat.chassis} position={[0, 0.03, -0.065]} />
      <Part geometry={geo.headlight} material={mat.headlight} position={[0.024, 0.043, 0.0655]} />
      <Part geometry={geo.headlight} material={mat.headlight} position={[-0.024, 0.043, 0.0655]} />
      <Part geometry={geo.dash} material={mat.creamShade} position={[0, 0.052, 0.027]} />
      <Part geometry={geo.deck} material={mat.cream} position={[0, 0.047, -0.049]} />

      {/* seat */}
      <Part geometry={geo.bench} material={mat.seat} position={[0, 0.046, -0.012]} />
      <Part geometry={geo.seatBack} material={mat.seatBack} position={[0, 0.066, -0.03]} rotation={[-0.15, 0, 0]} />

      {/* steering */}
      <Part geometry={geo.column} material={mat.chassis} position={[0.017, 0.06, 0.02]} rotation={[-0.6, 0, 0]} />
      <Part geometry={geo.wheelDisc} material={mat.seat} position={[0.017, 0.0707, 0.0127]} rotation={[-0.6, 0, 0]} />

      {/* canopy */}
      <Part geometry={geo.post} material={mat.post} position={[0.036, 0.0625, 0.024]} />
      <Part geometry={geo.post} material={mat.post} position={[-0.036, 0.0625, 0.024]} />
      <Part geometry={geo.post} material={mat.post} position={[0.036, 0.0625, -0.056]} />
      <Part geometry={geo.post} material={mat.post} position={[-0.036, 0.0625, -0.056]} />
      <Part geometry={geo.roof} material={mat.navy} position={[0, 0.088, -0.006]} />
      <Part geometry={geo.roofTrim} material={mat.navyLight} position={[0, 0.0925, -0.006]} />

      {/* rear rack with two bags */}
      <Part geometry={geo.shelf} material={mat.chassis} position={[0, 0.056, -0.069]} />
      <Part geometry={geo.rackBar} material={mat.chassis} position={[0, 0.068, -0.0755]} />
      <Part geometry={geo.rackRail} material={mat.post} position={[0, 0.0805, -0.0755]} />
      {[
        { x: 0.017, bag: mat.gold, ring: mat.navy },
        { x: -0.017, bag: mat.navy, ring: mat.gold },
      ].map((b, i) => (
        <Part key={i} geometry={geo.bag} material={b.bag} position={[b.x, 0.076, -0.0685]} rotation={[-0.25, 0, 0]}>
          <Part geometry={geo.bagRing} material={b.ring} position={[0, 0.019, 0]} />
          <Part geometry={geo.shaft} material={mat.club} position={[0.003, 0.027, 0.002]} rotation={[0, 0, -0.12]} />
          <Part geometry={geo.shaft} material={mat.club} position={[-0.0025, 0.028, -0.002]} rotation={[0, 0, 0.1]} />
          <Part geometry={geo.clubHead} material={mat.chassis} position={[0.004, 0.036, 0.002]} rotation={[0, 0.5, 0]} />
          <Part geometry={geo.clubHead} material={mat.goldDark} position={[-0.0035, 0.037, -0.002]} rotation={[0, -0.4, 0]} />
        </Part>
      ))}

      {/* passengers */}
      {people.map((p) => (
        <group key={p.x} position={[p.x, 0, 0]}>
          <Part geometry={geo.thigh} material={mat.trousers} position={[0, 0.0555, -0.006]} />
          <Part geometry={geo.shin} material={mat.trousers} position={[0, 0.047, 0.007]} />
          <Part geometry={geo.torso} material={p.shirt} position={[0, 0.0615, -0.019]} />
          {p.driver ? (
            <>
              <Part geometry={geo.arm} material={p.shirt} position={[0.0115, 0.0665, -0.006]} rotation={[-0.35, 0, 0]} />
              <Part geometry={geo.arm} material={p.shirt} position={[-0.0115, 0.0665, -0.006]} rotation={[-0.35, 0, 0]} />
            </>
          ) : (
            <>
              <Part geometry={geo.arm} material={p.shirt} position={[0.0115, 0.063, -0.01]} rotation={[0.35, 0, 0]} />
              <Part geometry={geo.arm} material={p.shirt} position={[-0.0115, 0.063, -0.01]} rotation={[0.35, 0, 0]} />
            </>
          )}
          <Part geometry={geo.head} material={p.skin} position={[0, 0.077, -0.018]} />
          <Part geometry={geo.cap} material={p.cap} position={[0, 0.081, -0.018]} />
          <Part geometry={geo.brim} material={p.cap} position={[0, 0.0792, -0.0125]} />
        </group>
      ))}
    </group>
  );
});

export default GolfCart;

'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { MAP_WIDTH, MAP_HEIGHT } from '@/data/holeMarkers';

// Drifting low-poly clouds. Each cloud is a cluster of flattened icosahedra
// with a slightly blue-grey underside, and a soft shadow blob on the ground
// directly beneath it. Layout is seeded so every visit looks the same.

const CLOUD_SEED = 42;
// clouds wrap a little beyond the map so they never pop in over the course
const WRAP_X = MAP_WIDTH * 0.75 + 2;
const SHADOW_Y = 0.028;

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Puff = { dx: number; dy: number; dz: number; r: number; ry: number; lower: boolean };

type CloudSpec = {
  x: number;
  y: number;
  z: number;
  scale: number;
  speed: number;
  phase: number;
  puffs: Puff[];
};

function makeClouds(seedFn: () => number): CloudSpec[] {
  const count = 9 + Math.floor(seedFn() * 3);
  const clouds: CloudSpec[] = [];
  for (let i = 0; i < count; i++) {
    const puffCount = 5 + Math.floor(seedFn() * 4);
    const puffs: Puff[] = [];
    for (let p = 0; p < puffCount; p++) {
      if (p === 0) {
        // one big puff anchors the middle so the cluster reads as one cloud
        puffs.push({ dx: 0, dy: 0.06, dz: 0, r: 0.42 + seedFn() * 0.12, ry: seedFn() * Math.PI * 2, lower: false });
        continue;
      }
      const dx = (seedFn() - 0.5) * 2.2;
      const dz = (seedFn() - 0.5) * 1.0;
      // puffs shrink and sink toward the edges of the cluster
      const centre = 1 - Math.min(1, Math.abs(dx) / 1.1) * 0.45;
      const r = (0.24 + seedFn() * 0.26) * centre;
      const dy = seedFn() * 0.28 * centre - 0.04;
      puffs.push({ dx, dy, dz, r, ry: seedFn() * Math.PI * 2, lower: dy < 0.08 });
    }
    // Clouds sit high and stay off the middle of the course. The camera looks
    // down on the map from about 10 units up, so a cloud low over the fairways
    // reads as a white boulder parked on the grass and hides whatever is under
    // it. Pushed out past the course edge and lifted well clear, they frame
    // the bushland instead of blocking the holes.
    const angle = seedFn() * Math.PI * 2;
    const reach = 0.62 + seedFn() * 0.28;
    clouds.push({
      x: Math.cos(angle) * MAP_WIDTH * reach,
      z: Math.sin(angle) * MAP_HEIGHT * reach,
      y: 6.4 + seedFn() * 2.4,
      scale: 0.5 + seedFn() * 0.5,
      speed: 0.06 + seedFn() * 0.08,
      phase: seedFn() * Math.PI * 2,
      puffs,
    });
  }
  return clouds;
}

function makeShadowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.55, 'rgba(255,255,255,0.55)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

type CloudResources = {
  puffGeometry: THREE.BufferGeometry;
  topMaterial: THREE.Material;
  underMaterial: THREE.Material;
  shadowGeometry: THREE.BufferGeometry;
  shadowMaterial: THREE.Material;
  shadowTexture: THREE.CanvasTexture | null;
};

function useCloudResources(): CloudResources {
  const resources = useMemo<CloudResources>(() => {
    const shadowTexture = makeShadowTexture();
    return {
      puffGeometry: new THREE.IcosahedronGeometry(1, 1),
      topMaterial: new THREE.MeshStandardMaterial({
        color: '#ffffff',
        flatShading: true,
        roughness: 1,
        transparent: true,
        opacity: 0.94,
      }),
      underMaterial: new THREE.MeshStandardMaterial({
        color: '#dfe6ef',
        flatShading: true,
        roughness: 1,
        transparent: true,
        opacity: 0.94,
      }),
      shadowGeometry: new THREE.PlaneGeometry(2.6, 1.7),
      shadowMaterial: new THREE.MeshBasicMaterial({
        color: '#0a1628',
        map: shadowTexture,
        transparent: true,
        opacity: 0.08,
        depthWrite: false,
      }),
      shadowTexture,
    };
  }, []);

  useEffect(
    () => () => {
      resources.puffGeometry.dispose();
      resources.topMaterial.dispose();
      resources.underMaterial.dispose();
      resources.shadowGeometry.dispose();
      resources.shadowMaterial.dispose();
      resources.shadowTexture?.dispose();
    },
    [resources]
  );

  return resources;
}

function Cloud({ spec, frozen, resources }: { spec: CloudSpec; frozen: boolean; resources: CloudResources }) {
  const group = useRef<THREE.Group>(null);
  const shadow = useRef<THREE.Mesh>(null);
  const x = useRef(spec.x);

  useFrame(({ clock }, delta) => {
    if (frozen) return;
    const g = group.current;
    const s = shadow.current;
    if (!g || !s) return;
    x.current += spec.speed * delta;
    if (x.current > WRAP_X) x.current = -WRAP_X;
    g.position.x = x.current;
    g.position.y = spec.y + Math.sin(clock.getElapsedTime() * 0.25 + spec.phase) * 0.06;
    s.position.x = x.current;
  });

  return (
    <>
      <group ref={group} position={[spec.x, spec.y, spec.z]} scale={spec.scale}>
        {spec.puffs.map((p, i) => (
          // puffs do not cast real shadows: the soft blob below stands in
          <mesh
            key={i}
            geometry={resources.puffGeometry}
            material={p.lower ? resources.underMaterial : resources.topMaterial}
            position={[p.dx, p.dy, p.dz]}
            rotation={[0, p.ry, 0]}
            scale={[p.r, p.r * (p.lower ? 0.62 : 0.74), p.r]}
            castShadow={false}
            receiveShadow={false}
          />
        ))}
      </group>
      <mesh
        ref={shadow}
        geometry={resources.shadowGeometry}
        material={resources.shadowMaterial}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[spec.x, SHADOW_Y, spec.z]}
        scale={[spec.scale, spec.scale, 1]}
        renderOrder={1}
      />
    </>
  );
}

type CloudsProps = {
  frozen: boolean;
};

export default function Clouds({ frozen }: CloudsProps) {
  const clouds = useMemo(() => makeClouds(mulberry32(CLOUD_SEED)), []);
  const resources = useCloudResources();

  return (
    <group>
      {clouds.map((c, i) => (
        <Cloud key={i} spec={c} frozen={frozen} resources={resources} />
      ))}
    </group>
  );
}

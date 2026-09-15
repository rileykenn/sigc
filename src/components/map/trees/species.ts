import * as THREE from 'three';
import type { TreeSpecies } from '@/data/holeMarkers';

// Low-poly tree kit lifted out of the old environment/Forest.tsx ring so the
// scatter brush can plant the same models one at a time. Palettes, part
// layout and per-instance colour jitter are unchanged, only the placement
// moved: strokes now decide where a tree stands, not a noise field.

/* ---------- palettes ---------- */

const TRUNK_SHADES = ['#6b4a32', '#7a563b', '#5c3f2a', '#846046'];
const GUM_SHADES = ['#5f8f6a', '#6f9a72', '#7ea27a', '#557f5c'];
const BUSH_SHADES = ['#4a8a3d', '#549a44', '#5da84c', '#417a36'];
const CONIFER_SHADES = ['#2f5f2c', '#3a6d33', '#2b552a'];
const SHRUB_SHADES = ['#4c7d3a', '#5b8f43', '#6b9b4a', '#3f6e33', '#7fa251'];

/* ---------- parts ---------- */

export type PartKey =
  | 'gumTrunk'
  | 'gumBranch'
  | 'gumBlobA'
  | 'gumBlobB'
  | 'gumBlobC'
  | 'bushTrunk'
  | 'bushCanopy'
  | 'bushLump'
  | 'coniferTrunk'
  | 'coniferLower'
  | 'coniferUpper'
  | 'shrub';

export type GeometryKind = 'trunk' | 'blob' | 'cone';
export type MaterialKind = 'bark' | 'leaf';

export type PartDef = { key: PartKey; geometry: GeometryKind; material: MaterialKind; tinted: boolean };

// tinted parts follow the hue / saturation / lightness sliders, bark does not
export const PART_DEFS: PartDef[] = [
  { key: 'gumTrunk', geometry: 'trunk', material: 'bark', tinted: false },
  { key: 'gumBranch', geometry: 'trunk', material: 'bark', tinted: false },
  { key: 'gumBlobA', geometry: 'blob', material: 'leaf', tinted: true },
  { key: 'gumBlobB', geometry: 'blob', material: 'leaf', tinted: true },
  { key: 'gumBlobC', geometry: 'blob', material: 'leaf', tinted: true },
  { key: 'bushTrunk', geometry: 'trunk', material: 'bark', tinted: false },
  { key: 'bushCanopy', geometry: 'blob', material: 'leaf', tinted: true },
  { key: 'bushLump', geometry: 'blob', material: 'leaf', tinted: true },
  { key: 'coniferTrunk', geometry: 'trunk', material: 'bark', tinted: false },
  { key: 'coniferLower', geometry: 'cone', material: 'leaf', tinted: true },
  { key: 'coniferUpper', geometry: 'cone', material: 'leaf', tinted: true },
  { key: 'shrub', geometry: 'blob', material: 'leaf', tinted: true },
];

export type Bucket = { matrices: THREE.Matrix4[]; colors: THREE.Color[] };
export type Buckets = Record<PartKey, Bucket>;

export function createBuckets(): Buckets {
  const buckets = {} as Buckets;
  for (const def of PART_DEFS) buckets[def.key] = { matrices: [], colors: [] };
  return buckets;
}

/* ---------- shared geometry and materials ---------- */

export function makeTreeGeometries(): Record<GeometryKind, THREE.BufferGeometry> {
  const trunk = new THREE.CylinderGeometry(0.7, 1, 1, 6);
  trunk.translate(0, 0.5, 0);
  const cone = new THREE.ConeGeometry(1, 1, 6);
  cone.translate(0, 0.5, 0);
  const blob = new THREE.IcosahedronGeometry(1, 0);
  return { trunk, cone, blob };
}

export function makeTreeMaterials(): Record<MaterialKind, THREE.MeshStandardMaterial> {
  return {
    bark: new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1, metalness: 0 }),
    leaf: new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1, metalness: 0 }),
  };
}

/* ---------- per-species sizing ---------- */

// the world height a species is drawn at when a stroke's size is 1; the
// scatter layer multiplies these by the stroke size and its jitter
export const SPECIES_NATURAL_HEIGHT: Record<TreeSpecies, number> = {
  gum: 0.32,
  bush: 0.18,
  conifer: 0.27,
  shrub: 0.05,
};

// max tilt off vertical, in radians
export function speciesLean(species: TreeSpecies): number {
  if (species === 'gum') return 0.14;
  if (species === 'shrub') return 0;
  return 0.06;
}

// A shrub is one squashed blob: it sits 0.45 of its horizontal radius above
// the ground and reaches 0.7 of that radius up, so its visible height is
// 1.15 radii. Dividing by that keeps the finished height honest.
const SHRUB_HEIGHT_PER_RADIUS = 1.15;

/* ---------- one tree ---------- */

// scratch objects, reused across calls; addTree is synchronous and never runs
// inside useFrame, so a module-level pair is safe and allocation free
const scratchBase = new THREE.Object3D();
const scratchPart = new THREE.Object3D();

export type AddTreeOptions = {
  species: TreeSpecies;
  // world position of the trunk
  x: number;
  z: number;
  // ground height the tree stands on
  y: number;
  // finished world height of the tree
  height: number;
  // rotation around +Y, radians
  yaw: number;
  // tilt off vertical, radians
  lean: number;
  // deterministic source of the per-tree jitter
  rand: () => number;
};

export function addTree(buckets: Buckets, opts: AddTreeOptions): void {
  const { species, x, z, y, height, yaw, lean, rand } = opts;
  const base = scratchBase;
  const part = scratchPart;

  const pickColor = (palette: string[]) => {
    const c = new THREE.Color(palette[Math.floor(rand() * palette.length)]);
    // tiny per-instance lightness jitter so neighbours never match exactly
    c.offsetHSL(0, 0, (rand() - 0.5) * 0.06);
    return c;
  };

  // a part in unit-tree space: offset, rotation, scale, then composed with
  // the tree's own base matrix (position, lean, yaw, height)
  const push = (
    key: PartKey,
    palette: string[],
    ox: number,
    oy: number,
    oz: number,
    rx: number,
    ry: number,
    rz: number,
    sx: number,
    sy: number,
    sz: number
  ) => {
    part.position.set(ox, oy, oz);
    part.rotation.set(rx, ry, rz);
    part.scale.set(sx, sy, sz);
    part.updateMatrix();
    buckets[key].matrices.push(new THREE.Matrix4().multiplyMatrices(base.matrix, part.matrix));
    buckets[key].colors.push(pickColor(palette));
  };

  if (species === 'shrub') {
    const s = Math.max(0.001, height / SHRUB_HEIGHT_PER_RADIUS);
    base.position.set(x, y + s * 0.45, z);
    base.rotation.set(0, yaw, 0, 'YXZ');
    base.scale.set(s, s * 0.7, s);
    base.updateMatrix();
    buckets.shrub.matrices.push(base.matrix.clone());
    buckets.shrub.colors.push(pickColor(SHRUB_SHADES));
    return;
  }

  const width = height * (0.85 + rand() * 0.3);
  // lean is the tilt magnitude; the direction it falls in is random
  const tiltDir = rand() * Math.PI * 2;
  base.position.set(x, y - 0.01, z);
  base.rotation.set(Math.cos(tiltDir) * lean, yaw, Math.sin(tiltDir) * lean, 'YXZ');
  base.scale.set(width, height, width);
  base.updateMatrix();

  if (species === 'gum') {
    // tall thin trunk, a leaning branch, two or three loose blobs
    const branchYaw = rand() * Math.PI * 2;
    const bx = -Math.cos(branchYaw);
    const bz = Math.sin(branchYaw);
    push('gumTrunk', TRUNK_SHADES, 0, 0, 0, 0, yaw, 0, 0.035, 0.72, 0.035);
    push('gumBranch', TRUNK_SHADES, 0, 0.46, 0, 0, branchYaw, 0.55, 0.02, 0.3, 0.02);
    push('gumBlobA', GUM_SHADES, 0.03, 0.82, 0, 0, rand() * Math.PI, 0, 0.21, 0.17, 0.21);
    push('gumBlobB', GUM_SHADES, bx * 0.16, 0.7, bz * 0.16, 0, rand() * Math.PI, 0, 0.15, 0.13, 0.15);
    if (rand() < 0.6) {
      push('gumBlobC', GUM_SHADES, -bx * 0.13, 0.9, -bz * 0.13, 0, rand() * Math.PI, 0, 0.14, 0.12, 0.14);
    }
    return;
  }

  if (species === 'bush') {
    // short trunk under one big round canopy, sometimes with a side lump
    push('bushTrunk', TRUNK_SHADES, 0, 0, 0, 0, 0, 0, 0.05, 0.44, 0.05);
    push('bushCanopy', BUSH_SHADES, 0, 0.62, 0, 0, rand() * Math.PI, 0, 0.36, 0.33, 0.36);
    if (rand() < 0.45) {
      const lumpYaw = rand() * Math.PI * 2;
      push(
        'bushLump',
        BUSH_SHADES,
        Math.cos(lumpYaw) * 0.2,
        0.5,
        -Math.sin(lumpYaw) * 0.2,
        0,
        rand() * Math.PI,
        0,
        0.18,
        0.15,
        0.18
      );
    }
    return;
  }

  // stacked cones on a short trunk
  push('coniferTrunk', TRUNK_SHADES, 0, 0, 0, 0, 0, 0, 0.04, 0.34, 0.04);
  push('coniferLower', CONIFER_SHADES, 0, 0.2, 0, 0, rand() * Math.PI, 0, 0.3, 0.52, 0.3);
  push('coniferUpper', CONIFER_SHADES, 0, 0.48, 0, 0, rand() * Math.PI, 0, 0.21, 0.52, 0.21);
}

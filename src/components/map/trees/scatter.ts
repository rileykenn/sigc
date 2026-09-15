import { MAP_WIDTH, MAP_HEIGHT, type ScatterStroke, type TreeSpecies } from '@/data/holeMarkers';
import { addTree, createBuckets, speciesLean, SPECIES_NATURAL_HEIGHT, type Buckets } from './species';

// Deterministic placement for the scatter brush: the same strokes always
// produce the same forest, so the config file is the whole source of truth
// and nothing needs to be stored per tree.

/* ---------- tuning ---------- */

// spacing between samples along a stroke, as a fraction of the brush radius
const STEP_FRACTION = 0.35;
// a single dragged segment can never cost more than this many samples
const MAX_STEPS_PER_SEGMENT = 512;
// hard ceiling on the forest, whatever the strokes ask for
const MAX_INSTANCES = 20000;
// neighbour lookup grid, world units
const CELL = 0.5;
// two trees may stand this fraction of their summed radii apart, no closer
const MIN_GAP = 0.55;

// canopy radius as a fraction of the finished height, per species; used only
// for the overlap test, not for drawing
const SPECIES_RADIUS: Record<TreeSpecies, number> = {
  gum: 0.3,
  bush: 0.4,
  conifer: 0.3,
  shrub: 0.87,
};

/* ---------- deterministic noise ---------- */

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- placement ---------- */

export type ScatterInstance = {
  species: TreeSpecies;
  x: number;
  z: number;
  height: number;
  yaw: number;
  lean: number;
};

// Walks a stroke path in world space, calling `visit` at evenly spaced
// samples. `advance` is the distance the brush moved to reach that sample, 0
// for the first one, which stands for the disc the brush starts on.
function walkStroke(
  points: [number, number][],
  step: number,
  visit: (x: number, z: number, advance: number) => void
) {
  let px = (points[0][0] - 0.5) * MAP_WIDTH;
  let pz = (points[0][1] - 0.5) * MAP_HEIGHT;
  visit(px, pz, 0);
  for (let i = 1; i < points.length; i++) {
    const qx = (points[i][0] - 0.5) * MAP_WIDTH;
    const qz = (points[i][1] - 0.5) * MAP_HEIGHT;
    const dx = qx - px;
    const dz = qz - pz;
    const len = Math.hypot(dx, dz);
    if (len > 1e-6) {
      const steps = Math.min(MAX_STEPS_PER_SEGMENT, Math.max(1, Math.ceil(len / step)));
      const advance = len / steps;
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        visit(px + dx * t, pz + dz * t, advance);
      }
    }
    px = qx;
    pz = qz;
  }
}

export function buildScatterInstances(
  strokes: ScatterStroke[],
  groundHeight: (x: number, z: number) => number
): ScatterInstance[] {
  // Placement is purely 2D: the ground only decides how high a tree stands,
  // which instancesToBuckets sorts out. The sampler is taken here so callers
  // hand the same function to both halves of the pipeline, and checking it
  // fails fast instead of throwing deep inside the bucket pass.
  if (typeof groundHeight !== 'function') {
    throw new TypeError('buildScatterInstances needs a ground height sampler');
  }

  // slots are nulled out by erase strokes and swept up at the end
  const slots: (ScatterInstance | null)[] = [];
  const radii: number[] = [];
  const grid = new Map<string, number[]>();
  let live = 0;
  let maxRadius = 0;

  const key = (cx: number, cz: number) => `${cx},${cz}`;

  for (const stroke of strokes) {
    const points = stroke.points;
    if (!Array.isArray(points) || points.length === 0) continue;
    const radius = Math.max(0.01, stroke.radius);
    const step = Math.max(radius * STEP_FRACTION, 0.005);

    if (stroke.erase) {
      const span = Math.ceil(radius / CELL) + 1;
      const r2 = radius * radius;
      walkStroke(points, step, (x, z) => {
        const cx0 = Math.floor(x / CELL);
        const cz0 = Math.floor(z / CELL);
        for (let cx = cx0 - span; cx <= cx0 + span; cx++) {
          for (let cz = cz0 - span; cz <= cz0 + span; cz++) {
            const cell = grid.get(key(cx, cz));
            if (!cell) continue;
            for (const index of cell) {
              const inst = slots[index];
              if (!inst) continue;
              const dx = inst.x - x;
              const dz = inst.z - z;
              if (dx * dx + dz * dz <= r2) {
                slots[index] = null;
                live--;
              }
            }
          }
        }
      });
      continue;
    }

    const density = Math.max(0, stroke.density);
    if (density <= 0) continue;
    const species = stroke.species;
    const natural = SPECIES_NATURAL_HEIGHT[species] ?? 0.2;
    const sizeScale = Math.max(0.01, stroke.size);
    const jitter = Math.min(1, Math.max(0, stroke.sizeJitter));
    const leanMax = speciesLean(species);
    const rand = mulberry32(stroke.seed | 0);
    // candidates owed to the brush, carried between samples so low densities
    // still drop the odd tree
    let budget = 0;

    walkStroke(points, step, (x, z, advance) => {
      // the first sample covers the whole brush disc, later ones only the
      // strip of new ground the brush swept over
      budget += density * (advance === 0 ? Math.PI * radius * radius : 2 * radius * advance);
      while (budget >= 1) {
        budget -= 1;
        if (live >= MAX_INSTANCES) return;

        // uniform inside the disc: sqrt keeps points off the centre
        const angle = rand() * Math.PI * 2;
        const reach = radius * Math.sqrt(rand());
        const tx = x + Math.cos(angle) * reach;
        const tz = z + Math.sin(angle) * reach;
        const height = Math.max(0.005, natural * sizeScale * (1 + (rand() * 2 - 1) * jitter));
        const yaw = rand() * Math.PI * 2;
        const lean = rand() * leanMax;
        const radiusHere = height * SPECIES_RADIUS[species];

        // reject anything that would grow through a neighbour
        const span = Math.ceil((MIN_GAP * (radiusHere + maxRadius)) / CELL) + 1;
        const cx0 = Math.floor(tx / CELL);
        const cz0 = Math.floor(tz / CELL);
        let blocked = false;
        for (let cx = cx0 - span; cx <= cx0 + span && !blocked; cx++) {
          for (let cz = cz0 - span; cz <= cz0 + span && !blocked; cz++) {
            const cell = grid.get(key(cx, cz));
            if (!cell) continue;
            for (const index of cell) {
              const inst = slots[index];
              if (!inst) continue;
              const gap = MIN_GAP * (radiusHere + radii[index]);
              const dx = inst.x - tx;
              const dz = inst.z - tz;
              if (dx * dx + dz * dz < gap * gap) {
                blocked = true;
                break;
              }
            }
          }
        }
        if (blocked) continue;

        const index = slots.length;
        slots.push({ species, x: tx, z: tz, height, yaw, lean });
        radii.push(radiusHere);
        if (radiusHere > maxRadius) maxRadius = radiusHere;
        const cellKey = key(cx0, cz0);
        const cell = grid.get(cellKey);
        if (cell) cell.push(index);
        else grid.set(cellKey, [index]);
        live++;
      }
    });
  }

  const out: ScatterInstance[] = [];
  for (const inst of slots) if (inst) out.push(inst);
  return out;
}

export function instancesToBuckets(
  instances: ScatterInstance[],
  groundHeight: (x: number, z: number) => number
): Buckets {
  const buckets = createBuckets();
  for (let i = 0; i < instances.length; i++) {
    const inst = instances[i];
    // a per-instance stream keyed on the index, so the jitter of one tree
    // never depends on how many trees came before it
    const rand = mulberry32(Math.imul(i + 1, 0x9e3779b1));
    addTree(buckets, {
      species: inst.species,
      x: inst.x,
      z: inst.z,
      y: groundHeight(inst.x, inst.z),
      height: inst.height,
      yaw: inst.yaw,
      lean: inst.lean,
      rand,
    });
  }
  return buckets;
}

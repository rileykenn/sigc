import * as THREE from 'three';
import { MAP_WIDTH, MAP_HEIGHT, type PaintLayer, type PaintStroke } from '@/data/holeMarkers';

// Offscreen coverage rasteriser for the terrain paint layers. Two RGB canvases
// hold six coverage channels (one per paint layer); the ground shader samples
// them as textures and composites the painted surfaces over the illustration.
//
// Channel packing:
//   canvas A: R = water, G = green, B = fairway
//   canvas B: R = sand,  G = grass, B = bush
//
// Orientation: the ground is a PlaneGeometry rotated -90 degrees about X. Its
// vertex at (-MAP_WIDTH/2, +MAP_HEIGHT/2) carries uv (0, 1) and lands at world
// (-MAP_WIDTH/2, 0, -MAP_HEIGHT/2), which is where marker (u, v) = (0, 0), the
// top-left of the base map, is defined to sit. The base map is loaded by drei
// useTexture with flipY true, so its image top-left is at uv (0, 1) too. Canvas
// pixel (0, 0) is the top-left of these canvases and a CanvasTexture with flipY
// true also puts the canvas top-left at uv (0, 1). Sampling the base map and
// the mask textures with the same vUv therefore lines them up exactly, and a
// marker (u, v) maps to canvas pixel (u * width, v * height) with no flips.

export const LAYER_CHANNEL: Record<PaintLayer, { canvas: 'A' | 'B'; channel: 0 | 1 | 2 }> = {
  water: { canvas: 'A', channel: 0 },
  green: { canvas: 'A', channel: 1 },
  fairway: { canvas: 'A', channel: 2 },
  sand: { canvas: 'B', channel: 0 },
  grass: { canvas: 'B', channel: 1 },
  bush: { canvas: 'B', channel: 2 },
};

export const DEFAULT_RASTER_WIDTH = 1536;
export const DEFAULT_RASTER_HEIGHT = 864;

// Additive stamp centre colours: painting a channel adds coverage into just
// that channel ('lighter' composite), so the other two channels stay at zero.
const PAINT_CENTRE = ['rgb(255,0,0)', 'rgb(0,255,0)', 'rgb(0,0,255)'] as const;
// Erase stamp centre colours: multiplying by 0 in the target channel and 255
// in the other two clears just that channel ('multiply' composite).
const ERASE_CENTRE = ['rgb(0,255,255)', 'rgb(255,0,255)', 'rgb(255,255,0)'] as const;
const PAINT_EDGE = 'rgba(0,0,0,1)';
const ERASE_EDGE = 'rgb(255,255,255)';

const TAU = Math.PI * 2;

// Upper bound on dabs per stroke segment. The widest sensible segment is the
// map diagonal at the smallest brush, which is well under this.
const MAX_SEGMENT_STAMPS = 512;

type Surface = {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
};

function createSurface(width: number, height: number): Surface {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: false });
  if (!ctx) throw new Error('PaintRaster: 2d canvas context unavailable');
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);
  return { canvas, ctx };
}

function clearSurface(s: Surface) {
  s.ctx.globalCompositeOperation = 'source-over';
  s.ctx.fillStyle = '#000000';
  s.ctx.fillRect(0, 0, s.canvas.width, s.canvas.height);
}

function makeTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.flipY = true;
  tex.needsUpdate = true;
  return tex;
}

export class PaintRaster {
  readonly width: number;
  readonly height: number;

  // Surfaces are created lazily so constructing a raster during SSR (for
  // example in a useState initialiser) does not touch the DOM.
  private surfaceA: Surface | null = null;
  private surfaceB: Surface | null = null;
  private texA: THREE.CanvasTexture | null = null;
  private texB: THREE.CanvasTexture | null = null;
  private dirtyA = false;
  private dirtyB = false;

  constructor(width = DEFAULT_RASTER_WIDTH, height = DEFAULT_RASTER_HEIGHT) {
    this.width = Math.max(1, Math.floor(width));
    this.height = Math.max(1, Math.floor(height));
  }

  private surface(which: 'A' | 'B'): Surface {
    if (which === 'A') {
      if (!this.surfaceA) this.surfaceA = createSurface(this.width, this.height);
      return this.surfaceA;
    }
    if (!this.surfaceB) this.surfaceB = createSurface(this.width, this.height);
    return this.surfaceB;
  }

  get textureA(): THREE.CanvasTexture {
    if (!this.texA) this.texA = makeTexture(this.surface('A').canvas);
    return this.texA;
  }

  get textureB(): THREE.CanvasTexture {
    if (!this.texB) this.texB = makeTexture(this.surface('B').canvas);
    return this.texB;
  }

  get canvasA(): HTMLCanvasElement {
    return this.surface('A').canvas;
  }

  get canvasB(): HTMLCanvasElement {
    return this.surface('B').canvas;
  }

  // World radius to canvas pixels. Both canvases share the map aspect, so the
  // horizontal scale is the vertical scale too.
  radiusToPixels(radius: number): number {
    return Math.max(1, (radius / MAP_WIDTH) * this.width);
  }

  private stamp(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    rPx: number,
    hardness: number,
    channel: 0 | 1 | 2,
    erase: boolean
  ) {
    const inner = Math.min(1, Math.max(0, hardness)) * 0.95;
    const centre = erase ? ERASE_CENTRE[channel] : PAINT_CENTRE[channel];
    const edge = erase ? ERASE_EDGE : PAINT_EDGE;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rPx);
    g.addColorStop(0, centre);
    if (inner > 0) g.addColorStop(inner, centre);
    g.addColorStop(1, edge);
    ctx.globalCompositeOperation = erase ? 'multiply' : 'lighter';
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, rPx, 0, TAU);
    ctx.fill();
  }

  // Rasterise the stroke segments that start at fromPointIndex. Pass 0 for a
  // whole stroke; pass the previous last index while dragging to add just the
  // newest segment. The first point is stamped only when includeFirstPoint is
  // set, which defaults to true for a whole-stroke pass. The live brush stamps
  // that point itself on pointer down and passes false afterwards, so it is
  // never laid down twice; the composite operations are not idempotent, so a
  // doubled dab would make the head of every stroke darker on screen than it
  // comes back after an undo or a reload.
  stampStroke(stroke: PaintStroke, fromPointIndex = 0, includeFirstPoint = fromPointIndex === 0) {
    const pts = stroke.points;
    if (pts.length === 0) return;
    const { canvas, channel } = LAYER_CHANNEL[stroke.layer];
    const { ctx } = this.surface(canvas);
    const w = this.width;
    const h = this.height;
    const rPx = this.radiusToPixels(stroke.radius);
    const spacing = Math.max(1e-4, stroke.radius * 0.3);
    const erase = !!stroke.erase;

    const start = Math.max(0, fromPointIndex);
    if (includeFirstPoint) {
      this.stamp(ctx, pts[0][0] * w, pts[0][1] * h, rPx, stroke.hardness, channel, erase);
    }
    for (let i = start; i < pts.length - 1; i++) {
      const [u0, v0] = pts[i];
      const [u1, v1] = pts[i + 1];
      const len = Math.hypot((u1 - u0) * MAP_WIDTH, (v1 - v0) * MAP_HEIGHT);
      // Evenly spaced stamps no further apart than the spacing, ending exactly
      // on the segment's end point so every stroke point is covered once.
      // The count is capped: a pointer ray that grazes the horizon lands its
      // hit hundreds of units away, and an uncapped count would run tens of
      // thousands of gradient fills inside one pointermove and lock the tab.
      // Everything past the cap is off canvas anyway.
      const n = Math.min(MAX_SEGMENT_STAMPS, Math.max(1, Math.ceil(len / spacing)));
      for (let k = 1; k <= n; k++) {
        const t = k / n;
        const u = u0 + (u1 - u0) * t;
        const v = v0 + (v1 - v0) * t;
        this.stamp(ctx, u * w, v * h, rPx, stroke.hardness, channel, erase);
      }
    }
    if (canvas === 'A') this.dirtyA = true;
    else this.dirtyB = true;
  }

  // Clear both canvases and rasterise every stroke in order.
  replay(strokes: PaintStroke[]) {
    this.clear();
    for (const s of strokes) this.stampStroke(s, 0);
  }

  clear() {
    clearSurface(this.surface('A'));
    clearSurface(this.surface('B'));
    this.dirtyA = true;
    this.dirtyB = true;
  }

  // Upload dirty canvases to the GPU. Called once per frame by the scene; each
  // texture is flagged at most once per call regardless of how many stamps
  // landed since the last flush.
  flush() {
    if (this.dirtyA) {
      if (this.texA) this.texA.needsUpdate = true;
      this.dirtyA = false;
    }
    if (this.dirtyB) {
      if (this.texB) this.texB.needsUpdate = true;
      this.dirtyB = false;
    }
  }

  get isDirty(): boolean {
    return this.dirtyA || this.dirtyB;
  }

  // Releases the GPU copies of both masks. The canvases and the texture
  // objects themselves are kept: React StrictMode mounts, unmounts and
  // remounts every component once in development, so a dispose that threw the
  // surfaces away would leave the remounted scene painting into canvases
  // nothing samples any more, and every later stroke would vanish. Three
  // re-uploads a disposed texture the next time it is drawn, so keeping them
  // costs nothing and makes this safe to call more than once.
  dispose() {
    this.texA?.dispose();
    this.texB?.dispose();
    this.dirtyA = true;
    this.dirtyB = true;
  }
}

// Drop stroke points closer than radius * 0.25 world units to the last kept
// point so committed strokes stay compact in map-config.json. The first and
// last points are always kept.
export function decimateStroke(points: [number, number][], radius: number): [number, number][] {
  if (points.length <= 2) return points.map((p) => [p[0], p[1]] as [number, number]);
  const minDist = Math.max(0, radius * 0.25);
  const kept: [number, number][] = [[points[0][0], points[0][1]]];
  let last = points[0];
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    const d = Math.hypot((p[0] - last[0]) * MAP_WIDTH, (p[1] - last[1]) * MAP_HEIGHT);
    if (d < minDist) continue;
    kept.push([p[0], p[1]]);
    last = p;
  }
  const end = points[points.length - 1];
  kept.push([end[0], end[1]]);
  return kept;
}

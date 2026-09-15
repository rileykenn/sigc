import * as THREE from 'three';
import {
  markerToWorld,
  MAP_WIDTH,
  type HoleMarker,
  type PropKind,
  type PropPlacement,
} from '@/data/holeMarkers';
import { PROP_LABELS } from '../props/PropModel';
import type { ExportSettings } from '../ui/configTypes';

// Which placed models earn a name on the plate. Everything else is course
// furniture rather than a destination, and naming it crowded the plan, so the
// clubhouse is the only building called out alongside the holes and tees.
const LABELLED_PROP_KINDS = new Set<PropKind>(['clubhouse']);

// Off screen renderer for the flat, top down course plate.
//
// The plate is deliberately not a screenshot of the live view. It is drawn
// straight through gl.render, so the EffectComposer stack (depth of field,
// bloom, vignette, ambient occlusion) never touches it, through an
// orthographic camera looking vertically down, at whatever resolution the
// editor asks for rather than the size of the canvas.
//
// The labels are then painted over the pixels with the canvas 2D API. Drawing
// them here rather than in the 3D scene keeps the type crisp at any output
// size, lets the separation pass guarantee that nothing overlaps, and means
// the plate can be labelled without the screen version changing at all.

/* ---------- letterhead palette ---------- */

const NAVY = '#0f2240';
const GOLD = '#c9a24b';
const SAND = '#faf9f7';
const SHADOW = 'rgba(8, 16, 30, 0.45)';
const FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

/* ---------- geometry constants ---------- */

// The map art sits at y = 0.015. An orthographic camera looking straight down
// does not care about height, but anchoring the labels to the ground keeps the
// projection honest if the camera is ever tilted.
const GROUND_Y = 0.015;
const CAMERA_Y = 60;
const CAMERA_NEAR = 0.1;
const CAMERA_FAR = 200;
// Above this many pixels the multisampled colour buffer costs more memory than
// it is worth, so the plate falls back to a plain buffer.
const MSAA_PIXEL_BUDGET = 20_000_000;
const SEPARATION_PASSES = 60;
const TAU = Math.PI * 2;

/* ---------- public types ---------- */

export type PlateMeta = {
  // the real output size, after the clamp below
  width: number;
  height: number;
  // true when the requested size did not fit and was scaled down
  clamped: boolean;
  maxTextureSize: number;
};

// The rectangle of ground the plate captures, in world units: centre, size and
// the turn about the vertical axis. The framing overlay and the plate camera
// both measure the crop here, so what the user frames on screen and what comes
// out of the renderer can never drift apart.
export type Crop = {
  x: number;
  z: number;
  width: number;
  height: number;
  rotation: number;
};

export type RenderPlateOptions = {
  gl: THREE.WebGLRenderer;
  scene: THREE.Scene;
  settings: ExportSettings;
  markers: HoleMarker[];
  tees: HoleMarker[];
  props: PropPlacement[];
  // called with the real output size as soon as it is known, so the editor can
  // tell the user when the graphics card could not give them the size they
  // asked for
  onMeta?: (meta: PlateMeta) => void;
};

/* ---------- size and camera ---------- */

// A hand edited config can carry a missing or nonsense number through to here,
// and one NaN would put a NaN into the render target size or the camera.
function finite(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function safeAspect(aspect: number): number {
  return Number.isFinite(aspect) && aspect > 0.05 ? aspect : 16 / 9;
}

function clamp(value: number, low: number, high: number): number {
  if (low > high) return (low + high) / 2;
  return Math.min(high, Math.max(low, value));
}

export function cropRect(settings: ExportSettings): Crop {
  const [x, , z] = markerToWorld({
    u: finite(settings.centreU, 0.5),
    v: finite(settings.centreV, 0.5),
  });
  const width = Math.max(0.05, finite(settings.extent, MAP_WIDTH));
  return {
    x,
    z,
    width,
    height: width / safeAspect(settings.aspect),
    rotation: finite(settings.rotation, 0),
  };
}

// Works out the real output size: settings.pixels is the long edge, the aspect
// decides the other one, and both are clamped to what the graphics card can
// actually allocate. maxTextureSize is read from the renderer rather than
// assumed, because it ranges from 4096 on older mobile parts to 16384 and up.
export function plateSize(gl: THREE.WebGLRenderer, settings: ExportSettings): PlateMeta {
  const aspect = safeAspect(settings.aspect);
  const long = Math.max(64, Math.round(finite(settings.pixels, 4000)));
  let width = aspect >= 1 ? long : Math.round(long * aspect);
  let height = aspect >= 1 ? Math.round(long / aspect) : long;
  const maxTextureSize = gl.capabilities.maxTextureSize;
  const fit = Math.min(1, maxTextureSize / width, maxTextureSize / height);
  const clamped = fit < 1;
  if (clamped) {
    width = Math.max(1, Math.floor(width * fit));
    height = Math.max(1, Math.floor(height * fit));
  }
  return { width, height, clamped, maxTextureSize };
}

// The plate camera: straight down over the centre of the crop, with the crop
// exactly filling the frustum.
export function plateCamera(settings: ExportSettings): THREE.OrthographicCamera {
  const crop = cropRect(settings);
  const halfWidth = crop.width / 2;
  const halfHeight = crop.height / 2;
  const camera = new THREE.OrthographicCamera(
    -halfWidth,
    halfWidth,
    halfHeight,
    -halfHeight,
    CAMERA_NEAR,
    CAMERA_FAR
  );
  camera.position.set(crop.x, CAMERA_Y, crop.z);
  // Up is the negated (sin, cos) of the rotation. The sign matters: with the
  // plain (sin, cos) the plate comes out turned through half a circle, because
  // screen right would be -x and screen up +z, while the map art runs +x to
  // the right and +z down the page. Negating both lines the plate up with the
  // illustration at rotation 0, and the rotation still turns the plate about
  // the vertical axis from there.
  camera.up.set(-Math.sin(crop.rotation), 0, -Math.cos(crop.rotation));
  camera.lookAt(crop.x, 0, crop.z);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  return camera;
}

/* ---------- labels ---------- */

type PlateLabel = {
  text: string;
  // a hole number sits in a disc, everything else in a sharp cornered plate
  circle: boolean;
  fontPx: number;
  weight: number;
  // the exact point on the plate this label marks
  anchorX: number;
  anchorY: number;
  // where it would sit if nothing were in the way
  idealX: number;
  idealY: number;
  // where it ends up, after the separation pass
  x: number;
  y: number;
  w: number;
  h: number;
};

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function setFont(ctx: Ctx2D, weight: number, fontPx: number) {
  ctx.font = `${weight} ${fontPx}px ${FONT_STACK}`;
}

function buildLabels(
  ctx: Ctx2D,
  camera: THREE.OrthographicCamera,
  settings: ExportSettings,
  width: number,
  height: number,
  markers: HoleMarker[],
  tees: HoleMarker[],
  props: PropPlacement[],
  fontPx: number
): PlateLabel[] {
  const point = new THREE.Vector3();

  // Normalised map position to pixels in the finished plate, or null when the
  // point falls outside the crop and should not be labelled at all.
  const project = (u: number, v: number): [number, number] | null => {
    const [x, , z] = markerToWorld({ u, v });
    point.set(x, GROUND_Y, z).project(camera);
    const px = (point.x * 0.5 + 0.5) * width;
    const py = (1 - (point.y * 0.5 + 0.5)) * height;
    if (px < 0 || px > width || py < 0 || py > height) return null;
    return [px, py];
  };

  const labels: PlateLabel[] = [];

  const addPlate = (u: number, v: number, text: string, lift: number) => {
    const at = project(u, v);
    if (!at) return;
    setFont(ctx, 600, fontPx);
    const w = ctx.measureText(text).width + fontPx * 1.1;
    const h = fontPx * 1.76;
    const idealY = at[1] - (h / 2 + lift);
    labels.push({
      text,
      circle: false,
      fontPx,
      weight: 600,
      anchorX: at[0],
      anchorY: at[1],
      idealX: at[0],
      idealY,
      x: at[0],
      y: idealY,
      w,
      h,
    });
  };

  // Props first, then tees, then the greens: later entries are drawn last, so
  // the hole numbers stay on top of everything else.
  for (const prop of props) {
    if (!LABELLED_PROP_KINDS.has(prop.kind)) continue;
    // The models can be switched off for a cleaner plan, but the club itself
    // is named either way: the user asked for the clubhouse to be labelled.
    if (!settings.showProps && prop.kind !== 'clubhouse') continue;
    addPlate(prop.u, prop.v, PROP_LABELS[prop.kind], fontPx * 0.8);
  }

  for (const tee of tees) {
    addPlate(tee.u, tee.v, `Tee ${tee.hole}`, fontPx * 0.6);
  }

  const greenFont = fontPx * 1.1;
  for (const marker of markers) {
    const at = project(marker.u, marker.v);
    if (!at) continue;
    const text = String(marker.hole);
    setFont(ctx, 700, greenFont);
    const diameter = Math.max(greenFont * 1.9, ctx.measureText(text).width + greenFont * 0.84);
    labels.push({
      text,
      circle: true,
      fontPx: greenFont,
      weight: 700,
      anchorX: at[0],
      anchorY: at[1],
      // the disc marks the green itself, so it wants to sit right on it
      idealX: at[0],
      idealY: at[1],
      x: at[0],
      y: at[1],
      w: diameter,
      h: diameter,
    });
  }

  return labels;
}

// Pushes overlapping labels apart until they all stand clear of one another.
// This is what makes the plate readable: nine greens, nine tees and the props
// are often within a few pixels of each other on a wide crop, and a plate with
// stacked labels is no use to anybody. Each pass separates every overlapping
// pair along the line between their centres, then pulls everything back toward
// the thing it names and inside the picture, so the result converges instead of
// drifting away. No randomness, so the same crop always gives the same plate.
function separateLabels(labels: PlateLabel[], width: number, height: number, fontPx: number) {
  const gap = fontPx * 0.3;
  const margin = fontPx * 0.25;
  const maxDrift = fontPx * 7;

  for (let pass = 0; pass < SEPARATION_PASSES; pass++) {
    let moved = false;

    for (let i = 0; i < labels.length; i++) {
      for (let j = i + 1; j < labels.length; j++) {
        const a = labels[i];
        const b = labels[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const overlapX = (a.w + b.w) / 2 + gap - Math.abs(dx);
        const overlapY = (a.h + b.h) / 2 + gap - Math.abs(dy);
        if (overlapX <= 0 || overlapY <= 0) continue;

        let nx = dx;
        let ny = dy;
        let length = Math.hypot(nx, ny);
        if (length < 1e-3) {
          // sitting exactly on top of one another: part them along a fixed
          // axis so the plate stays reproducible
          nx = 0;
          ny = 1;
          length = 1;
        }
        nx /= length;
        ny /= length;
        const push = Math.min(overlapX, overlapY) * 0.5;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        moved = true;
      }
    }

    for (const label of labels) {
      const dx = label.x - label.idealX;
      const dy = label.y - label.idealY;
      const drift = Math.hypot(dx, dy);
      if (drift > maxDrift) {
        label.x = label.idealX + (dx / drift) * maxDrift;
        label.y = label.idealY + (dy / drift) * maxDrift;
      }
      label.x = clamp(label.x, label.w / 2 + margin, width - label.w / 2 - margin);
      label.y = clamp(label.y, label.h / 2 + margin, height - label.h / 2 - margin);
    }

    if (!moved) break;
  }
}

// Where the line from the label's centre out to its anchor leaves the label.
function exitPoint(label: PlateLabel, dx: number, dy: number, distance: number): [number, number] {
  if (label.circle) {
    const t = Math.min(1, label.w / 2 / distance);
    return [label.x + dx * t, label.y + dy * t];
  }
  const tx = Math.abs(dx) > 1e-4 ? label.w / 2 / Math.abs(dx) : Number.POSITIVE_INFINITY;
  const ty = Math.abs(dy) > 1e-4 ? label.h / 2 / Math.abs(dy) : Number.POSITIVE_INFINITY;
  const t = Math.min(1, tx, ty);
  return [label.x + dx * t, label.y + dy * t];
}

function drawLabels(ctx: Ctx2D, labels: PlateLabel[], fontPx: number) {
  const border = Math.max(2, Math.round(fontPx * 0.07));
  const leaderWidth = Math.max(1.5, fontPx * 0.06);
  const dotRadius = fontPx * 0.13;

  // Leaders first, so every line tucks under the plate it belongs to.
  ctx.lineCap = 'round';
  ctx.lineJoin = 'miter';
  for (const label of labels) {
    const dx = label.anchorX - label.x;
    const dy = label.anchorY - label.y;
    const distance = Math.hypot(dx, dy);
    if (distance < 1) continue;
    const [sx, sy] = exitPoint(label, dx, dy, distance);
    // a disc still sitting on its green needs no leader
    if (Math.hypot(label.anchorX - sx, label.anchorY - sy) < fontPx * 0.12) continue;

    ctx.strokeStyle = GOLD;
    ctx.lineWidth = leaderWidth;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(label.anchorX, label.anchorY);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(label.anchorX, label.anchorY, dotRadius, 0, TAU);
    ctx.fillStyle = GOLD;
    ctx.fill();
    ctx.lineWidth = Math.max(1, fontPx * 0.035);
    ctx.strokeStyle = NAVY;
    ctx.stroke();
  }

  for (const label of labels) {
    const left = label.x - label.w / 2;
    const top = label.y - label.h / 2;

    // the drop shadow lifts the label off the illustration
    ctx.shadowColor = SHADOW;
    ctx.shadowBlur = fontPx * 0.45;
    ctx.shadowOffsetY = fontPx * 0.12;
    ctx.fillStyle = NAVY;
    if (label.circle) {
      ctx.beginPath();
      ctx.arc(label.x, label.y, label.w / 2, 0, TAU);
      ctx.fill();
    } else {
      ctx.fillRect(left, top, label.w, label.h);
    }

    // the edge and the text are drawn clean, not smeared by the shadow
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = border;
    if (label.circle) {
      ctx.beginPath();
      ctx.arc(label.x, label.y, label.w / 2 - border / 2, 0, TAU);
      ctx.stroke();
    } else {
      ctx.strokeRect(left + border / 2, top + border / 2, label.w - border, label.h - border);
    }

    setFont(ctx, label.weight, label.fontPx);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = SAND;
    ctx.fillText(label.text, label.x, label.y + label.fontPx * 0.03);
  }
}

/* ---------- canvas plumbing ---------- */

function createPlateCanvas(
  width: number,
  height: number
): { canvas: OffscreenCanvas | HTMLCanvasElement; ctx: Ctx2D } {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (ctx) return { canvas, ctx };
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not open a 2D canvas for the course plate.');
  return { canvas, ctx };
}

// WebGL hands back the bottom row first, so the rows are reversed on the way
// into the image.
function flipRows(pixels: Uint8Array, width: number, height: number): ImageData {
  const rowBytes = width * 4;
  const flipped = new Uint8ClampedArray(rowBytes * height);
  for (let y = 0; y < height; y++) {
    const from = (height - 1 - y) * rowBytes;
    flipped.set(pixels.subarray(from, from + rowBytes), y * rowBytes);
  }
  return new ImageData(flipped, width, height);
}

async function toPng(canvas: OffscreenCanvas | HTMLCanvasElement): Promise<Blob> {
  if ('convertToBlob' in canvas) return canvas.convertToBlob({ type: 'image/png' });
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not encode the course plate.'))),
      'image/png'
    );
  });
}

/* ---------- the render itself ---------- */

export async function renderPlate(opts: RenderPlateOptions): Promise<Blob> {
  const { gl, scene, settings, markers, tees, props } = opts;

  const meta = plateSize(gl, settings);
  opts.onMeta?.(meta);
  const { width, height } = meta;

  const camera = plateCamera(settings);

  // An 8 bit target tagged as sRGB is allocated as SRGB8_ALPHA8, so the card
  // encodes the linear render into sRGB on write, at full precision and before
  // the values are quantised. Doing the same conversion afterwards in
  // JavaScript would band badly in the shadows.
  const samples =
    width * height <= MSAA_PIXEL_BUDGET ? Math.min(4, gl.capabilities.maxSamples) : 0;
  const target = new THREE.WebGLRenderTarget(width, height, {
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    colorSpace: THREE.SRGBColorSpace,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: false,
    depthBuffer: true,
    stencilBuffer: false,
    samples,
  });

  const previousTarget = gl.getRenderTarget();
  const previousAutoClear = gl.autoClear;
  const previousClearAlpha = gl.getClearAlpha();
  const previousFog = scene.fog;

  let restored = false;
  const restore = () => {
    if (restored) return;
    restored = true;
    gl.setRenderTarget(previousTarget);
    gl.autoClear = previousAutoClear;
    gl.setClearAlpha(previousClearAlpha);
    scene.fog = previousFog;
  };

  const pixels = new Uint8Array(width * height * 4);

  try {
    // The scene fog is linear and closes in well within the 60 units the plate
    // camera sits at, so from straight overhead it would bury the whole course
    // in sky colour. It comes off for this one render and goes straight back.
    scene.fog = null;
    // the EffectComposer leaves autoClear off between its own passes
    gl.autoClear = true;
    gl.setClearAlpha(1);
    gl.setRenderTarget(target);
    gl.render(scene, camera);
    // hand the live view its renderer back before the read, which may take a
    // frame or two to come home
    restore();

    try {
      await gl.readRenderTargetPixelsAsync(target, 0, 0, width, height, pixels);
    } catch {
      // older drivers reject the asynchronous path; the blocking read always
      // works, it just stalls the pipeline
      gl.readRenderTargetPixels(target, 0, 0, width, height, pixels);
    }
  } finally {
    restore();
    target.dispose();
  }

  const { canvas, ctx } = createPlateCanvas(width, height);
  ctx.putImageData(flipRows(pixels, width, height), 0, 0);

  const fontPx = Math.max(10, Math.round(finite(settings.labelScale, 0.022) * height));
  const labels = buildLabels(ctx, camera, settings, width, height, markers, tees, props, fontPx);
  separateLabels(labels, width, height, fontPx);
  drawLabels(ctx, labels, fontPx);

  return toPng(canvas);
}

/* ---------- saving ---------- */

export function downloadPlate(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Revoking in the same tick cancels the download in some browsers, so the
  // URL is released once the save is safely under way.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

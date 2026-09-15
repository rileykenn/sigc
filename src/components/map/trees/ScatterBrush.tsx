'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { MAP_WIDTH, MAP_HEIGHT, worldToMarker, type ScatterStroke, type TreeSpecies } from '@/data/holeMarkers';
import { decimateStroke } from '../paint/PaintRaster';
import { SPECIES_NATURAL_HEIGHT } from './species';

// Scatter brush for the config editor: painting plants tree and bush models
// instead of terrain colour. Pointer input comes straight from the canvas
// element (not R3F mesh events, which fight the Html overlays), the ray is
// intersected with the ground plane, and while the pointer is down a cheap
// instanced preview shows roughly where models would land. Committed strokes
// go back to the page controller through onStrokeCommit, which owns the seed.

const SPECIES_COLOURS: Record<TreeSpecies, string> = {
  gum: '#6f9a72',
  bush: '#549a44',
  conifer: '#3a6d33',
  shrub: '#5b8f43',
};
const ERASE_COLOUR = '#c0392b';
// How far past the map edge the brush still accepts a ground hit. The
// surrounding illustration is drawn at 1.5x the map, so a little overshoot is
// legitimate; anything beyond this is a near-horizon ray, not an intent.
const MAX_REACH_X = MAP_WIDTH * 0.9;
const MAX_REACH_Z = MAP_HEIGHT * 0.9;
const CURSOR_Y = 0.03;
// the ground surface, so preview markers stand on the map rather than float
const GROUND_Y = 0.015;
// Hard ceiling on preview markers. The preview is a feel for density, not a
// rehearsal of the whole stroke, and the instanced mesh is sized once.
const MAX_PREVIEW = 400;

type ScatterBrushProps = {
  active: boolean;
  species: TreeSpecies;
  radius: number;
  density: number;
  size: number;
  sizeJitter: number;
  erase: boolean;
  controlsRef: React.RefObject<{ enabled: boolean } | null>;
  onStrokeCommit: (stroke: Omit<ScatterStroke, 'seed'>) => void;
};

type Latest = Pick<
  ScatterBrushProps,
  'species' | 'radius' | 'density' | 'size' | 'sizeJitter' | 'erase' | 'controlsRef' | 'onStrokeCommit'
>;

type PendingStroke = Omit<ScatterStroke, 'seed'>;

type Hover = { x: number; z: number; valid: boolean; shift: boolean };

// lastX / lastZ are the world position of the last appended point, kept so the
// preview can tell which part of the new disc the brush has not covered yet.
type LiveStroke = { stroke: PendingStroke; pointerId: number; lastX: number; lastZ: number };

type PreviewMarker = { x: number; z: number; scale: number; rot: number };

// Small deterministic generator so a preview stays put for the length of a
// stroke instead of reshuffling whenever it is rebuilt.
function makeRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export default function ScatterBrush({
  active,
  species,
  radius,
  density,
  size,
  sizeJitter,
  erase,
  controlsRef,
  onStrokeCommit,
}: ScatterBrushProps) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);

  const cursor = useRef<THREE.Group>(null);
  const ringMat = useRef<THREE.MeshBasicMaterial>(null);
  const fillMat = useRef<THREE.MeshBasicMaterial>(null);
  const sizeRingMat = useRef<THREE.MeshBasicMaterial>(null);
  const appliedColour = useRef<string>('');

  // Latest props for the DOM handlers, synced after every render so the
  // listeners never need re-binding when a slider moves.
  const latest = useRef<Latest>({ species, radius, density, size, sizeJitter, erase, controlsRef, onStrokeCommit });
  useEffect(() => {
    latest.current = { species, radius, density, size, sizeJitter, erase, controlsRef, onStrokeCommit };
  }, [species, radius, density, size, sizeJitter, erase, controlsRef, onStrokeCommit]);

  const hover = useRef<Hover>({ x: 0, z: 0, valid: false, shift: false });
  const live = useRef<LiveStroke | null>(null);

  const preview = useRef<THREE.InstancedMesh>(null);
  const markers = useRef<PreviewMarker[]>([]);
  // set whenever the stroke gains a point, so the instance matrices are
  // rewritten on the next frame and never on a frame that changed nothing
  const previewDirty = useRef(true);
  const random = useRef<() => number>(makeRandom(1));

  // Scratch objects for ray casting, allocated once.
  const tools = useMemo(
    () => ({
      raycaster: new THREE.Raycaster(),
      plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),
      ndc: new THREE.Vector2(),
      hit: new THREE.Vector3(),
    }),
    []
  );

  // Preview geometry, material and the matrix helper, built once and disposed
  // on unmount. A slim six-sided cone standing on the ground reads as a tree
  // at the planted size and is cheap enough to draw 400 of.
  const kit = useMemo(() => {
    const geometry = new THREE.ConeGeometry(0.3, 1, 6);
    geometry.translate(0, 0.5, 0);
    const material = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });
    return { geometry, material, dummy: new THREE.Object3D() };
  }, []);

  // args sizes the instance buffer to MAX_PREVIEW, so the count starts at zero
  // and nothing is drawn until a stroke fills it
  useEffect(() => {
    const mesh = preview.current;
    if (mesh) mesh.count = 0;
  }, []);

  // Safe under StrictMode's mount / unmount / remount: three re-uploads a
  // disposed geometry or material the next time it is drawn.
  useEffect(
    () => () => {
      kit.geometry.dispose();
      kit.material.dispose();
    },
    [kit]
  );

  useEffect(() => {
    if (!active) return;
    const el = gl.domElement;
    const hoverState = hover.current;
    const markerState = markers.current;
    const previousCursor = el.style.getPropertyValue('cursor');
    el.style.setProperty('cursor', 'crosshair');

    // Pointer event to a ground hit in tools.hit; false when the ray misses
    // the ground plane (looking above the horizon).
    const project = (e: PointerEvent): boolean => {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return false;
      tools.ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      tools.raycaster.setFromCamera(tools.ndc, camera);
      if (tools.raycaster.ray.intersectPlane(tools.plane, tools.hit) === null) return false;
      // A ray that grazes the horizon still meets the ground plane, just
      // hundreds of units out past the map. Treat anything that far away as a
      // miss: it is nowhere near the course, and letting it through would drag
      // a stroke segment across an enormous distance.
      return Math.abs(tools.hit.x) <= MAX_REACH_X && Math.abs(tools.hit.z) <= MAX_REACH_Z;
    };

    const setControls = (enabled: boolean) => {
      const c = latest.current.controlsRef.current;
      if (c) c.enabled = enabled;
    };

    // Scatters preview markers through the disc the brush has just reached,
    // using the settings frozen into the stroke at pointer down.
    const addMarkers = (s: PendingStroke, x: number, z: number, prevX: number, prevZ: number, hasPrev: boolean) => {
      previewDirty.current = true;
      // an erase stroke plants nothing, so there is nothing to preview
      if (s.erase) return;
      const rand = random.current;
      const r = s.radius;
      const natural = SPECIES_NATURAL_HEIGHT[s.species];
      const candidates = Math.min(MAX_PREVIEW, Math.max(1, Math.round(s.density * Math.PI * r * r)));
      for (let i = 0; i < candidates; i++) {
        const angle = rand() * Math.PI * 2;
        // sqrt keeps the samples even across the disc instead of crowding the
        // centre
        const dist = Math.sqrt(rand()) * r;
        const mx = x + Math.cos(angle) * dist;
        const mz = z + Math.sin(angle) * dist;
        // Samples inside the previous disc are ground the brush already
        // covered, so dropping them keeps a slow drag at the same density as
        // a quick one.
        if (hasPrev && Math.hypot(mx - prevX, mz - prevZ) < r) continue;
        const jitter = 1 + (rand() * 2 - 1) * s.sizeJitter;
        markers.current.push({
          x: mx,
          z: mz,
          scale: Math.max(0.02, natural * s.size * jitter),
          rot: rand() * Math.PI * 2,
        });
      }
      // A long stroke keeps the most recent markers only, so the preview
      // trails the brush rather than stopping dead once the buffer is full.
      const overflow = markers.current.length - MAX_PREVIEW;
      if (overflow > 0) markers.current.splice(0, overflow);
    };

    const clearPreview = () => {
      markers.current.length = 0;
      previewDirty.current = true;
    };

    const finish = () => {
      const current = live.current;
      if (!current) return;
      live.current = null;
      try {
        if (el.hasPointerCapture(current.pointerId)) el.releasePointerCapture(current.pointerId);
      } catch {
        // capture may already be gone (pointercancel); nothing to release
      }
      setControls(true);
      clearPreview();
      const s = current.stroke;
      latest.current.onStrokeCommit({
        species: s.species,
        erase: s.erase,
        radius: s.radius,
        density: s.density,
        size: s.size,
        sizeJitter: s.sizeJitter,
        points: decimateStroke(s.points, s.radius),
      });
    };

    const onPointerDown = (e: PointerEvent) => {
      // Only the primary button plants; right-drag keeps rotating the camera.
      if (e.button !== 0 || live.current) return;
      if (!project(e)) return;
      const p = latest.current;
      setControls(false);
      e.preventDefault();
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // capture is a convenience; planting still works without it
      }
      const { u, v } = worldToMarker(tools.hit.x, tools.hit.z);
      const stroke: PendingStroke = {
        species: p.species,
        erase: p.erase || e.shiftKey,
        radius: p.radius,
        density: p.density,
        size: p.size,
        sizeJitter: p.sizeJitter,
        points: [[u, v]],
      };
      live.current = { stroke, pointerId: e.pointerId, lastX: tools.hit.x, lastZ: tools.hit.z };
      hover.current.x = tools.hit.x;
      hover.current.z = tools.hit.z;
      hover.current.valid = true;
      hover.current.shift = e.shiftKey;
      markers.current.length = 0;
      random.current = makeRandom(((Math.random() * 0xffffffff) >>> 0) || 1);
      kit.material.color.set(stroke.erase ? ERASE_COLOUR : SPECIES_COLOURS[stroke.species]);
      addMarkers(stroke, tools.hit.x, tools.hit.z, 0, 0, false);
    };

    const onPointerMove = (e: PointerEvent) => {
      const current = live.current;
      if (current && e.pointerId !== current.pointerId) return;
      hover.current.shift = e.shiftKey;
      const ok = project(e);
      hover.current.valid = ok;
      if (!ok) return;
      hover.current.x = tools.hit.x;
      hover.current.z = tools.hit.z;
      if (!current) return;
      const s = current.stroke;
      const { u, v } = worldToMarker(tools.hit.x, tools.hit.z);
      const last = s.points[s.points.length - 1];
      const d = Math.hypot((u - last[0]) * MAP_WIDTH, (v - last[1]) * MAP_HEIGHT);
      // Coarser than the terrain brush: each point plants a whole disc of
      // models, so packing points together only piles models up.
      if (d < s.radius * 0.3) return;
      s.points.push([u, v]);
      addMarkers(s, tools.hit.x, tools.hit.z, current.lastX, current.lastZ, true);
      current.lastX = tools.hit.x;
      current.lastZ = tools.hit.z;
    };

    const onPointerUp = (e: PointerEvent) => {
      const current = live.current;
      if (!current || e.pointerId !== current.pointerId) return;
      // Refresh the hover position so the cursor rests where the stroke ended.
      if (project(e)) {
        hover.current.x = tools.hit.x;
        hover.current.z = tools.hit.z;
        hover.current.valid = true;
      }
      finish();
    };

    const onPointerCancel = (e: PointerEvent) => {
      const current = live.current;
      if (!current || e.pointerId !== current.pointerId) return;
      finish();
    };

    const onPointerLeave = () => {
      if (!live.current) hover.current.valid = false;
    };

    const onKey = (e: KeyboardEvent) => {
      hover.current.shift = e.shiftKey;
    };

    // Capture phase so the controls are disabled before their own pointerdown
    // handler on the same element runs, which stops a pan from starting.
    el.addEventListener('pointerdown', onPointerDown, { capture: true });
    el.addEventListener('pointermove', onPointerMove);
    el.addEventListener('pointerup', onPointerUp);
    el.addEventListener('pointercancel', onPointerCancel);
    el.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);

    return () => {
      el.removeEventListener('pointerdown', onPointerDown, { capture: true });
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerup', onPointerUp);
      el.removeEventListener('pointercancel', onPointerCancel);
      el.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      // A stroke in flight when the brush is switched off is still committed
      // so what the user drew is never silently dropped.
      finish();
      hoverState.valid = false;
      hoverState.shift = false;
      markerState.length = 0;
      previewDirty.current = true;
      el.style.setProperty('cursor', previousCursor);
    };
  }, [active, gl, camera, tools, kit]);

  useFrame(() => {
    const g = cursor.current;
    if (g) {
      const h = hover.current;
      const visible = active && h.valid;
      g.visible = visible;
      if (visible) {
        g.position.set(h.x, CURSOR_Y, h.z);
        const colour = erase || h.shift ? ERASE_COLOUR : SPECIES_COLOURS[species];
        if (appliedColour.current !== colour) {
          appliedColour.current = colour;
          ringMat.current?.color.set(colour);
          fillMat.current?.color.set(colour);
          sizeRingMat.current?.color.set(colour);
        }
      }
    }

    const mesh = preview.current;
    if (!mesh || !previewDirty.current) return;
    previewDirty.current = false;
    const list = markers.current;
    const dummy = kit.dummy;
    const count = Math.min(list.length, MAX_PREVIEW);
    for (let i = 0; i < count; i++) {
      const m = list[i];
      dummy.position.set(m.x, GROUND_Y, m.z);
      dummy.rotation.set(0, m.rot, 0);
      dummy.scale.setScalar(m.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.visible = count > 0;
  });

  // The cursor group stays mounted while inactive (hidden by useFrame) so its
  // materials keep the last applied colour across brush on/off toggles. The
  // inner ring is one model at its planted height, which gives the map itself
  // as a yardstick for the size slider (houses in the art are about 0.2).
  const sizeRadius = Math.max(0.02, SPECIES_NATURAL_HEIGHT[species] * size);

  return (
    <>
      <group ref={cursor} visible={false} position={[0, CURSOR_Y, 0]} renderOrder={20}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[radius, radius * 1.06, 64]} />
          <meshBasicMaterial
            ref={ringMat}
            transparent
            opacity={0.95}
            depthWrite={false}
            depthTest={false}
            toneMapped={false}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[radius, 48]} />
          <meshBasicMaterial
            ref={fillMat}
            transparent
            opacity={0.14}
            depthWrite={false}
            depthTest={false}
            toneMapped={false}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[sizeRadius, sizeRadius + 0.012, 40]} />
          <meshBasicMaterial
            ref={sizeRingMat}
            transparent
            opacity={0.8}
            depthWrite={false}
            depthTest={false}
            toneMapped={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>
      <instancedMesh
        ref={preview}
        args={[kit.geometry, kit.material, MAX_PREVIEW]}
        frustumCulled={false}
        visible={false}
        renderOrder={19}
      />
    </>
  );
}

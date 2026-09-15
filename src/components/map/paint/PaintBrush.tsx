'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { MAP_WIDTH, MAP_HEIGHT, worldToMarker, type PaintLayer, type PaintStroke } from '@/data/holeMarkers';
import { decimateStroke, type PaintRaster } from './PaintRaster';

// Terrain paint brush for the config editor. Pointer input comes straight
// from the canvas element (not R3F mesh events, which fight the Html
// overlays); the pointer ray is intersected with the ground plane and the hit
// is stamped into the PaintRaster while dragging. Committed strokes go back
// to the page controller through onStrokeCommit.

const LAYER_COLOURS: Record<PaintLayer, string> = {
  water: '#3f9c86',
  green: '#b4c46a',
  fairway: '#a8be5a',
  sand: '#e2bd94',
  grass: '#6c8f3a',
  bush: '#2f4a22',
};
const ERASE_COLOUR = '#c0392b';
// How far past the map edge the brush still accepts a ground hit. The
// surrounding illustration is drawn at 1.5x the map, so a little overshoot is
// legitimate; anything beyond this is a near-horizon ray, not an intent.
const MAX_REACH_X = MAP_WIDTH * 0.9;
const MAX_REACH_Z = MAP_HEIGHT * 0.9;
const CURSOR_Y = 0.03;

type PaintBrushProps = {
  active: boolean;
  layer: PaintLayer;
  radius: number;
  hardness: number;
  erase: boolean;
  raster: PaintRaster;
  controlsRef: React.RefObject<{ enabled: boolean } | null>;
  onStrokeCommit: (stroke: PaintStroke) => void;
};

type Latest = Pick<PaintBrushProps, 'layer' | 'radius' | 'hardness' | 'erase' | 'controlsRef' | 'onStrokeCommit'>;

type Hover = { x: number; z: number; valid: boolean; shift: boolean };

type LiveStroke = { stroke: PaintStroke; pointerId: number };

export default function PaintBrush({
  active,
  layer,
  radius,
  hardness,
  erase,
  raster,
  controlsRef,
  onStrokeCommit,
}: PaintBrushProps) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);

  const cursor = useRef<THREE.Group>(null);
  const ringMat = useRef<THREE.MeshBasicMaterial>(null);
  const dotMat = useRef<THREE.MeshBasicMaterial>(null);
  const appliedColour = useRef<string>('');

  // Latest props for the DOM handlers, synced after every render so the
  // listeners never need re-binding when a slider moves.
  const latest = useRef<Latest>({ layer, radius, hardness, erase, controlsRef, onStrokeCommit });
  useEffect(() => {
    latest.current = { layer, radius, hardness, erase, controlsRef, onStrokeCommit };
  }, [layer, radius, hardness, erase, controlsRef, onStrokeCommit]);

  const hover = useRef<Hover>({ x: 0, z: 0, valid: false, shift: false });
  const live = useRef<LiveStroke | null>(null);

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

  useEffect(() => {
    if (!active) return;
    const el = gl.domElement;
    const hoverState = hover.current;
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
      const s = current.stroke;
      latest.current.onStrokeCommit({
        layer: s.layer,
        erase: s.erase,
        radius: s.radius,
        hardness: s.hardness,
        points: decimateStroke(s.points, s.radius),
      });
    };

    const onPointerDown = (e: PointerEvent) => {
      // Only the primary button paints; right-drag keeps rotating the camera.
      if (e.button !== 0 || live.current) return;
      if (!project(e)) return;
      const p = latest.current;
      setControls(false);
      e.preventDefault();
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // capture is a convenience; painting still works without it
      }
      const { u, v } = worldToMarker(tools.hit.x, tools.hit.z);
      const stroke: PaintStroke = {
        layer: p.layer,
        erase: p.erase || e.shiftKey,
        radius: p.radius,
        hardness: p.hardness,
        points: [[u, v]],
      };
      live.current = { stroke, pointerId: e.pointerId };
      hover.current.x = tools.hit.x;
      hover.current.z = tools.hit.z;
      hover.current.valid = true;
      hover.current.shift = e.shiftKey;
      raster.stampStroke(stroke, 0);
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
      if (d < s.radius * 0.2) return;
      const previousLastIndex = s.points.length - 1;
      s.points.push([u, v]);
      // the head of the stroke was already stamped on pointer down
      raster.stampStroke(s, previousLastIndex, false);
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
      // so the raster and the saved strokes never drift apart.
      finish();
      hoverState.valid = false;
      hoverState.shift = false;
      el.style.setProperty('cursor', previousCursor);
    };
  }, [active, gl, camera, raster, tools]);

  useFrame(() => {
    const g = cursor.current;
    if (!g) return;
    const h = hover.current;
    const visible = active && h.valid;
    g.visible = visible;
    if (!visible) return;
    g.position.set(h.x, CURSOR_Y, h.z);
    const colour = erase || h.shift ? ERASE_COLOUR : LAYER_COLOURS[layer];
    if (appliedColour.current !== colour) {
      appliedColour.current = colour;
      ringMat.current?.color.set(colour);
      dotMat.current?.color.set(colour);
    }
  });

  // The cursor group stays mounted while inactive (hidden by useFrame) so its
  // materials keep the last applied colour across brush on/off toggles.
  const dotRadius = Math.min(0.02, Math.max(0.006, radius * 0.08));

  return (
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
        <circleGeometry args={[dotRadius, 16]} />
        <meshBasicMaterial
          ref={dotMat}
          transparent
          opacity={0.95}
          depthWrite={false}
          depthTest={false}
          toneMapped={false}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
}

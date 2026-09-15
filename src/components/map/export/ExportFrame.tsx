'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { MAP_WIDTH, MAP_HEIGHT, worldToMarker } from '@/data/holeMarkers';
import type { ExportSettings } from '../ui/configTypes';
import { cropRect } from './renderPlate';

// The live framing overlay for the plate export. It lies flat on the ground
// and shows exactly what the off screen render will capture: the crop is
// clear, everything outside it is dimmed, and dragging inside the crop slides
// it around the course.
//
// Pointer input comes straight off the canvas element in the capture phase,
// the same approach the paint and scatter brushes use, because the R3F mesh
// events fight the Html overlays and the map controls need to be taken out of
// the way before their own pointerdown handler runs.

const SCRIM = '#0a1628';
const GOLD = '#c9a24b';
// Height above the map art. High enough to clear the ground and the paint,
// low enough to stay under anything standing on the course.
const FRAME_Y = 0.05;
// Half extent of the dimming band. It has to reach past the ground disc and
// the surrounding hills so no lit ground shows outside the crop.
const SCRIM_REACH = 240;
// How far past the map edge a ground hit still counts as intent rather than a
// ray grazing the horizon.
const MAX_REACH_X = MAP_WIDTH * 0.9;
const MAX_REACH_Z = MAP_HEIGHT * 0.9;

type ExportFrameProps = {
  settings: ExportSettings;
  onSettingsChange: (patch: Partial<ExportSettings>) => void;
  controlsRef: React.RefObject<{ enabled: boolean } | null>;
};

type Rect = { id: string; x: number; z: number; w: number; d: number };

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

export default function ExportFrame({ settings, onSettingsChange, controlsRef }: ExportFrameProps) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);

  // The crop comes from the same helper the plate camera uses, so the
  // rectangle on screen is exactly the rectangle that gets rendered.
  const crop = cropRect(settings);
  const w = crop.width;
  const h = crop.height;

  // The outline thickness follows the crop, so a tight crop does not end up
  // with a border thick enough to hide what it is framing.
  const edge = Math.max(0.012, w * 0.004);
  const tick = Math.min(w, h) * 0.08;

  // Four bands around the crop, which is simpler than a stencil and reads the
  // same: the crop stays lit, everything else is dimmed.
  const scrim = useMemo<Rect[]>(() => {
    const sideDepth = Math.max(0, SCRIM_REACH - w / 2);
    const endDepth = Math.max(0, SCRIM_REACH - h / 2);
    return [
      { id: 'north', x: 0, z: -(h / 2 + endDepth / 2), w: SCRIM_REACH * 2, d: endDepth },
      { id: 'south', x: 0, z: h / 2 + endDepth / 2, w: SCRIM_REACH * 2, d: endDepth },
      { id: 'west', x: -(w / 2 + sideDepth / 2), z: 0, w: sideDepth, d: h },
      { id: 'east', x: w / 2 + sideDepth / 2, z: 0, w: sideDepth, d: h },
    ];
  }, [w, h]);

  const outline = useMemo<Rect[]>(
    () => [
      { id: 'top', x: 0, z: -h / 2, w: w + edge * 2, d: edge },
      { id: 'bottom', x: 0, z: h / 2, w: w + edge * 2, d: edge },
      { id: 'left', x: -w / 2, z: 0, w: edge, d: h },
      { id: 'right', x: w / 2, z: 0, w: edge, d: h },
    ],
    [w, h, edge]
  );

  const ticks = useMemo<Rect[]>(() => {
    const out: Rect[] = [];
    const thickness = edge * 2.4;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const corner = `${sx > 0 ? 'e' : 'w'}${sz > 0 ? 's' : 'n'}`;
        out.push({ id: `${corner}-x`, x: sx * (w / 2 - tick / 2), z: sz * (h / 2), w: tick, d: thickness });
        out.push({ id: `${corner}-z`, x: sx * (w / 2), z: sz * (h / 2 - tick / 2), w: thickness, d: tick });
      }
    }
    return out;
  }, [w, h, edge, tick]);

  /* ---------- dragging the crop ---------- */

  // Latest props for the DOM handlers, so the listeners never need rebinding
  // while the user drags a slider in the panel.
  const latest = useRef({ settings, onSettingsChange, controlsRef });
  useEffect(() => {
    latest.current = { settings, onSettingsChange, controlsRef };
  }, [settings, onSettingsChange, controlsRef]);

  const tools = useMemo(
    () => ({
      raycaster: new THREE.Raycaster(),
      plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),
      ndc: new THREE.Vector2(),
      hit: new THREE.Vector3(),
    }),
    []
  );

  const drag = useRef<{ pointerId: number; offsetX: number; offsetZ: number } | null>(null);

  useEffect(() => {
    const el = gl.domElement;
    const previousCursor = el.style.getPropertyValue('cursor');
    el.style.setProperty('cursor', 'move');

    // Pointer event to a ground hit in tools.hit; false when the ray misses
    // the ground or lands so far out that it cannot have been meant.
    const project = (e: PointerEvent): boolean => {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return false;
      tools.ndc.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      tools.raycaster.setFromCamera(tools.ndc, camera);
      if (tools.raycaster.ray.intersectPlane(tools.plane, tools.hit) === null) return false;
      return Math.abs(tools.hit.x) <= MAX_REACH_X && Math.abs(tools.hit.z) <= MAX_REACH_Z;
    };

    // Is a world point inside the crop? The crop is turned by settings.rotation
    // about its centre, so the point goes into the crop's own frame first.
    const insideCrop = (x: number, z: number): boolean => {
      const c = cropRect(latest.current.settings);
      const dx = x - c.x;
      const dz = z - c.z;
      const cos = Math.cos(c.rotation);
      const sin = Math.sin(c.rotation);
      const localX = dx * cos - dz * sin;
      const localZ = dx * sin + dz * cos;
      return Math.abs(localX) <= c.width / 2 && Math.abs(localZ) <= c.height / 2;
    };

    const setControls = (enabled: boolean) => {
      const c = latest.current.controlsRef.current;
      if (c) c.enabled = enabled;
    };

    const finish = () => {
      const current = drag.current;
      if (!current) return;
      drag.current = null;
      try {
        if (el.hasPointerCapture(current.pointerId)) el.releasePointerCapture(current.pointerId);
      } catch {
        // capture may already be gone (pointercancel); nothing to release
      }
      setControls(true);
      el.style.setProperty('cursor', 'move');
    };

    const onPointerDown = (e: PointerEvent) => {
      // Only the primary button pans the crop; right-drag still orbits.
      if (e.button !== 0 || drag.current) return;
      if (!project(e)) return;
      if (!insideCrop(tools.hit.x, tools.hit.z)) return;
      const c = cropRect(latest.current.settings);
      drag.current = { pointerId: e.pointerId, offsetX: tools.hit.x - c.x, offsetZ: tools.hit.z - c.z };
      setControls(false);
      e.preventDefault();
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // capture is a convenience; the drag still works without it
      }
      el.style.setProperty('cursor', 'grabbing');
    };

    const onPointerMove = (e: PointerEvent) => {
      const current = drag.current;
      if (!current || e.pointerId !== current.pointerId) return;
      if (!project(e)) return;
      // the grabbed point stays under the pointer
      const { u, v } = worldToMarker(tools.hit.x - current.offsetX, tools.hit.z - current.offsetZ);
      latest.current.onSettingsChange({ centreU: clamp01(u), centreV: clamp01(v) });
    };

    const onPointerUp = (e: PointerEvent) => {
      const current = drag.current;
      if (!current || e.pointerId !== current.pointerId) return;
      finish();
    };

    // Capture phase so the controls are disabled before their own pointerdown
    // handler on the same element runs, which stops a camera pan from starting.
    el.addEventListener('pointerdown', onPointerDown, { capture: true });
    el.addEventListener('pointermove', onPointerMove);
    el.addEventListener('pointerup', onPointerUp);
    el.addEventListener('pointercancel', onPointerUp);

    return () => {
      el.removeEventListener('pointerdown', onPointerDown, { capture: true });
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerup', onPointerUp);
      el.removeEventListener('pointercancel', onPointerUp);
      finish();
      el.style.setProperty('cursor', previousCursor);
    };
  }, [gl, camera, tools]);

  return (
    <group position={[crop.x, FRAME_Y, crop.z]} rotation={[0, crop.rotation, 0]}>
      {scrim.map((r) => (
        <mesh key={r.id} position={[r.x, 0, r.z]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={28}>
          <planeGeometry args={[r.w, r.d]} />
          <meshBasicMaterial
            color={SCRIM}
            transparent
            opacity={0.45}
            depthTest={false}
            depthWrite={false}
            toneMapped={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}

      {outline.map((r) => (
        <mesh key={r.id} position={[r.x, 0, r.z]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={30}>
          <planeGeometry args={[r.w, r.d]} />
          <meshBasicMaterial
            color={GOLD}
            transparent
            opacity={0.95}
            depthTest={false}
            depthWrite={false}
            toneMapped={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}

      {ticks.map((r) => (
        <mesh key={r.id} position={[r.x, 0, r.z]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={31}>
          <planeGeometry args={[r.w, r.d]} />
          <meshBasicMaterial
            color={GOLD}
            depthTest={false}
            depthWrite={false}
            toneMapped={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
    </group>
  );
}

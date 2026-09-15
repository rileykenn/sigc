'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Line, TransformControls } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import type { MapControls as MapControlsImpl } from 'three-stdlib';
import {
  markerToWorld,
  worldToMarker,
  type CartRoute,
  type PropPlacement,
} from '@/data/holeMarkers';
import { sampleRoute, useRouteCurves } from './carts/routeCurve';
import { BRIDGE_ENDS } from './props/Bridge';
import { MODEL_OFFSET } from './props/PropModel';
import type { EditorState } from './ui/configTypes';

// Cart route editing overlay: draws every route, and for the selected route
// puts a draggable handle on each point. Dropping a handle on the end of a
// bridge snaps it to that end and binds the point to the bridge, which is
// what puts the carts on the deck instead of through the creek.

const SELECTED_COLOR = '#c9a24b';
const IDLE_COLOR = '#0f2240';
const POINT_COLOR = '#0f2240';
const LINE_Y = 0.03;
const HANDLE_RADIUS = 0.045;

// Bridge end markers. Both sizes are given for a bridge at scale 1 and are
// multiplied by the prop's own scale, so a big bridge gets a big target.
const END_RING_RADIUS = 0.07;
const END_SNAP_RADIUS = 0.22;
const END_MARKER_Y = 0.035;
// how much the ring grows while it is the end a drop would snap to
const END_HIGHLIGHT_GROW = 1.5;
// approach rate of that growth, in units of "per second toward the target"
const END_HIGHLIGHT_DAMP = 16;

// The end markers are pure decoration, so they stay out of the picking pass
// and can never swallow a click meant for the ground or a route.
const noRaycast: THREE.Object3D['raycast'] = () => null;

// One end of one placed bridge, resolved into world and marker space.
type BridgeAnchor = {
  key: string;
  id: string;
  end: 0 | 1;
  x: number;
  z: number;
  u: number;
  v: number;
  // world-unit snap distance and ring radius for this bridge's scale
  snap: number;
  ring: number;
};

type RouteEditorProps = {
  routes: CartRoute[];
  // every placed prop, so the bridges among them can offer their ends
  props: PropPlacement[];
  editor: EditorState;
  controlsRef: React.RefObject<MapControlsImpl | null>;
  onEditorChange: (patch: Partial<EditorState>) => void;
  onRoutePointMoved: (
    routeId: string,
    index: number,
    u: number,
    v: number,
    bridge: { id: string; end: 0 | 1 } | null
  ) => void;
};

export default function RouteEditor({
  routes,
  props,
  editor,
  controlsRef,
  onEditorChange,
  onRoutePointMoved,
}: RouteEditorProps) {
  const curves = useRouteCurves(routes);
  const handles = useRef<Record<string, THREE.Mesh | null>>({});
  const rings = useRef<Record<string, THREE.Mesh | null>>({});
  // current growth factor per ring, driven in useFrame rather than in state
  const grow = useRef<Record<string, number>>({});
  const dragging = useRef(false);
  // the gizmo needs the actual Object3D, which only exists after the ref
  // callback runs, so it is tracked in state rather than read during render
  const [gizmoObject, setGizmoObject] = useState<THREE.Mesh | null>(null);

  // Geometries and materials are built once and shared by every handle and
  // marker; the ring is a unit ring, scaled per bridge.
  const assets = useMemo(() => {
    const ring = new THREE.RingGeometry(0.62, 1, 36);
    ring.rotateX(-Math.PI / 2);
    const flat = (color: string, opacity: number) =>
      new THREE.MeshBasicMaterial({
        color,
        transparent: opacity < 1,
        opacity,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
    return {
      handle: new THREE.SphereGeometry(HANDLE_RADIUS, 12, 8),
      ring,
      point: new THREE.MeshBasicMaterial({ color: POINT_COLOR }),
      pointBound: new THREE.MeshBasicMaterial({ color: SELECTED_COLOR }),
      endIdle: flat(IDLE_COLOR, 0.4),
      endActive: flat(SELECTED_COLOR, 0.95),
    };
  }, []);

  useEffect(
    () => () => {
      assets.handle.dispose();
      assets.ring.dispose();
      assets.point.dispose();
      assets.pointBound.dispose();
      assets.endIdle.dispose();
      assets.endActive.dispose();
    },
    [assets]
  );

  // Where every bridge end sits in the world. A prop group is placed at
  // markerToWorld(prop), yawed by prop.rotation and uniformly scaled, and the
  // model itself is shifted by its centring offset inside that group.
  const bridgeAnchors = useMemo(() => {
    const out: BridgeAnchor[] = [];
    const [ox, , oz] = MODEL_OFFSET.bridge;
    for (const p of props) {
      if (p.kind !== 'bridge') continue;
      const [px, , pz] = markerToWorld(p);
      const cos = Math.cos(p.rotation);
      const sin = Math.sin(p.rotation);
      for (let i = 0; i < BRIDGE_ENDS.length; i++) {
        const lx = BRIDGE_ENDS[i].x + ox;
        const lz = BRIDGE_ENDS[i].z + oz;
        const x = px + p.scale * (lx * cos + lz * sin);
        const z = pz + p.scale * (-lx * sin + lz * cos);
        const { u, v } = worldToMarker(x, z);
        out.push({
          key: `${p.id}:${i}`,
          id: p.id,
          end: i === 0 ? 0 : 1,
          x,
          z,
          u: THREE.MathUtils.clamp(u, 0, 1),
          v: THREE.MathUtils.clamp(v, 0, 1),
          snap: END_SNAP_RADIUS * p.scale,
          ring: END_RING_RADIUS * p.scale,
        });
      }
    }
    return out;
  }, [props]);

  // Index of the closest bridge end within its own snap radius, or -1.
  const nearestAnchor = useCallback(
    (x: number, z: number) => {
      let best = -1;
      let bestDist = Infinity;
      for (let i = 0; i < bridgeAnchors.length; i++) {
        const a = bridgeAnchors[i];
        const dx = x - a.x;
        const dz = z - a.z;
        const dist = dx * dx + dz * dz;
        if (dist > a.snap * a.snap || dist >= bestDist) continue;
        bestDist = dist;
        best = i;
      }
      return best;
    },
    [bridgeAnchors]
  );

  const selectedRoute = editor.selectedRoute
    ? routes.find((r) => r.id === editor.selectedRoute)
    : undefined;
  const handleKey =
    selectedRoute && editor.selectedPoint !== null
      ? `${selectedRoute.id}:${editor.selectedPoint}`
      : null;

  useEffect(() => {
    setGizmoObject(handleKey ? (handles.current[handleKey] ?? null) : null);
  }, [handleKey, routes]);

  // Config owns the handle positions except while one is being dragged.
  useLayoutEffect(() => {
    if (dragging.current || !selectedRoute) return;
    selectedRoute.points.forEach((pt, i) => {
      const handle = handles.current[`${selectedRoute.id}:${i}`];
      if (!handle) return;
      const [x, , z] = markerToWorld(pt);
      handle.position.set(x, LINE_Y, z);
    });
  }, [selectedRoute]);

  // The dragged handle moves under the gizmo, not under React, so the end it
  // would snap to is read straight off the mesh each frame and the markers
  // are driven through their refs.
  useFrame((_, delta) => {
    const handle = handleKey ? handles.current[handleKey] : null;
    const target =
      dragging.current && handle ? nearestAnchor(handle.position.x, handle.position.z) : -1;
    for (let i = 0; i < bridgeAnchors.length; i++) {
      const anchor = bridgeAnchors[i];
      const mesh = rings.current[anchor.key];
      if (!mesh) continue;
      const active = i === target;
      const next = THREE.MathUtils.damp(
        grow.current[anchor.key] ?? 1,
        active ? END_HIGHLIGHT_GROW : 1,
        END_HIGHLIGHT_DAMP,
        delta
      );
      grow.current[anchor.key] = next;
      mesh.scale.setScalar(anchor.ring * next);
      const material = active ? assets.endActive : assets.endIdle;
      if (mesh.material !== material) mesh.material = material;
    }
  });

  return (
    <>
      {routes.map((route) => {
        const curve = curves.get(route.id);
        if (!curve) return null;
        const isSelected = route.id === editor.selectedRoute;
        const points = sampleRoute(curve, 128).map(
          (p) => [p.x, LINE_Y, p.z] as [number, number, number]
        );
        return (
          <Line
            key={route.id}
            points={points}
            color={isSelected ? SELECTED_COLOR : IDLE_COLOR}
            lineWidth={isSelected ? 2.5 : 1.5}
            dashed={!isSelected}
            dashSize={0.1}
            gapSize={0.08}
            transparent
            opacity={isSelected ? 0.95 : 0.5}
            depthWrite={false}
            onClick={(e) => {
              e.stopPropagation();
              onEditorChange({ selectedRoute: route.id, selectedPoint: 0 });
            }}
          />
        );
      })}

      {/* every bridge end is a drop target while the routes tab is open */}
      {bridgeAnchors.map((anchor) => (
        <mesh
          key={anchor.key}
          ref={(obj) => {
            rings.current[anchor.key] = obj;
          }}
          geometry={assets.ring}
          material={assets.endIdle}
          position={[anchor.x, END_MARKER_Y, anchor.z]}
          scale={anchor.ring}
          raycast={noRaycast}
          renderOrder={2}
        />
      ))}

      {selectedRoute?.points.map((pt, i) => {
        const active = editor.selectedPoint === i;
        // a point tied to a bridge wears the gold of its binding
        const bound = pt.bridgeId != null && pt.bridgeEnd != null;
        const key = `${selectedRoute.id}:${i}`;
        return (
          <mesh
            key={key}
            ref={(obj) => {
              handles.current[key] = obj;
            }}
            geometry={assets.handle}
            material={active || bound ? assets.pointBound : assets.point}
            scale={active ? 1.2 : 1}
            onClick={(e) => {
              e.stopPropagation();
              onEditorChange({ selectedPoint: i });
            }}
          />
        );
      })}

      {selectedRoute && gizmoObject && editor.selectedPoint !== null && (
        <TransformControls
          object={gizmoObject}
          mode="translate"
          showY={false}
          size={0.5}
          onMouseDown={() => {
            dragging.current = true;
            if (controlsRef.current) controlsRef.current.enabled = false;
          }}
          onMouseUp={() => {
            dragging.current = false;
            if (controlsRef.current) controlsRef.current.enabled = true;
            gizmoObject.position.y = LINE_Y;
            const index = editor.selectedPoint as number;
            // dropped on a bridge end: take its exact spot and bind to it,
            // otherwise the point keeps where it landed and loses any binding
            const hit = nearestAnchor(gizmoObject.position.x, gizmoObject.position.z);
            if (hit >= 0) {
              const anchor = bridgeAnchors[hit];
              gizmoObject.position.set(anchor.x, LINE_Y, anchor.z);
              onRoutePointMoved(selectedRoute.id, index, anchor.u, anchor.v, {
                id: anchor.id,
                end: anchor.end,
              });
              return;
            }
            const { u, v } = worldToMarker(gizmoObject.position.x, gizmoObject.position.z);
            onRoutePointMoved(
              selectedRoute.id,
              index,
              THREE.MathUtils.clamp(u, 0, 1),
              THREE.MathUtils.clamp(v, 0, 1),
              null
            );
          }}
          onObjectChange={() => {
            gizmoObject.position.y = LINE_Y;
          }}
        />
      )}
    </>
  );
}

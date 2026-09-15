'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { TransformControls } from '@react-three/drei';
import type { MapControls as MapControlsImpl } from 'three-stdlib';
import { markerToWorld, worldToMarker, type PropPlacement } from '@/data/holeMarkers';
import PropModel, { propRadius } from './props/PropModel';
import type { EditorState } from './ui/configTypes';

// Placed models (clubhouse, bridges) plus their editing gizmo. Positions come
// from the config on every render; while a gizmo drag is in flight the group is
// left alone so the drag is not fought by React.

const RING_COLOR = '#c9a24b';

// Scratch objects for reading a yaw back off the gizmo, allocated once.
const YAW_FORWARD = new THREE.Vector3();

// The yaw the object's quaternion actually encodes, over the full turn. Taken
// from where the model's +Z axis ends up, which is well defined everywhere,
// unlike the y component of an XYZ-order Euler.
function readYaw(obj: THREE.Object3D): number {
  YAW_FORWARD.set(0, 0, 1).applyQuaternion(obj.quaternion);
  return Math.atan2(YAW_FORWARD.x, YAW_FORWARD.z);
}
const GROUND_Y = 0.015;

type PropsLayerProps = {
  props: PropPlacement[];
  // ids of cart yards some route actually recharges at
  connectedYards: Set<string>;
  editor: EditorState | null;
  controlsRef: React.RefObject<MapControlsImpl | null>;
  onEditorChange: (patch: Partial<EditorState>) => void;
  onPropMoved: (id: string, patch: { u?: number; v?: number; rotation?: number }) => void;
};

export default function PropsLayer({
  props,
  connectedYards,
  editor,
  controlsRef,
  onEditorChange,
  onPropMoved,
}: PropsLayerProps) {
  const groups = useRef<Record<string, THREE.Group | null>>({});
  const dragging = useRef(false);
  // the gizmo needs the actual Object3D, which only exists after the ref
  // callback runs, so it is tracked in state rather than read during render
  const [gizmoObject, setGizmoObject] = useState<THREE.Group | null>(null);

  const editing = editor?.tab === 'props';

  // A cart yard is only part of the course once a route sends carts to it, so
  // an unconnected one stays off the public map. It still shows while the
  // config editor is open, otherwise there would be no way to place one and
  // wire it up in the first place.
  const visible = editor
    ? props
    : props.filter((p) => p.kind !== 'cartYard' || connectedYards.has(p.id));
  const selectedId = editing ? editor.selectedProp : null;
  const selected = selectedId ? props.find((p) => p.id === selectedId) : undefined;

  useEffect(() => {
    setGizmoObject(selectedId ? (groups.current[selectedId] ?? null) : null);
  }, [selectedId, props]);

  // Config is the source of truth for placement, but a drag in flight owns the
  // transform; writing it back mid-drag would fight the gizmo.
  useLayoutEffect(() => {
    if (dragging.current) return;
    for (const p of props) {
      const group = groups.current[p.id];
      if (!group) continue;
      const [x, , z] = markerToWorld(p);
      group.position.set(x, GROUND_Y, z);
      group.rotation.set(0, p.rotation, 0);
      group.scale.setScalar(p.scale);
    }
  }, [props]);

  return (
    <>
      {visible.map((p) => {
        const isSelected = p.id === selectedId;
        return (
          <group
            key={p.id}
            ref={(obj) => {
              groups.current[p.id] = obj;
            }}
            onClick={
              editing
                ? (e) => {
                    e.stopPropagation();
                    onEditorChange({ selectedProp: p.id });
                  }
                : undefined
            }
          >
            <PropModel kind={p.kind} />
            {isSelected && (
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]} renderOrder={2}>
                <ringGeometry args={[propRadius(p.kind) * 1.04, propRadius(p.kind) * 1.16, 48]} />
                <meshBasicMaterial
                  color={RING_COLOR}
                  transparent
                  opacity={0.7}
                  side={THREE.DoubleSide}
                  depthWrite={false}
                />
              </mesh>
            )}
          </group>
        );
      })}

      {editing && selected && gizmoObject && (
        <TransformControls
          object={gizmoObject}
          mode={editor.propMode}
          // Translate slides along the ground, so X and Z only. Rotate spins
          // the model on the spot, so the Y ring only. Hiding every axis in
          // rotate mode would leave nothing to grab.
          showX={editor.propMode === 'translate'}
          showY={editor.propMode === 'rotate'}
          showZ={editor.propMode === 'translate'}
          size={0.7}
          rotationSnap={Math.PI / 90}
          onMouseDown={() => {
            dragging.current = true;
            if (controlsRef.current) controlsRef.current.enabled = false;
          }}
          onMouseUp={() => {
            dragging.current = false;
            if (controlsRef.current) controlsRef.current.enabled = true;
            gizmoObject.position.y = GROUND_Y;
            if (editor.propMode === 'translate') {
              const { u, v } = worldToMarker(gizmoObject.position.x, gizmoObject.position.z);
              onPropMoved(selected.id, {
                u: THREE.MathUtils.clamp(u, 0, 1),
                v: THREE.MathUtils.clamp(v, 0, 1),
              });
            } else {
              onPropMoved(selected.id, { rotation: readYaw(gizmoObject) });
            }
          }}
          onObjectChange={() => {
            gizmoObject.position.y = GROUND_Y;
            // Rotation must stay a pure yaw. Reading rotation.y and zeroing x
            // and z is wrong past a quarter turn: the default XYZ Euler order
            // decomposes a yaw of more than 90 degrees into all three axes, so
            // zeroing two of them would flip the model. Rebuild the rotation
            // from the yaw the quaternion actually encodes instead.
            gizmoObject.rotation.set(0, readYaw(gizmoObject), 0);
          }}
        />
      )}
    </>
  );
}

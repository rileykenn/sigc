'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { ScatterStroke, TreeConfig } from '@/data/holeMarkers';
import { buildScatterInstances, instancesToBuckets } from './scatter';
import { makeTreeGeometries, makeTreeMaterials, PART_DEFS, type PartKey } from './species';

// Every tree and bush the scatter brush has planted, drawn as one instanced
// mesh per part. The whole forest is rebuilt from the strokes whenever they
// change, which is cheap enough at brush-stroke rate and keeps the config the
// only place placement lives.

const FLAT_GROUND = () => 0;

type ScatterLayerProps = {
  strokes: ScatterStroke[];
  trees: TreeConfig;
  // optional ground height sampler (world x, z) so trees sit on the hills;
  // must be a stable function reference
  groundHeight?: (x: number, z: number) => number;
};

export default function ScatterLayer({ strokes, trees, groundHeight = FLAT_GROUND }: ScatterLayerProps) {
  const meshes = useRef<Partial<Record<PartKey, THREE.InstancedMesh>>>({});

  const geometries = useMemo(() => makeTreeGeometries(), []);
  const materials = useMemo(() => makeTreeMaterials(), []);

  useEffect(
    () => () => {
      geometries.trunk.dispose();
      geometries.cone.dispose();
      geometries.blob.dispose();
      materials.bark.dispose();
      materials.leaf.dispose();
    },
    [geometries, materials]
  );

  // matrices are built once per stroke list; each part gets a stable ref
  // callback that uploads them the moment its mesh mounts
  const instances = useMemo(() => {
    const buckets = instancesToBuckets(buildScatterInstances(strokes, groundHeight), groundHeight);
    return PART_DEFS.map((def) => {
      const bucket = buckets[def.key];
      const args: [THREE.BufferGeometry, THREE.Material, number] = [
        geometries[def.geometry],
        materials[def.material],
        bucket.matrices.length,
      ];
      const setRef = (mesh: THREE.InstancedMesh | null) => {
        meshes.current[def.key] = mesh ?? undefined;
        if (!mesh) return;
        for (let i = 0; i < bucket.matrices.length; i++) mesh.setMatrixAt(i, bucket.matrices[i]);
        mesh.count = bucket.matrices.length;
        mesh.instanceMatrix.needsUpdate = true;
      };
      return { def, bucket, args, setRef };
    });
  }, [strokes, groundHeight, geometries, materials]);

  // colours react to the config sliders; bark keeps its base colour
  useEffect(() => {
    const hsl = { h: 0, s: 0, l: 0 };
    const c = new THREE.Color();
    for (const { def, bucket } of instances) {
      const mesh = meshes.current[def.key];
      if (!mesh) continue;
      for (let i = 0; i < bucket.colors.length; i++) {
        c.copy(bucket.colors[i]);
        if (def.tinted) {
          c.getHSL(hsl);
          c.setHSL(
            (hsl.h + trees.hue / 360 + 1) % 1,
            Math.min(1, Math.max(0, hsl.s * trees.saturation)),
            Math.min(1, Math.max(0, hsl.l * trees.lightness))
          );
        }
        mesh.setColorAt(i, c);
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }, [instances, trees.hue, trees.saturation, trees.lightness]);

  const total = instances.reduce((sum, { bucket }) => sum + bucket.matrices.length, 0);
  if (total === 0) return null;

  return (
    <group>
      {instances.map(({ def, bucket, args, setRef }) =>
        bucket.matrices.length === 0 ? null : (
          <instancedMesh key={def.key} ref={setRef} args={args} castShadow receiveShadow frustumCulled={false} />
        )
      )}
    </group>
  );
}

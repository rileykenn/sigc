'use client';

import { useMemo, useRef, type JSX, type RefObject } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { EffectComposer, DepthOfField, Bloom, Vignette, N8AO } from '@react-three/postprocessing';
import type { BloomEffect, DepthOfFieldEffect, VignetteEffect } from 'postprocessing';
import type { EnvConfig, LensConfig } from '@/data/holeMarkers';

// Post-processing stack: ambient occlusion (n8ao), depth of field driven by
// the lens config, bloom and vignette. Effects at zero strength are left out
// of the composer entirely. Tone mapping is left to the renderer.
//
// Slider values are pushed onto the live effects every frame rather than
// passed as props. EffectComposer rebuilds its whole pass chain whenever its
// children change identity, and removed passes are not disposed, so making the
// element list depend on slider values would churn and leak a pass on every
// drag of Aperture, Bloom or Vignette, and on every hole change too (each hole
// carries its own bokeh scale). Only the on/off state may change the children.

type PostEffectsProps = {
  lens: LensConfig;
  env: EnvConfig;
  // world point to keep in focus; falls back to the controls target
  focusPoint: [number, number, number] | null;
  controlsRef: RefObject<{ target: THREE.Vector3 } | null>;
};

export default function PostEffects({ lens, env, focusPoint, controlsRef }: PostEffectsProps) {
  const dofRef = useRef<DepthOfFieldEffect>(null);
  const bloomRef = useRef<BloomEffect>(null);
  const vignetteRef = useRef<VignetteEffect>(null);
  const focusVec = useMemo(() => new THREE.Vector3(), []);

  const ao = Math.max(0, env.ambientOcclusion);
  const bloom = Math.max(0, env.bloom);
  const vignette = Math.max(0, env.vignette);
  const bokeh = Math.max(0, lens.bokehScale);

  // presence only: the actual strengths are applied in useFrame below
  const aoOn = ao > 0;
  const dofOn = bokeh > 0;
  const bloomOn = bloom > 0;
  const vignetteOn = vignette > 0;

  useFrame(() => {
    const dof = dofRef.current;
    if (dof) {
      dof.bokehScale = bokeh;
      const coc = dof.circleOfConfusionMaterial;
      coc.worldFocusRange = lens.focusRange;
      if (lens.focusDistance != null) {
        dof.target = null;
        coc.worldFocusDistance = lens.focusDistance;
      } else if (focusPoint) {
        dof.target = focusVec.set(focusPoint[0], focusPoint[1], focusPoint[2]);
      } else if (controlsRef.current) {
        dof.target = controlsRef.current.target;
      }
    }
    if (bloomRef.current) bloomRef.current.intensity = bloom * 0.8;
    if (vignetteRef.current) vignetteRef.current.uniforms.get('darkness')!.value = vignette * 0.6;
  });

  const effects = useMemo(() => {
    const list: JSX.Element[] = [];
    if (aoOn) {
      list.push(<N8AO key="ao" intensity={1} aoRadius={0.3} distanceFalloff={0.6} quality="medium" halfRes />);
    }
    if (dofOn) {
      list.push(<DepthOfField key="dof" ref={dofRef} bokehScale={1} focusDistance={0.02} focalLength={0.05} />);
    }
    if (bloomOn) {
      list.push(
        <Bloom key="bloom" ref={bloomRef} luminanceThreshold={0.85} luminanceSmoothing={0.15} intensity={1} mipmapBlur />
      );
    }
    if (vignetteOn) {
      list.push(<Vignette key="vignette" ref={vignetteRef} darkness={0.5} offset={0.3} />);
    }
    return list;
  }, [aoOn, dofOn, bloomOn, vignetteOn]);

  if (effects.length === 0) return null;

  return <EffectComposer multisampling={4}>{effects}</EffectComposer>;
}

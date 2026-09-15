'use client';

import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { MAP_HEIGHT, MAP_WIDTH, sunDirection, type EnvConfig } from '@/data/holeMarkers';

// Sky dome, fog, lights and renderer setup for the course map. The dome is a
// gradient from env.skyTop at the zenith down to env.skyHorizon, with a faint
// warm band hugging the horizon so the far forest reads against a real sky
// rather than a flat clear colour.

const SKY_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  uniform vec3 uWarm;
  varying vec3 vDir;
  void main() {
    float h = clamp(vDir.y, 0.0, 1.0);
    // most of the blend happens low in the sky so the zenith stays saturated
    vec3 col = mix(uHorizon, uTop, pow(h, 0.55));
    // subtle warm band just above the horizon line
    float band = exp(-pow((h - 0.025) / 0.075, 2.0));
    col = mix(col, uWarm, band * 0.42);
    // below the horizon hold the horizon tone and dim it very slightly
    float below = clamp(-vDir.y * 3.0, 0.0, 1.0);
    col = mix(col, uHorizon * 0.9, below);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const SUN_DISTANCE = 30;
// The area the sun must light: the course plane plus the forest band around it,
// and enough height for the tallest trees and the clubhouse roof.
const SHADOW_HALF_X = MAP_WIDTH * 0.62;
const SHADOW_HALF_Z = MAP_HEIGHT * 0.72;
const SHADOW_HEIGHT = 1.2;
const SUN_COLOR = '#fff1d6';
const AMBIENT_COLOR = '#fff4e4';
const HEMI_GROUND = '#9fb86a';
const WARM_BAND = '#ffd7a6';

// Linear fog range from the 0..1 density slider. At the default 0.5 the near
// plane sits beyond the far corner of the map from the most distant orbit
// (about 24 units), so the course stays crisp and only the outer forest and
// hills soften. At 1 the fog closes in to the map edge.
function fogRange(density: number): [number, number] | null {
  const d = THREE.MathUtils.clamp(density, 0, 1);
  if (d <= 0.001) return null;
  const near = 44 - 38 * d;
  const far = 92 - 70 * d;
  return [near, far];
}

type SkyAndLightsProps = {
  env: EnvConfig;
};

export default function SkyAndLights({ env }: SkyAndLightsProps) {
  // the renderer is read inside the effect through the store getter so the
  // mutation happens on a local rather than a hook result
  const getState = useThree((s) => s.get);
  const sunRef = useRef<THREE.DirectionalLight>(null);

  // the light target lives in the scene as a primitive so three keeps its
  // world matrix current
  const sunTarget = useMemo(() => new THREE.Object3D(), []);

  const skyMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uTop: { value: new THREE.Color() },
          uHorizon: { value: new THREE.Color() },
          uWarm: { value: new THREE.Color() },
        },
        vertexShader: SKY_VERTEX,
        fragmentShader: SKY_FRAGMENT,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    []
  );

  useEffect(() => () => skyMaterial.dispose(), [skyMaterial]);

  // sky colours flow into the dome uniforms without rebuilding the material
  useLayoutEffect(() => {
    const u = skyMaterial.uniforms;
    (u.uTop.value as THREE.Color).set(env.skyTop);
    (u.uHorizon.value as THREE.Color).set(env.skyHorizon);
    (u.uWarm.value as THREE.Color).set(env.skyHorizon).lerp(new THREE.Color(WARM_BAND), 0.55);
  }, [skyMaterial, env.skyTop, env.skyHorizon]);

  const sunPosition = useMemo<[number, number, number]>(() => {
    const [x, y, z] = sunDirection({ sunAzimuth: env.sunAzimuth, sunElevation: env.sunElevation });
    return [x * SUN_DISTANCE, y * SUN_DISTANCE, z * SUN_DISTANCE];
  }, [env.sunAzimuth, env.sunElevation]);

  // hemisphere sky colour is a lifted version of the zenith colour
  const hemiSky = useMemo(() => new THREE.Color(env.skyTop).lerp(new THREE.Color('#ffffff'), 0.2), [env.skyTop]);

  const fog = fogRange(env.fogDensity);
  // Exposure scales the lights rather than a renderer tone curve; see the
  // renderer setup effect below for why.
  const exposure = THREE.MathUtils.clamp(env.exposure, 0.3, 2);

  // Renderer setup. A layout effect so the shadow map is enabled before the
  // first frame compiles any material (three does not recompile programs when
  // shadowMap.enabled flips later).
  useLayoutEffect(() => {
    const { gl } = getState();
    gl.shadowMap.enabled = true;
    // three 0.185 deprecated PCFSoftShadowMap and silently falls back to this
    // one, so set it directly. Softness comes from the light's shadow radius.
    gl.shadowMap.type = THREE.PCFShadowMap;
    // Renderer tone mapping is deliberately left alone. EffectComposer forces
    // it to NoToneMapping while it is mounted, and the course illustration is
    // drawn with toneMapped false anyway, so a renderer-level curve would only
    // shift the models and pull them away from the art. Exposure is applied to
    // the light intensities below instead, which is what actually needs to
    // match: the models against the fixed illustration.
  }, [getState]);

  // Orthographic shadow frustum covering the whole map. Set once through the
  // ref because changing mapSize after the first render needs the old map
  // released, and the shadow camera needs an explicit projection update.
  useLayoutEffect(() => {
    const light = sunRef.current;
    if (!light) return;
    const shadow = light.shadow;
    shadow.mapSize.set(2048, 2048);
    shadow.bias = -0.0004;
    shadow.normalBias = 0.02;
    shadow.radius = 4;
    if (shadow.map) {
      shadow.map.dispose();
      shadow.map = null;
    }
    shadow.needsUpdate = true;
  }, []);

  // The shadow frustum has to be rebuilt whenever the sun moves. A fixed box
  // only covers the course from overhead: as the sun drops the map's shadow
  // footprint stretches along the light direction by roughly 1 / sin(elevation)
  // and the far holes fall outside the frustum, losing their shadows. Fitting
  // the box to the map's corners in light space keeps every hole covered at
  // any sun angle, and keeps the texels as tight as that angle allows.
  useLayoutEffect(() => {
    const light = sunRef.current;
    if (!light) return;
    const cam = light.shadow.camera;
    const eye = new THREE.Vector3(...sunPosition);
    const view = new THREE.Matrix4().lookAt(eye, new THREE.Vector3(0, 0, 0), THREE.Object3D.DEFAULT_UP);
    view.setPosition(...sunPosition);
    view.invert();

    const corner = new THREE.Vector3();
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const x of [-SHADOW_HALF_X, SHADOW_HALF_X]) {
      for (const y of [0, SHADOW_HEIGHT]) {
        for (const z of [-SHADOW_HALF_Z, SHADOW_HALF_Z]) {
          corner.set(x, y, z).applyMatrix4(view);
          minX = Math.min(minX, corner.x);
          maxX = Math.max(maxX, corner.x);
          minY = Math.min(minY, corner.y);
          maxY = Math.max(maxY, corner.y);
          // the light looks down -z in its own space
          minZ = Math.min(minZ, -corner.z);
          maxZ = Math.max(maxZ, -corner.z);
        }
      }
    }

    cam.left = minX;
    cam.right = maxX;
    cam.bottom = minY;
    cam.top = maxY;
    cam.near = Math.max(0.1, minZ - 1);
    cam.far = maxZ + 1;
    cam.updateProjectionMatrix();
  }, [sunPosition]);

  return (
    <>
      <color attach="background" args={[env.skyHorizon]} />
      {fog && <fog attach="fog" args={[env.skyHorizon, fog[0], fog[1]]} />}

      <mesh material={skyMaterial} frustumCulled={false} renderOrder={-1}>
        <sphereGeometry args={[120, 32, 16]} />
      </mesh>

      <hemisphereLight color={hemiSky} groundColor={HEMI_GROUND} intensity={0.6 * exposure} />
      <ambientLight color={AMBIENT_COLOR} intensity={0.5 * exposure} />
      <directionalLight
        ref={sunRef}
        position={sunPosition}
        intensity={2.2 * exposure}
        color={SUN_COLOR}
        castShadow
        target={sunTarget}
      />
      <primitive object={sunTarget} position={[0, 0, 0]} />
    </>
  );
}

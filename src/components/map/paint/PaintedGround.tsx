'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import {
  MAP_WIDTH,
  MAP_HEIGHT,
  DEFAULT_PAINT_ORDER,
  DEFAULT_PAINT_STYLE,
  PAINT_LAYERS,
  normalisePaintOrder,
  DEFAULT_ENV,
  sunDirection,
  type EnvConfig,
  type PaintLayer,
  type PaintStyle,
} from '@/data/holeMarkers';
import type { PaintRaster } from './PaintRaster';

// The course ground: the base map illustration with the painted terrain
// layers composited on top in a custom shader. Replaces the old Ground mesh.
//
// Colour pipeline: the base map is an sRGB texture, so three decodes it to
// linear when sampled. Style colours arrive as THREE.Color values, which are
// linear under colour management. The shader works entirely in linear and
// hands its result to the colorspace_fragment chunk, which applies the sRGB
// output transform (or nothing, when rendering into the post-processing
// composer's linear target, which then encodes once at the end). Either way
// a painted patch of style.fairway = #a8be5a lands on screen as #a8be5a next
// to the illustration's own fairways.

// Style hex to a linear-space vec3 for shader uniforms.
export function hexToVec3(hex: string): THREE.Vector3 {
  const c = new THREE.Color(hex);
  return new THREE.Vector3(c.r, c.g, c.b);
}

const VERTEX = /* glsl */ `
#include <fog_pars_vertex>
varying vec2 vUv;
void main() {
  vUv = uv;
  // fog_vertex reads mvPosition, so it has to be a named value here
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <fog_pars_fragment>
#define LAYER_COUNT 6
uniform int uOrder[LAYER_COUNT];
uniform sampler2D uBase;
uniform sampler2D uMaskA;
uniform sampler2D uMaskB;
uniform float uTime;
uniform vec3 uWater;
uniform vec3 uWaterDeep;
uniform vec3 uGreen;
uniform vec3 uFairway;
uniform vec3 uSand;
uniform vec2 uGrassSource;
uniform vec2 uBushSource;
uniform float uWaterMotion;
uniform vec3 uSun;
uniform vec2 uMapSize;
varying vec2 vUv;

// Hash and value noise, self-contained.
float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm3(vec2 p) {
  float v = 0.5 * vnoise(p);
  v += 0.25 * vnoise(p * 2.07 + 11.3);
  v += 0.125 * vnoise(p * 4.13 + 27.9);
  return v / 0.875;
}

// Triangle wave, period 1, range 0..1. Mirrors so tiled lookups never seam.
float tri(float x) {
  return abs(fract(x) * 2.0 - 1.0);
}

// Soft coverage edge shared by every layer so painted shapes read like the
// illustration's soft painted banks rather than hard vector fills.
float coverage(float m) {
  return smoothstep(0.12, 0.35, m);
}

float luma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

// Mix about a quarter of the base map's shading into a painted colour so
// patches inherit the illustration's light and shade. Compared in a roughly
// perceptual (square root) space and clamped so dark forest or pale roofs
// under a new fairway only shift it a little.
vec3 inheritShade(vec3 c, vec3 base) {
  float ratio = sqrt(max(luma(base), 0.0) / max(luma(c), 0.002));
  ratio = clamp(ratio, 0.7, 1.35);
  return c * mix(1.0, ratio, 0.25);
}

vec2 rot2(vec2 p, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}

// Borrow the illustration's own texture: sample the base map in a small
// mirrored window around a source uv. The mirror lattice is bent by a
// low-frequency domain warp (plus a fine wobble) so the fold lines never run
// straight, the second sample uses a rotated lattice so the two grids never
// line up, and noise blends the pair to hide what tiling remains.
vec3 borrowed(vec2 source, vec2 wp, float seed) {
  vec2 wobble = (vec2(fbm3(wp * 0.7 + seed), fbm3(wp * 0.7 + seed + 41.7)) - 0.5) * 0.36;
  vec2 fine = (vec2(vnoise(wp * 3.1 + seed + 8.1), vnoise(wp * 3.1 + seed + 19.4)) - 0.5) * 0.08;
  vec2 pa = wp + wobble + fine;
  vec2 pb = rot2(wp - wobble.yx + fine, 0.65);
  vec2 t1 = vec2(tri(pa.x * 0.6 + seed), tri(pa.y * 0.6 + seed * 0.7 + 0.13)) - 0.5;
  vec2 t2 = vec2(tri(pb.x * 0.47 + seed + 0.31), tri(pb.y * 0.53 + seed + 0.77)) - 0.5;
  vec3 s1 = texture2D(uBase, source + t1 * 0.06).rgb;
  vec3 s2 = texture2D(uBase, source + t2 * 0.06).rgb;
  float b = smoothstep(0.3, 0.7, vnoise(wp * 1.4 + seed + 5.0));
  return mix(s1, s2, b);
}

// Fairway: flat colour with faint diagonal mowing stripes and soft noise.
vec3 fairwayColour(vec2 wp, vec3 base) {
  float d = (wp.x + wp.y) * 0.70710678;
  float band = (smoothstep(0.35, 0.65, tri(d / 0.35)) * 2.0 - 1.0) * 0.04;
  float n = (vnoise(wp * 2.6 + 3.3) - 0.5) * 0.10;
  vec3 c = uFairway * (1.0 + band + n);
  return inheritShade(c, base);
}

// Green: a touch lighter toward the centre of the painted area with faint
// concentric mow rings that follow the mask's iso-lines.
vec3 greenColour(vec2 wp, float m, vec3 base) {
  float centre = smoothstep(0.3, 1.0, m);
  float rings = (smoothstep(0.35, 0.65, tri(m * 5.0)) * 2.0 - 1.0) * 0.02 * smoothstep(0.15, 0.4, m);
  float n = (vnoise(wp * 4.0 + 9.1) - 0.5) * 0.05;
  vec3 c = uGreen * (1.0 + 0.07 * centre + rings + n);
  return inheritShade(c, base);
}

// Sand: fine grain and a slightly darker rim just inside the mask edge.
vec3 sandColour(vec2 wp, float m, vec3 base) {
  float grain = (vnoise(wp * 48.0) - 0.5) * 0.08 + (vnoise(wp * 14.0 + 4.2) - 0.5) * 0.05;
  float rim = smoothstep(0.12, 0.3, m) * (1.0 - smoothstep(0.3, 0.55, m));
  vec3 c = uSand * (1.0 + grain) * (1.0 - rim * 0.09);
  return inheritShade(c, base);
}

// Water: shore colour deepening with coverage, two scrolling ripple layers
// and a sparse sun-facing sparkle.
vec3 waterColour(vec2 wp, float m) {
  float deep = smoothstep(0.35, 1.0, m);
  vec3 c = mix(uWater, uWaterDeep, deep);
  float t = uTime;
  vec2 p1 = wp * 7.0 + vec2(0.9, 0.35) * t * 0.35;
  vec2 p2 = wp * 11.0 + vec2(-0.55, 0.8) * t * 0.28 + 7.7;
  float ripple = vnoise(p1) + vnoise(p2) - 1.0;
  c *= 1.0 + ripple * 0.06 * uWaterMotion;
  vec2 sunDir = normalize(uSun.xz + vec2(0.0001, 0.0));
  vec2 p3 = wp * 26.0 + sunDir * t * 0.6;
  float s0 = vnoise(p3);
  float s1 = vnoise(p3 + sunDir * 0.35);
  float facing = clamp(0.5 + (s1 - s0) * 3.0, 0.0, 1.0);
  float sparkle = pow(s0, 12.0) * 0.5 * facing * (0.5 + 0.5 * clamp(uSun.y, 0.0, 1.0)) * uWaterMotion;
  return c + sparkle;
}

// Lays one layer over what is already there. The id matches the layer's index
// in PAINT_LAYERS, so the editor's layer stack is just a list of these ids.
vec3 applyLayer(int id, vec3 col, vec3 base, vec2 wp, vec3 mA, vec3 mB, vec2 grassUv, vec2 bushUv) {
  if (id == 0) {
    // water, which also lays a pale bank just outside its own coverage
    float mW = mA.r;
    if (mW > 0.02) {
      float shore = smoothstep(0.03, 0.07, mW) * (1.0 - smoothstep(0.11, 0.15, mW));
      vec3 shoreCol = mix(col, uSand, 0.5) * 1.06;
      col = mix(col, shoreCol, shore * 0.85);
      float w = smoothstep(0.10, 0.40, mW);
      col = mix(col, waterColour(wp, mW), w);
    }
    return col;
  }
  if (id == 1) {
    float c = coverage(mA.g);
    if (c > 0.001) col = mix(col, greenColour(wp, mA.g, base), c);
    return col;
  }
  if (id == 2) {
    float c = coverage(mA.b);
    if (c > 0.001) col = mix(col, fairwayColour(wp, base), c);
    return col;
  }
  if (id == 3) {
    float c = coverage(mB.r);
    if (c > 0.001) col = mix(col, sandColour(wp, mB.r, base), c);
    return col;
  }
  if (id == 4) {
    float c = coverage(mB.g);
    if (c > 0.001) col = mix(col, borrowed(grassUv, wp, 0.0), c);
    return col;
  }
  if (id == 5) {
    float c = coverage(mB.b);
    if (c > 0.001) col = mix(col, borrowed(bushUv, wp, 3.7), c);
    return col;
  }
  return col;
}

void main() {
  vec2 uv = vUv;
  vec2 wp = uv * uMapSize;
  vec3 base = texture2D(uBase, uv).rgb;
  vec3 mA = texture2D(uMaskA, uv).rgb;
  vec3 mB = texture2D(uMaskB, uv).rgb;
  vec3 col = base;

  // Source points arrive in marker space (v grows downward from the image
  // top-left) while texture uv has v growing upward, so flip once here.
  vec2 grassUv = vec2(uGrassSource.x, 1.0 - uGrassSource.y);
  vec2 bushUv = vec2(uBushSource.x, 1.0 - uBushSource.y);

  // The stack runs bottom to top, so later entries paint over earlier ones.
  for (int i = 0; i < LAYER_COUNT; i++) {
    col = applyLayer(uOrder[i], col, base, wp, mA, mB, grassUv, bushUv);
  }

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
  // after the colour space transform, matching the order three's own
  // materials use, so the course plane fogs exactly like the hills around it
  #include <fog_fragment>
}
`;

type PaintedGroundProps = {
  raster: PaintRaster;
  style: PaintStyle;
  // the layer stack, bottom to top
  order: PaintLayer[];
  env: EnvConfig;
};

type GroundUniforms = {
  uBase: { value: THREE.Texture };
  uMaskA: { value: THREE.Texture };
  uMaskB: { value: THREE.Texture };
  uTime: { value: number };
  uWater: { value: THREE.Vector3 };
  uWaterDeep: { value: THREE.Vector3 };
  uGreen: { value: THREE.Vector3 };
  uFairway: { value: THREE.Vector3 };
  uSand: { value: THREE.Vector3 };
  uGrassSource: { value: THREE.Vector2 };
  uBushSource: { value: THREE.Vector2 };
  uWaterMotion: { value: number };
  uSun: { value: THREE.Vector3 };
  uMapSize: { value: THREE.Vector2 };
  uOrder: { value: number[] };
};

// Runs once when drei hands over the (cached) base map, before it uploads it.
function prepareBaseTexture(texture: THREE.Texture) {
  if (texture.colorSpace === THREE.SRGBColorSpace && texture.anisotropy === 8) return;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
}

function setColour(u: { value: THREE.Vector3 }, hex: string) {
  const c = new THREE.Color(hex);
  u.value.set(c.r, c.g, c.b);
}

export default function PaintedGround({ raster, style, order, env }: PaintedGroundProps) {
  const base = useTexture('/mapmedia/basemap.jpg', prepareBaseTexture);
  const materialRef = useRef<THREE.ShaderMaterial>(null);

  // The uniform set is built once per base texture and raster; the material
  // is created once by the renderer from the JSX below and never rebuilt.
  // Runtime values are written through the material ref.
  const uniforms = useMemo<GroundUniforms>(() => {
    const sun = sunDirection(DEFAULT_ENV);
    return {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uBase: { value: base },
      uMaskA: { value: raster.textureA },
      uMaskB: { value: raster.textureB },
      uTime: { value: 0 },
      uWater: { value: hexToVec3(DEFAULT_PAINT_STYLE.water) },
      uWaterDeep: { value: hexToVec3(DEFAULT_PAINT_STYLE.waterDeep) },
      uGreen: { value: hexToVec3(DEFAULT_PAINT_STYLE.green) },
      uFairway: { value: hexToVec3(DEFAULT_PAINT_STYLE.fairway) },
      uSand: { value: hexToVec3(DEFAULT_PAINT_STYLE.sand) },
      uGrassSource: { value: new THREE.Vector2(...DEFAULT_PAINT_STYLE.grassSource) },
      uBushSource: { value: new THREE.Vector2(...DEFAULT_PAINT_STYLE.bushSource) },
      uWaterMotion: { value: DEFAULT_PAINT_STYLE.waterMotion },
      uSun: { value: new THREE.Vector3(sun[0], sun[1], sun[2]) },
      uMapSize: { value: new THREE.Vector2(MAP_WIDTH, MAP_HEIGHT) },
      uOrder: { value: DEFAULT_PAINT_ORDER.map((l) => PAINT_LAYERS.indexOf(l)) },
    };
  }, [base, raster]);

  const { water, waterDeep, green, fairway, sand, grassSource, bushSource, waterMotion } = style;
  const { sunAzimuth, sunElevation } = env;

  // Style changes update uniforms in place; the material is never rebuilt.
  useEffect(() => {
    const m = materialRef.current;
    if (!m) return;
    const u = m.uniforms as unknown as GroundUniforms;
    setColour(u.uWater, water);
    setColour(u.uWaterDeep, waterDeep);
    setColour(u.uGreen, green);
    setColour(u.uFairway, fairway);
    setColour(u.uSand, sand);
    u.uGrassSource.value.set(grassSource[0], grassSource[1]);
    u.uBushSource.value.set(bushSource[0], bushSource[1]);
    u.uWaterMotion.value = waterMotion;
  }, [uniforms, water, waterDeep, green, fairway, sand, grassSource, bushSource, waterMotion]);

  useEffect(() => {
    const m = materialRef.current;
    if (!m) return;
    const u = m.uniforms as unknown as GroundUniforms;
    const sun = sunDirection({ sunAzimuth, sunElevation });
    u.uSun.value.set(sun[0], sun[1], sun[2]);
  }, [uniforms, sunAzimuth, sunElevation]);

  // The stack is written into the uniform in place. The array keeps its length
  // and identity, because three reads a fixed-size int array and swapping the
  // reference would not mark it dirty.
  useEffect(() => {
    const m = materialRef.current;
    if (!m) return;
    const slots = (m.uniforms as unknown as GroundUniforms).uOrder.value;
    const ids = normalisePaintOrder(order).map((l) => PAINT_LAYERS.indexOf(l));
    for (let i = 0; i < slots.length; i++) slots[i] = ids[i] ?? i;
  }, [uniforms, order]);

  useFrame(({ clock }) => {
    const m = materialRef.current;
    if (m) (m.uniforms as unknown as GroundUniforms).uTime.value = clock.elapsedTime;
    raster.flush();
  });

  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]}>
        <planeGeometry args={[MAP_WIDTH, MAP_HEIGHT]} />
        <shaderMaterial
          ref={materialRef}
          uniforms={uniforms}
          vertexShader={VERTEX}
          fragmentShader={FRAGMENT}
          toneMapped={false}
          fog
        />
      </mesh>
      {/* cast shadows land on this transparent plane so the illustration's
          own colours are never re-lit, only darkened where shadows fall */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} receiveShadow>
        <planeGeometry args={[MAP_WIDTH, MAP_HEIGHT]} />
        <shadowMaterial transparent opacity={env.shadowOpacity} depthWrite={false} />
      </mesh>
    </>
  );
}

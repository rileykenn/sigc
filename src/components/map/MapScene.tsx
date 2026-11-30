'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { MapControls, Html, useTexture, TransformControls } from '@react-three/drei';
import type { MapControls as MapControlsImpl } from 'three-stdlib';
import {
  markerToWorld,
  worldToMarker,
  MAP_WIDTH,
  MAP_HEIGHT,
  type HoleMarker,
  type TerrainConfig,
  type LensConfig,
  type HoleView,
  type MapConfig,
  type PaintStroke,
  type ScatterStroke,
} from '@/data/holeMarkers';
import Kangaroos from './Kangaroos';
import ScatterLayer from './trees/ScatterLayer';
import ScatterBrush from './trees/ScatterBrush';
import SkyAndLights from './environment/SkyAndLights';
import Clouds from './environment/Clouds';
import PostEffects from './environment/PostEffects';
import PaintedGround from './paint/PaintedGround';
import PaintBrush from './paint/PaintBrush';
import { PaintRaster } from './paint/PaintRaster';
import Carts from './carts/Carts';
import PropsLayer from './PropsLayer';
import RouteEditor from './RouteEditor';
import ExportFrame from './export/ExportFrame';
import type { EditorState, EditTarget, ExportSettings } from './ui/configTypes';

export type CameraView = { position: [number, number, number]; target: [number, number, number] };
export type { EditTarget };

type MapSceneProps = {
  // the live config draft: markers, tees, props, routes, paint and look
  config: MapConfig;
  // where the camera rests with no hole selected: the saved config's camera
  home: MapConfig['camera'];
  // editor state while the config panel is open, null when it is closed
  editor: EditorState | null;
  selectedHole: number | null;
  onSelectHole: (hole: number | null) => void;
  onEditorChange: (patch: Partial<EditorState>) => void;
  onMarkerDragged: (hole: number, u: number, v: number) => void;
  onTeeDragged: (hole: number, u: number, v: number) => void;
  onPropMoved: (id: string, patch: { u?: number; v?: number; rotation?: number }) => void;
  onRoutePointMoved: (
    routeId: string,
    index: number,
    u: number,
    v: number,
    bridge: { id: string; end: 0 | 1 } | null
  ) => void;
  onStrokeCommit: (stroke: PaintStroke) => void;
  onScatterCommit: (stroke: Omit<ScatterStroke, 'seed'>) => void;
  onReady?: (api: { getView: () => CameraView }) => void;
  reducedMotion?: boolean;
  // the lens currently in effect (per hole override or the default)
  lens: LensConfig;
  // the hole currently driving the camera (selection, or preview in config
  // mode) and its saved view, if any
  cameraHole: number | null;
  holeView: HoleView | null;
  // manual pan/zoom/rotate is reserved for the config editor
  controlsEnabled: boolean;
  // the plate export is being framed, so the moving and decorative parts come
  // out of the scene and the labels take over
  exportMode: boolean;
  exportSettings: ExportSettings;
  onExportChange: (patch: Partial<ExportSettings>) => void;
};

const OUTER_SCALE = 1.5;

// a stable empty array, so hiding the props does not remount the layer
const EMPTY_PROPS: MapConfig['props'] = [];

/* ---------- deterministic noise ---------- */

function vnHash(x: number, z: number) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function valueNoise(x: number, z: number) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;
  const sx = xf * xf * (3 - 2 * xf);
  const sz = zf * zf * (3 - 2 * zf);
  const a = vnHash(xi, zi);
  const b = vnHash(xi + 1, zi);
  const c = vnHash(xi, zi + 1);
  const d = vnHash(xi + 1, zi + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}
function fbm(x: number, z: number) {
  return (
    0.55 * valueNoise(x * 0.32, z * 0.32) +
    0.3 * valueNoise(x * 0.75 + 13.7, z * 0.75 + 7.1) +
    0.15 * valueNoise(x * 1.6 + 41.3, z * 1.6 + 23.9)
  );
}

// Height of the surrounding hills at a world point. The flat rectangle that
// carries the course art stays at zero; beyond it the ground swells.
const HILL_BASE_Y = -0.06;
function hillHeight(x: number, z: number, elevation: number) {
  const flatX = (MAP_WIDTH * OUTER_SCALE) / 2 - 0.3;
  const flatZ = (MAP_HEIGHT * OUTER_SCALE) / 2 - 0.3;
  const dx = Math.max(0, Math.abs(x) - flatX);
  const dz = Math.max(0, Math.abs(z) - flatZ);
  const d = Math.hypot(dx, dz);
  const env = Math.min(1, d / 5.5);
  const smooth = env * env * (3 - 2 * env);
  return HILL_BASE_Y + smooth * elevation * (0.3 + fbm(x, z));
}

/* ---------- Surroundings ---------- */

// Runs once when drei hands over the (cached) texture, before it uploads it.
function prepareOuterTexture(texture: THREE.Texture) {
  if (texture.colorSpace === THREE.SRGBColorSpace && texture.anisotropy === 4) return;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
}

function Surroundings() {
  const texture = useTexture('/mapmedia/basemap-outer.jpg', prepareOuterTexture);

  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[MAP_WIDTH * OUTER_SCALE, MAP_HEIGHT * OUTER_SCALE]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]}>
        <circleGeometry args={[70, 48]} />
        <meshBasicMaterial color="#4a7a44" />
      </mesh>
    </>
  );
}

/* ---------- Birds ---------- */

function Bird({ offset, frozen }: { offset: number; frozen: boolean }) {
  const body = useRef<THREE.Group>(null);
  const left = useRef<THREE.Mesh>(null);
  const right = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    if (frozen || !body.current || !left.current || !right.current) return;
    const t = clock.getElapsedTime();
    const flap = Math.sin(t * 9 + offset * 3) * 0.6;
    left.current.rotation.z = flap;
    right.current.rotation.z = -flap;
    const r = 5.5 + offset * 1.1;
    const speed = 0.12 + offset * 0.015;
    const a = t * speed + offset * 2.1;
    body.current.position.set(Math.cos(a) * r, 1.7 + Math.sin(t * 0.7 + offset) * 0.15, Math.sin(a) * r * 0.55);
    body.current.rotation.y = -a + Math.PI / 2;
  });

  const wingGeo = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(0.16, 0.02);
    shape.lineTo(0.15, 0.055);
    shape.lineTo(0, 0.02);
    return new THREE.ShapeGeometry(shape);
  }, []);

  useEffect(() => () => wingGeo.dispose(), [wingGeo]);

  return (
    <group ref={body}>
      <mesh ref={left} geometry={wingGeo} rotation={[-Math.PI / 2.4, 0, 0]}>
        <meshBasicMaterial color="#3d5a80" side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={right} geometry={wingGeo} rotation={[-Math.PI / 2.4, 0, Math.PI]}>
        <meshBasicMaterial color="#3d5a80" side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

/* ---------- Rolling forested hills ---------- */

// Grades the forest tile through the terrain sliders. The source is loaded by
// drei (which suspends until it is ready), so the grading itself is a pure
// derivation and does not need to bounce through state.
function useGradedForestTexture(cfg: TerrainConfig) {
  const source = useTexture('/mapmedia/forest-tile.jpg');
  const { blackPoint, whitePoint, contrast, saturation, texScale } = cfg;

  const texture = useMemo(() => {
    const img = source.image as HTMLImageElement | undefined;
    if (!img || !img.width) return null;
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0);
    const id = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = id.data;
    const black = blackPoint;
    const white = Math.max(black + 5, whitePoint);
    const range = white - black;
    const cf = (259 * (contrast + 255)) / (255 * (259 - contrast));
    const sat = saturation;
    for (let i = 0; i < d.length; i += 4) {
      let r = ((d[i] - black) / range) * 255;
      let g = ((d[i + 1] - black) / range) * 255;
      let b = ((d[i + 2] - black) / range) * 255;
      r = cf * (r - 128) + 128;
      g = cf * (g - 128) + 128;
      b = cf * (b - 128) + 128;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      d[i] = Math.max(0, Math.min(255, lum + (r - lum) * sat));
      d[i + 1] = Math.max(0, Math.min(255, lum + (g - lum) * sat));
      d[i + 2] = Math.max(0, Math.min(255, lum + (b - lum) * sat));
    }
    ctx.putImageData(id, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.MirroredRepeatWrapping;
    tex.wrapT = THREE.MirroredRepeatWrapping;
    tex.anisotropy = 8;
    return tex;
    // texScale is deliberately absent: it only scales the lookup, so folding
    // it in here would re-grade every pixel of the tile and upload a whole new
    // texture on each step of the Texture size slider.
  }, [source, blackPoint, whitePoint, contrast, saturation]);

  useEffect(() => {
    if (!texture) return;
    return () => texture.dispose();
  }, [texture]);

  useLayoutEffect(() => {
    if (!texture) return;
    texture.repeat.set(texScale, texScale * 0.62);
  }, [texture, texScale]);

  return texture;
}

function Hills({ terrain }: { terrain: TerrainConfig }) {
  const texture = useGradedForestTexture(terrain);

  const geometry = useMemo(() => {
    const W = 52;
    const H = 34;
    const geo = new THREE.PlaneGeometry(W, H, 104, 68);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = -pos.getY(i);
      pos.setZ(i, hillHeight(x, z, terrain.elevation) - HILL_BASE_Y);
    }
    geo.rotateX(-Math.PI / 2);
    geo.computeVertexNormals();
    return geo;
  }, [terrain.elevation]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  if (!texture) return null;
  return (
    <mesh geometry={geometry} position={[0, HILL_BASE_Y, 0]} receiveShadow>
      <meshStandardMaterial map={texture} flatShading roughness={1} />
    </mesh>
  );
}

/* ---------- Hole markers, tees and flight line ---------- */

// The flag pin sits on the green: purely visual, no number
function FlagPin({
  hole,
  position,
  active,
  registerObject,
}: {
  hole: number;
  position: [number, number, number];
  active: boolean;
  registerObject: (hole: number, obj: THREE.Group | null) => void;
}) {
  return (
    <group position={position} ref={(obj) => registerObject(hole, obj)}>
      <mesh position={[0, 0.28, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.012, 0.012, 0.56, 6]} />
        <meshStandardMaterial color="#ffffff" flatShading />
      </mesh>
      <mesh position={[0.09, 0.48, 0]} rotation={[0, 0, -0.08]} castShadow receiveShadow>
        <boxGeometry args={[0.18, 0.11, 0.015]} />
        <meshStandardMaterial color={active ? '#ffd23f' : '#ff5f4e'} flatShading />
      </mesh>
      <mesh position={[0, 0.02, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.09, 0.11, 0.05, 8]} />
        <meshStandardMaterial color="#fdf6e3" flatShading />
      </mesh>
    </group>
  );
}

// The tee site carries the clickable hole number, like real tee signage
function TeeSite({
  hole,
  position,
  active,
  editing,
  onClick,
  registerObject,
}: {
  hole: number;
  position: [number, number, number];
  active: boolean;
  editing: boolean;
  onClick: () => void;
  registerObject: (hole: number, obj: THREE.Group | null) => void;
}) {
  const highlight = active || editing;

  return (
    <group position={position} ref={(obj) => registerObject(hole, obj)}>
      {/* golf ball on a peg, revealed when the hole is open or being edited */}
      {highlight && (
        <>
          <mesh position={[0, 0.09, 0]} castShadow receiveShadow>
            <icosahedronGeometry args={[0.05, 1]} />
            <meshStandardMaterial color="#ffffff" flatShading />
          </mesh>
          <mesh position={[0, 0.03, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.012, 0.02, 0.07, 6]} />
            <meshStandardMaterial color="#ff5f4e" flatShading />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
            <ringGeometry args={[0.08, 0.11, 24]} />
            <meshBasicMaterial color="#ffd23f" transparent opacity={0.9} side={THREE.DoubleSide} />
          </mesh>
        </>
      )}
      <Html center position={[0, 0.5, 0]} zIndexRange={[10, 0]}>
        <button
          onClick={(e) => {
            e.stopPropagation(); // keep tee clicks from triggering the click-away handler
            onClick();
          }}
          aria-label={`Open hole ${hole} details`}
          className={`flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border-[3px] text-base font-bold transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
            highlight
              ? 'scale-110 border-gold-400 bg-white text-navy-950'
              : 'border-white bg-gold-400 text-navy-950 hover:scale-110'
          }`}
        >
          {hole}
        </button>
      </Html>
    </group>
  );
}

function FlightLine({
  tee,
  flag,
  animate,
}: {
  tee: [number, number, number];
  flag: [number, number, number];
  animate: boolean;
}) {
  const progress = useRef(0);
  const ball = useRef<THREE.Mesh>(null);
  const lineObj = useMemo(() => {
    const start = new THREE.Vector3(tee[0], 0.1, tee[2]);
    const end = new THREE.Vector3(flag[0], 0.12, flag[2]);
    const mid = start.clone().lerp(end, 0.5);
    mid.y = 0.25 + start.distanceTo(end) * 0.28;
    const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
    const geo = new THREE.TubeGeometry(curve, 48, 0.022, 6, false);
    geo.setDrawRange(0, 0);
    const mat = new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0.95 });
    const mesh = new THREE.Mesh(geo, mat);
    return { mesh, curve, indexCount: geo.index ? geo.index.count : 0 };
  }, [tee, flag]);

  useEffect(() => {
    progress.current = 0;
    return () => {
      lineObj.mesh.geometry.dispose();
      (lineObj.mesh.material as THREE.Material).dispose();
    };
  }, [lineObj]);

  useFrame((_, delta) => {
    if (!animate) {
      progress.current = 1;
    } else if (progress.current < 1) {
      progress.current = Math.min(1, progress.current + delta * 0.9);
    }
    const p = progress.current;
    const eased = p * p * (3 - 2 * p);
    lineObj.mesh.geometry.setDrawRange(0, Math.floor(lineObj.indexCount * eased));
    if (ball.current) {
      const pos = lineObj.curve.getPoint(eased);
      ball.current.position.copy(pos);
      ball.current.visible = p < 0.999;
    }
  });

  return (
    <>
      <primitive object={lineObj.mesh} />
      <mesh ref={ball}>
        <icosahedronGeometry args={[0.045, 1]} />
        <meshBasicMaterial color="#ffffff" />
      </mesh>
    </>
  );
}

/* ---------- Camera rig ---------- */

function CameraRig({
  home,
  selectedHole,
  markers,
  holeView,
  fov,
  controlsRef,
  controlsEnabled,
  onReady,
  reducedMotion,
}: {
  home: MapConfig['camera'];
  selectedHole: number | null;
  markers: HoleMarker[];
  holeView: HoleView | null;
  fov: number;
  controlsRef: React.RefObject<MapControlsImpl | null>;
  controlsEnabled: boolean;
  onReady?: (api: { getView: () => CameraView }) => void;
  reducedMotion?: boolean;
}) {
  const camera = useThree((s) => s.camera);
  // Read once: the home view comes from the config the page loaded with, so
  // editing it in the panel does not throw the camera around mid-edit.
  const [HOME_POS] = useState(() => new THREE.Vector3(...home.position));
  const [HOME_TARGET] = useState(() => new THREE.Vector3(...home.target));
  const goal = useMemo(
    () => ({ pos: HOME_POS.clone(), target: HOME_TARGET.clone(), active: false }),
    [HOME_POS, HOME_TARGET]
  );
  // keyframe ping-pong state (only for holes with a second keyframe)
  const loop = useMemo(
    () => ({
      armed: false,
      running: false,
      tau: 0,
      seconds: 8,
      p1: new THREE.Vector3(),
      t1: new THREE.Vector3(),
      p2: new THREE.Vector3(),
      t2: new THREE.Vector3(),
    }),
    []
  );

  // hand the page a way to read the live camera; it is only ever called from
  // an editor button, so registering after mount is soon enough
  useEffect(() => {
    if (!onReady) return;
    onReady({
      getView: () => ({
        position: camera.position.toArray() as [number, number, number],
        target: (controlsRef.current?.target.toArray() ?? [0, 0, 0]) as [number, number, number],
      }),
    });
  }, [onReady, camera, controlsRef]);

  // Arm a fly-to whenever the driving hole changes. The move itself happens in
  // useFrame, so setting it up one frame later than the render is invisible.
  //
  // The guard matters: this effect was observed re-running with none of its
  // dependencies changed, which threw the camera back to the default view
  // every time the editor re-rendered, most visibly on Save. Re-arming is only
  // ever correct when the hole being framed actually changed, so anything else
  // leaves the camera exactly where the user put it.
  const armedFor = useRef<{ hole: number | null; view: HoleView | null } | null>(null);
  useEffect(() => {
    const previous = armedFor.current;
    if (previous && previous.hole === selectedHole && previous.view === holeView) return;
    armedFor.current = { hole: selectedHole, view: holeView };

    loop.armed = false;
    loop.running = false;
    loop.tau = 0;
    if (selectedHole === null) {
      goal.pos.copy(HOME_POS);
      goal.target.copy(HOME_TARGET);
    } else if (holeView) {
      goal.pos.set(...holeView.position);
      goal.target.set(...holeView.target);
      if (holeView.position2 && holeView.target2) {
        loop.armed = true;
        loop.seconds = Math.max(0.5, holeView.animSeconds ?? 8);
        loop.p1.set(...holeView.position);
        loop.t1.set(...holeView.target);
        loop.p2.set(...holeView.position2);
        loop.t2.set(...holeView.target2);
      }
    } else {
      const m = markers.find((h) => h.hole === selectedHole);
      if (m) {
        const [x, , z] = markerToWorld(m);
        goal.target.set(x, 0, z);
        goal.pos.set(x + 0.2, 3.1, z + 2.4);
      }
    }
    goal.active = true;
    if (reducedMotion) {
      camera.position.copy(goal.pos);
      controlsRef.current?.target.copy(goal.target);
      goal.active = false;
      loop.armed = false;
    }
    // markers move while the flag gizmo is dragged; re-arming on every such
    // change would fight the drag, so only the selection drives this
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedHole, holeView, reducedMotion, goal, loop, HOME_POS, HOME_TARGET, camera, controlsRef]);

  useFrame((_, delta) => {
    // fov glides toward the active lens setting
    const cam = camera as THREE.PerspectiveCamera;
    if (Math.abs(cam.fov - fov) > 0.05) {
      cam.fov = THREE.MathUtils.lerp(cam.fov, fov, 1 - Math.pow(0.002, delta));
      cam.updateProjectionMatrix();
    }

    if (!controlsRef.current) return;
    const t = controlsRef.current.target;
    t.x = THREE.MathUtils.clamp(t.x, -MAP_WIDTH / 2 - 0.5, MAP_WIDTH / 2 + 0.5);
    t.z = THREE.MathUtils.clamp(t.z, -MAP_HEIGHT / 2 - 0.5, MAP_HEIGHT / 2 + 0.5);

    if (goal.active) {
      const k = 1 - Math.pow(0.001, delta);
      camera.position.lerp(goal.pos, k);
      controlsRef.current.target.lerp(goal.target, k);
      if (camera.position.distanceTo(goal.pos) < 0.02) {
        goal.active = false;
        if (loop.armed) loop.running = true;
      }
      return;
    }

    // slow keyframe ping-pong: 1 -> 2 -> 1, cosine-eased so it never jerks
    if (loop.running) {
      loop.tau = (loop.tau + delta / loop.seconds) % 2;
      const s = (1 - Math.cos(Math.PI * loop.tau)) / 2;
      camera.position.lerpVectors(loop.p1, loop.p2, s);
      controlsRef.current.target.lerpVectors(loop.t1, loop.t2, s);
    }
  });

  return (
    <MapControls
      ref={controlsRef}
      enabled={controlsEnabled}
      target={[HOME_TARGET.x, HOME_TARGET.y, HOME_TARGET.z]}
      enableDamping
      dampingFactor={0.08}
      minDistance={1.6}
      maxDistance={13}
      maxPolarAngle={Math.PI / 2.6}
      onStart={() => {
        // the user grabbed the camera: stop any fly-to or keyframe loop
        goal.active = false;
        loop.running = false;
        loop.armed = false;
      }}
    />
  );
}

/* ---------- Paint raster lifecycle ---------- */

// Keeps the offscreen paint canvases in step with the config. A stroke the
// brush just committed is already stamped, so replaying every stroke for it
// would be wasted work and a visible flash; that one case is skipped.
function usePaintRaster(strokes: PaintStroke[]) {
  const raster = useMemo(() => new PaintRaster(), []);
  const applied = useRef<PaintStroke[] | null>(null);

  useEffect(() => () => raster.dispose(), [raster]);

  useEffect(() => {
    const prev = applied.current;
    applied.current = strokes;
    if (
      prev &&
      strokes.length === prev.length + 1 &&
      prev.every((s, i) => s === strokes[i])
    ) {
      return;
    }
    raster.replay(strokes);
  }, [strokes, raster]);

  return raster;
}

/* ---------- Scene root ---------- */

export default function MapScene({
  config,
  home,
  editor,
  selectedHole,
  onSelectHole,
  onEditorChange,
  onMarkerDragged,
  onTeeDragged,
  onPropMoved,
  onRoutePointMoved,
  onStrokeCommit,
  onScatterCommit,
  onReady,
  reducedMotion,
  lens,
  cameraHole,
  holeView,
  controlsEnabled,
  exportMode,
  exportSettings,
  onExportChange,
}: MapSceneProps) {
  const frozen = !!reducedMotion;
  const controlsRef = useRef<MapControlsImpl | null>(null);
  // Plain ref maps (never state): ref callbacks re-fire on every render with a
  // fresh identity; writing them into state loops forever. The gizmo only
  // reads these after a click, which triggers its own render.
  const pinObjects = useRef<Record<number, THREE.Group | null>>({});
  const teeObjects = useRef<Record<number, THREE.Group | null>>({});

  const { markers, tees, terrain, trees, env, paint, scatter, props: placedProps, routes } = config;
  const raster = usePaintRaster(paint.strokes);

  const configMode = editor !== null;
  const editHole = editor?.tab === 'holes' || editor?.tab === 'view' ? editor.editHole : null;
  const editTarget: EditTarget = editor?.editTarget ?? 'flag';
  const activeHole = configMode ? (editor?.editHole ?? null) : selectedHole;
  const activeMarker = activeHole !== null ? markers.find((m) => m.hole === activeHole) : undefined;
  const activeTee = activeHole !== null ? tees.find((t) => t.hole === activeHole) : undefined;

  const editObject =
    editor?.tab === 'holes' && editHole !== null
      ? editTarget === 'flag'
        ? (pinObjects.current[editHole] ?? null)
        : (teeObjects.current[editHole] ?? null)
      : null;

  const focusPoint = activeMarker ? markerToWorld(activeMarker) : null;
  // Both brushes bind capture-phase pointerdown on the canvas and both take
  // the controls, so the open tab decides which one is live.
  const paintActive = editor?.tab === 'paint' && editor.brushEnabled;
  const scatterActive = editor?.tab === 'scatter' && editor.scatterEnabled;
  const cartsRunning = routes.some((r) => r.carts > 0);

  // The plate is a course plan, so everything that moves or decorates is
  // dropped: fog, birds, carts, the flag pins and the hole number cards. The
  // rest is on the export tab's include toggles.
  const showBirds = !exportMode;
  const showCarts = cartsRunning && !exportMode;
  const showFlags = !exportMode;
  const showCards = !exportMode;
  const showRoos = exportMode ? exportSettings.showKangaroos : true;
  const showClouds = exportMode ? exportSettings.showClouds : true;
  const showTrees = exportMode ? exportSettings.showTrees : true;
  const showProps = exportMode ? exportSettings.showProps : true;

  // yards a route points at, so an unused one can stay hidden on the public map
  const connectedYards = useMemo(() => {
    const ids = new Set<string>();
    for (const r of routes) if (r.yardId) ids.add(r.yardId);
    return ids;
  }, [routes]);

  // trees in the outer band follow the hills rather than floating on y = 0
  const groundHeight = useCallback(
    (x: number, z: number) => Math.max(0, hillHeight(x, z, terrain.elevation)),
    [terrain.elevation]
  );

  return (
    <>
      <SkyAndLights env={exportMode ? { ...env, fogDensity: 0 } : env} />

      <PaintedGround raster={raster} style={paint.style} order={paint.order} env={env} />
      <Surroundings />
      <Hills terrain={terrain} />
      {showTrees && <ScatterLayer strokes={scatter.strokes} trees={trees} groundHeight={groundHeight} />}
      {showClouds && <Clouds frozen={frozen} />}
      {showBirds && (
        <group>
          {[0, 1, 2, 3, 4].map((i) => (
            <Bird key={i} offset={i} frozen={frozen} />
          ))}
        </group>
      )}
      {showRoos && <Kangaroos frozen={frozen} />}

      <PropsLayer
        props={showProps ? placedProps : EMPTY_PROPS}
        connectedYards={connectedYards}
        editor={editor}
        controlsRef={controlsRef}
        onEditorChange={onEditorChange}
        onPropMoved={onPropMoved}
      />

      {showCarts && <Carts routes={routes} props={placedProps} frozen={frozen} />}

      {editor?.tab === 'routes' && (
        <RouteEditor
          routes={routes}
          props={placedProps}
          editor={editor}
          controlsRef={controlsRef}
          onEditorChange={onEditorChange}
          onRoutePointMoved={onRoutePointMoved}
        />
      )}

      {/* flags mark the greens (visual only), and the plate prints labels
          instead of them */}
      {showFlags && markers.map((m) => (
        <FlagPin
          key={m.hole}
          hole={m.hole}
          position={markerToWorld(m)}
          active={activeHole === m.hole}
          registerObject={(hole, obj) => {
            pinObjects.current[hole] = obj;
          }}
        />
      ))}

      {/* the clickable hole numbers live at the tees; the plate prints its own */}
      {showCards && tees.map((t) => (
        <TeeSite
          key={t.hole}
          hole={t.hole}
          position={markerToWorld(t)}
          active={!configMode && selectedHole === t.hole}
          editing={configMode && editor?.editHole === t.hole}
          onClick={() => {
            if (configMode) {
              onEditorChange({
                editHole: editor?.editHole === t.hole ? null : t.hole,
                editTarget: 'flag',
              });
            } else {
              onSelectHole(selectedHole === t.hole ? null : t.hole);
            }
          }}
          registerObject={(hole, obj) => {
            teeObjects.current[hole] = obj;
          }}
        />
      ))}

      {/* ball flight from tee to green while a hole is open or edited */}
      {!exportMode && activeHole !== null && activeMarker && activeTee && (
        <FlightLine
          key={`${activeHole}-${activeTee.u.toFixed(4)}-${activeTee.v.toFixed(4)}-${activeMarker.u.toFixed(4)}-${activeMarker.v.toFixed(4)}`}
          tee={markerToWorld(activeTee)}
          flag={markerToWorld(activeMarker)}
          animate={!configMode && !frozen}
        />
      )}

      {paintActive && editor && (
        <PaintBrush
          active
          layer={editor.paintLayer}
          radius={editor.brushRadius}
          hardness={editor.brushHardness}
          erase={editor.brushErase}
          raster={raster}
          controlsRef={controlsRef}
          onStrokeCommit={onStrokeCommit}
        />
      )}

      {scatterActive && editor && (
        <ScatterBrush
          active
          species={editor.scatterSpecies}
          radius={editor.scatterRadius}
          density={editor.scatterDensity}
          size={editor.scatterSize}
          sizeJitter={editor.scatterJitter}
          erase={editor.scatterErase}
          controlsRef={controlsRef}
          onStrokeCommit={onScatterCommit}
        />
      )}

      {editObject && editHole !== null && (
        <TransformControls
          object={editObject}
          mode="translate"
          showY={false}
          size={0.65}
          onMouseDown={() => {
            if (controlsRef.current) controlsRef.current.enabled = false;
          }}
          onMouseUp={() => {
            if (controlsRef.current) controlsRef.current.enabled = true;
            editObject.position.y = 0;
            const { u, v } = worldToMarker(editObject.position.x, editObject.position.z);
            // clamp here rather than letting the save endpoint do it, so the
            // marker on screen is the marker that gets stored
            const cu = THREE.MathUtils.clamp(u, 0, 1);
            const cv = THREE.MathUtils.clamp(v, 0, 1);
            if (editTarget === 'flag') onMarkerDragged(editHole, cu, cv);
            else onTeeDragged(editHole, cu, cv);
          }}
          onObjectChange={() => {
            editObject.position.y = 0;
          }}
        />
      )}

      {exportMode && (
        <ExportFrame settings={exportSettings} onSettingsChange={onExportChange} controlsRef={controlsRef} />
      )}

      {!exportMode && (
        <PostEffects lens={lens} env={env} focusPoint={focusPoint} controlsRef={controlsRef} />
      )}

      <CameraRig
        home={home}
        selectedHole={cameraHole}
        markers={markers}
        holeView={holeView}
        fov={lens.fov}
        controlsRef={controlsRef}
        controlsEnabled={controlsEnabled}
        onReady={onReady}
        reducedMotion={reducedMotion}
      />
    </>
  );
}

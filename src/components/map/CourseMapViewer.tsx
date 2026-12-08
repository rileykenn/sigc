'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { AnimatePresence, MotionConfig, useReducedMotion } from 'framer-motion';
import { toast } from 'sonner';
import { ArrowLeft, Lock, Settings2 } from 'lucide-react';
import MapScene, { type CameraView } from './MapScene';
import ConfigPanel from './ui/ConfigPanel';
import HolePanel from './ui/HolePanel';
import { Button } from './ui/controls';
import { PROP_LABELS } from './props/PropModel';
import { downloadPlate, renderPlate, type PlateMeta } from './export/renderPlate';
import { DEFAULT_EDITOR_STATE, type EditorState, type ExportSettings } from './ui/configTypes';
import {
  worldToMarker,
  type CartRoute,
  type HoleView,
  type LensConfig,
  type MapConfig,
  type PaintLayer,
  type PaintStroke,
  type PaintStyle,
  type ScatterStroke,
  type PropKind,
  type PropPlacement,
  type EnvConfig,
  type TerrainConfig,
  type TreeConfig,
} from '@/data/holeMarkers';
import type { HoleRow } from '@/lib/types';

// Editing the map needs a CMS admin account (public.admin_users). The save
// route and the map_config table check the same thing; this only decides
// whether to open the panel or ask the visitor to sign in.
async function checkIsAdmin(): Promise<boolean> {
  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return false;
    const { data, error } = await supabase.rpc('is_admin');
    return !error && data === true;
  } catch {
    return false;
  }
}

function newId(kind: string) {
  return `${kind}-${Math.random().toString(36).slice(2, 7)}`;
}

const clamp01 = (n: number) => Math.min(0.98, Math.max(0.02, n));

// Sits inside the Suspense boundary, so it only mounts once every texture the
// scene asked for has loaded. It then waits two drawn frames, because the
// first one is where the forest instances and the shadow map are built and the
// canvas is still empty while that happens.
function SceneReady({ onReady }: { onReady: () => void }) {
  const frames = useRef(0);
  const done = useRef(false);

  const finish = useCallback(() => {
    if (done.current) return;
    done.current = true;
    onReady();
  }, [onReady]);

  useFrame(() => {
    if (done.current) return;
    frames.current += 1;
    if (frames.current >= 2) finish();
  });

  // A background tab gets no animation frames, so the frame counter above can
  // sit at zero indefinitely. Everything has loaded by the time this mounts,
  // so reveal the scene anyway rather than leave the cover stuck.
  useEffect(() => {
    const id = window.setTimeout(finish, 4000);
    return () => window.clearTimeout(id);
  }, [finish]);

  return null;
}

// Covers the canvas until the scene has drawn. It fades with a plain CSS
// transition rather than an animated exit: animation frames stop in a
// background tab, and a frame-driven fade out can freeze half way and leave
// the cover sitting over a scene that is actually ready.
// Hands the renderer and the scene out of the canvas so the plate export can
// draw the same scene through its own camera. Both are stable for the life of
// the canvas, so this reports once.
function RendererBridge({ onReady }: { onReady: (api: { gl: THREE.WebGLRenderer; scene: THREE.Scene }) => void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);

  useEffect(() => {
    onReady({ gl, scene });
  }, [gl, scene, onReady]);

  return null;
}

function LoadingOverlay({ done }: { done: boolean }) {
  const [dots, setDots] = useState(1);

  useEffect(() => {
    if (done) return;
    const id = window.setInterval(() => setDots((d) => (d % 3) + 1), 420);
    return () => window.clearInterval(id);
  }, [done]);

  return (
    <div
      aria-hidden={done}
      className={`pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-navy-950 transition-opacity duration-500 ${
        done ? 'opacity-0' : 'opacity-100'
      }`}
      style={done ? { visibility: 'hidden' } : undefined}
    >
      <p className="font-display text-2xl text-sand-50" role="status">
        Loading the course
        <span className="inline-block w-6 text-left" aria-hidden>
          {'.'.repeat(dots)}
        </span>
      </p>
    </div>
  );
}

export default function CourseMapViewer({ initialConfig, holes }: { initialConfig: MapConfig; holes: HoleRow[] }) {
  const [config, setConfig] = useState<MapConfig>(initialConfig);
  const [savedSnapshot, setSavedSnapshot] = useState<string>(() => JSON.stringify(initialConfig));
  const [editor, setEditor] = useState<EditorState>(DEFAULT_EDITOR_STATE);
  const [selectedHole, setSelectedHole] = useState<number | null>(null);
  const [configOpen, setConfigOpen] = useState(false);
  const [configUnlocked, setConfigUnlocked] = useState(false);
  const [askPassword, setAskPassword] = useState(false);
  const [checkingAccess, setCheckingAccess] = useState(false);
  useEffect(() => {
    checkIsAdmin().then(setConfigUnlocked);
  }, []);
  const [previewing, setPreviewing] = useState(false);
  const [draftCamera, setDraftCamera] = useState<CameraView | null>(null);
  const [saving, setSaving] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const reducedMotion = useReducedMotion();
  const viewApi = useRef<{ getView: () => CameraView } | null>(null);
  const configButtonRef = useRef<HTMLButtonElement>(null);
  const exportApi = useRef<{ gl: THREE.WebGLRenderer; scene: THREE.Scene } | null>(null);
  // The plate render is a one shot async job, so it reads the live config and
  // editor through refs rather than closing over a render's values.
  const configRef = useRef(config);
  const editorRef = useRef(editor);
  useEffect(() => {
    configRef.current = config;
  }, [config]);
  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  // Closing the password dialog returns focus to the button that opened it,
  // rather than dropping it on the document body.
  const closePassword = useCallback(() => {
    setAskPassword(false);
    configButtonRef.current?.focus();
  }, []);

  const configMode = configOpen;
  const dirty = JSON.stringify(config) !== savedSnapshot;

  // The open hole's card shows the hole guide as saved at /admin/course. A
  // marker with no hole of that number in the guide flies there without one.
  const selectedHoleData = selectedHole === null ? undefined : holes.find((h) => h.number === selectedHole);

  const contextHole = configMode ? editor.editHole : selectedHole;
  const contextLens: LensConfig =
    contextHole !== null ? (config.holeViews[String(contextHole)]?.lens ?? config.lens) : config.lens;

  const patchEditor = useCallback((patch: Partial<EditorState>) => {
    setEditor((prev) => {
      const next = { ...prev, ...patch };
      // A preview belongs to one hole. Leaving it armed after the selection
      // moves on would keep flying the camera around a hole that is no longer
      // being edited, with no visible control to switch it off.
      if (next.editHole !== prev.editHole) setPreviewing(false);
      return next;
    });
  }, []);

  /* ---------- camera and lens ---------- */

  const updateLens = (patch: Partial<LensConfig>) => {
    if (configMode && editor.editHole !== null) {
      const key = String(editor.editHole);
      setConfig((prev) => {
        const view = viewApi.current?.getView() ?? {
          position: prev.camera.position,
          target: prev.camera.target,
        };
        const base: HoleView = prev.holeViews[key] ?? { ...view, lens: { ...prev.lens } };
        return {
          ...prev,
          holeViews: { ...prev.holeViews, [key]: { ...base, lens: { ...base.lens, ...patch } } },
        };
      });
    } else {
      setConfig((prev) => ({ ...prev, lens: { ...prev.lens, ...patch } }));
    }
  };

  const captureCamera = () => {
    if (!viewApi.current) return;
    const view = viewApi.current.getView();
    setDraftCamera(view);
    setConfig((prev) => ({ ...prev, camera: { position: view.position, target: view.target } }));
    toast.success('Default camera view captured. Save the config to keep it.');
  };

  const setKeyframe = (k: 1 | 2) => {
    if (editor.editHole === null || !viewApi.current) return;
    const view = viewApi.current.getView();
    const key = String(editor.editHole);
    setConfig((prev) => {
      const base: HoleView =
        prev.holeViews[key] ?? { position: view.position, target: view.target, lens: { ...prev.lens } };
      const next: HoleView =
        k === 1
          ? { ...base, position: view.position, target: view.target }
          : { ...base, position2: view.position, target2: view.target, animSeconds: base.animSeconds ?? 8 };
      return { ...prev, holeViews: { ...prev.holeViews, [key]: next } };
    });
    toast.success(`Keyframe ${k} set for hole ${editor.editHole}. Save the config to keep it.`);
  };

  const setAnimSeconds = (v: number) => {
    if (editor.editHole === null) return;
    const key = String(editor.editHole);
    setConfig((prev) => {
      const base = prev.holeViews[key];
      if (!base) return prev;
      return { ...prev, holeViews: { ...prev.holeViews, [key]: { ...base, animSeconds: v } } };
    });
  };

  const clearHoleView = () => {
    if (editor.editHole === null) return;
    const key = String(editor.editHole);
    setConfig((prev) => {
      const holeViews = { ...prev.holeViews };
      delete holeViews[key];
      return { ...prev, holeViews };
    });
    setPreviewing(false);
    toast.success(`Hole ${editor.editHole} view cleared; it will use the automatic framing.`);
  };

  /* ---------- markers and tees ---------- */

  const markerDragged = useCallback((hole: number, u: number, v: number) => {
    setConfig((prev) => ({
      ...prev,
      markers: prev.markers.map((m) => (m.hole === hole ? { ...m, u, v } : m)),
    }));
  }, []);

  const teeDragged = useCallback((hole: number, u: number, v: number) => {
    setConfig((prev) => ({
      ...prev,
      tees: prev.tees.map((t) => (t.hole === hole ? { ...t, u, v } : t)),
    }));
  }, []);

  /* ---------- paint ---------- */

  const strokeCommit = useCallback((stroke: PaintStroke) => {
    setConfig((prev) => ({ ...prev, paint: { ...prev.paint, strokes: [...prev.paint.strokes, stroke] } }));
  }, []);

  const undoStroke = () => {
    setConfig((prev) => {
      if (prev.paint.strokes.length === 0) return prev;
      return { ...prev, paint: { ...prev.paint, strokes: prev.paint.strokes.slice(0, -1) } };
    });
  };

  // the panel already confirms before calling this
  const clearPaint = () => {
    if (config.paint.strokes.length === 0) return;
    setConfig((prev) => ({ ...prev, paint: { ...prev.paint, strokes: [] } }));
    toast.success('All paint cleared.');
  };

  const paintOrderChange = useCallback((order: PaintLayer[]) => {
    setConfig((prev) => ({ ...prev, paint: { ...prev.paint, order } }));
  }, []);

  /* ---------- scattered models ---------- */

  // The stroke arrives without a seed: the viewer stamps one so the planting
  // is random the first time and identical on every reload after that.
  const scatterCommit = useCallback((stroke: Omit<ScatterStroke, 'seed'>) => {
    const seed = Math.floor(Math.random() * 2147483647);
    setConfig((prev) => ({
      ...prev,
      scatter: { ...prev.scatter, strokes: [...prev.scatter.strokes, { ...stroke, seed }] },
    }));
  }, []);

  const undoScatter = () => {
    setConfig((prev) => {
      if (prev.scatter.strokes.length === 0) return prev;
      return { ...prev, scatter: { ...prev.scatter, strokes: prev.scatter.strokes.slice(0, -1) } };
    });
  };

  // the panel already confirms before calling this
  const clearScatter = () => {
    if (config.scatter.strokes.length === 0) return;
    setConfig((prev) => ({ ...prev, scatter: { ...prev.scatter, strokes: [] } }));
    toast.success('All planted models cleared.');
  };

  /* ---------- plate export ---------- */

  const exportChange = useCallback((patch: Partial<ExportSettings>) => {
    setEditor((prev) => ({ ...prev, exportSettings: { ...prev.exportSettings, ...patch } }));
  }, []);

  const takePlate = useCallback(async () => {
    const api = exportApi.current;
    if (!api) {
      toast.error('The map is still loading.');
      return;
    }
    setEditor((prev) => ({ ...prev, exporting: true }));
    try {
      const blob = await renderPlate({
        gl: api.gl,
        scene: api.scene,
        settings: editorRef.current.exportSettings,
        markers: configRef.current.markers,
        tees: configRef.current.tees,
        props: configRef.current.props,
        onMeta: (m: PlateMeta) => {
          if (m.clamped) {
            toast.warning(`Rendered at ${m.width} by ${m.height}. This card tops out at ${m.maxTextureSize} pixels.`);
          }
        },
      });
      downloadPlate(blob, 'sussex-inlet-course-plate.png');
      toast.success('Course plate saved.');
    } catch {
      toast.error('Could not render the course plate.');
    } finally {
      setEditor((prev) => ({ ...prev, exporting: false }));
    }
  }, []);

  const paintStyleChange = (patch: Partial<PaintStyle>) => {
    setConfig((prev) => ({ ...prev, paint: { ...prev.paint, style: { ...prev.paint.style, ...patch } } }));
  };

  /* ---------- props ---------- */

  // where a newly added object should land: whatever the camera is looking at
  const targetMarker = () => {
    const target = viewApi.current?.getView().target ?? config.camera.target;
    const { u, v } = worldToMarker(target[0], target[2]);
    return { u: clamp01(u), v: clamp01(v) };
  };

  const addProp = (kind: PropKind) => {
    const { u, v } = targetMarker();
    const prop: PropPlacement = { id: newId(kind), kind, u, v, rotation: 0, scale: 1 };
    setConfig((prev) => ({ ...prev, props: [...prev.props, prop] }));
    patchEditor({ tab: 'props', selectedProp: prop.id, propMode: 'translate' });
    toast.success(`${PROP_LABELS[kind]} added. Drag the arrows to place it.`);
  };

  const removeProp = (id: string) => {
    setConfig((prev) => ({ ...prev, props: prev.props.filter((p) => p.id !== id) }));
    setEditor((prev) => (prev.selectedProp === id ? { ...prev, selectedProp: null } : prev));
  };

  const propChange = useCallback(
    (id: string, patch: Partial<Omit<PropPlacement, 'id' | 'kind'>>) => {
      setConfig((prev) => ({
        ...prev,
        props: prev.props.map((p) => (p.id === id ? { ...p, ...patch } : p)),
      }));
    },
    []
  );

  /* ---------- routes ---------- */

  const addRoute = () => {
    const { u, v } = targetMarker();
    const half = 0.5 / 19.2; // half a world unit in u
    const route: CartRoute = {
      id: newId('route'),
      points: [
        { u: clamp01(u - half), v },
        { u: clamp01(u + half), v },
      ],
      closed: false,
      carts: 1,
      speed: 0.6,
      yardId: null,
      chargeSeconds: 8,
    };
    setConfig((prev) => ({ ...prev, routes: [...prev.routes, route] }));
    patchEditor({ tab: 'routes', selectedRoute: route.id, selectedPoint: 0 });
    toast.success('Route added. Drag its points to shape the path.');
  };

  const removeRoute = (id: string) => {
    setConfig((prev) => ({ ...prev, routes: prev.routes.filter((r) => r.id !== id) }));
    setEditor((prev) =>
      prev.selectedRoute === id ? { ...prev, selectedRoute: null, selectedPoint: null } : prev
    );
  };

  const routeChange = (id: string, patch: Partial<Omit<CartRoute, 'id' | 'points'>>) => {
    setConfig((prev) => ({
      ...prev,
      routes: prev.routes.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));
  };

  // The fifth argument carries the bridge a dragged point snapped to, or null
  // to clear one. Both halves are always written: the save endpoint only keeps
  // a binding when the id and the end are both present.
  const routePointMoved = useCallback(
    (
      routeId: string,
      index: number,
      u: number,
      v: number,
      bridge: { id: string; end: 0 | 1 } | null
    ) => {
      setConfig((prev) => ({
        ...prev,
        routes: prev.routes.map((r) =>
          r.id === routeId
            ? {
                ...r,
                points: r.points.map((p, i) =>
                  i === index
                    ? { u, v, bridgeId: bridge ? bridge.id : null, bridgeEnd: bridge ? bridge.end : null }
                    : p
                ),
              }
            : r
        ),
      }));
    },
    []
  );

  const addPoint = () => {
    const route = config.routes.find((r) => r.id === editor.selectedRoute);
    if (!route) return;
    const at = editor.selectedPoint ?? route.points.length - 1;
    const current = route.points[at];
    const next = route.points[at + 1];
    let inserted: { u: number; v: number };
    if (next) {
      inserted = { u: (current.u + next.u) / 2, v: (current.v + next.v) / 2 };
    } else {
      // extend past the end, following the direction of the last segment
      const prevPoint = route.points[at - 1] ?? { u: current.u - 0.03, v: current.v };
      const du = current.u - prevPoint.u;
      const dv = current.v - prevPoint.v;
      const len = Math.hypot(du * 19.2, dv * 10.8) || 1;
      inserted = {
        u: clamp01(current.u + (du / len) * 0.6),
        v: clamp01(current.v + (dv / len) * 0.6),
      };
    }
    const points = [...route.points];
    points.splice(at + 1, 0, inserted);
    setConfig((prev) => ({
      ...prev,
      routes: prev.routes.map((r) => (r.id === route.id ? { ...r, points } : r)),
    }));
    patchEditor({ selectedPoint: at + 1 });
  };

  const removePoint = () => {
    const route = config.routes.find((r) => r.id === editor.selectedRoute);
    if (!route || editor.selectedPoint === null || route.points.length <= 2) return;
    const at = editor.selectedPoint;
    setConfig((prev) => ({
      ...prev,
      routes: prev.routes.map((r) =>
        r.id === route.id ? { ...r, points: r.points.filter((_, i) => i !== at) } : r
      ),
    }));
    patchEditor({ selectedPoint: Math.max(0, at - 1) });
  };

  /* ---------- look ---------- */

  const terrainChange = (patch: Partial<TerrainConfig>) =>
    setConfig((prev) => ({ ...prev, terrain: { ...prev.terrain, ...patch } }));
  const treesChange = (patch: Partial<TreeConfig>) =>
    setConfig((prev) => ({ ...prev, trees: { ...prev.trees, ...patch } }));
  const envChange = (patch: Partial<EnvConfig>) =>
    setConfig((prev) => ({ ...prev, env: { ...prev.env, ...patch } }));

  /* ---------- save ---------- */

  const saveConfig = async () => {
    setSaving(true);
    const snapshot = JSON.stringify(config);
    try {
      const res = await fetch('/api/map-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: snapshot,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error ?? `Save failed (${res.status})`);
      }
      setSavedSnapshot(snapshot);
      toast.success('Map saved. Visitors will see it on their next visit.');
    } catch (err) {
      toast.error('Could not save the map.', { description: err instanceof Error ? err.message : undefined });
    } finally {
      setSaving(false);
    }
  };

  const closeConfig = () => {
    setConfigOpen(false);
    setPreviewing(false);
    setEditor(DEFAULT_EDITOR_STATE);
  };

  const holeViewForEdit = editor.editHole !== null ? (config.holeViews[String(editor.editHole)] ?? null) : null;
  const sceneEditor = configMode ? editor : null;

  return (
    <MotionConfig reducedMotion="user">
    <div className="flex min-h-[100dvh] flex-col bg-navy-950 text-sand-50">
      <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-sand-50/15 px-4 sm:px-6">
        <Link
          href="/course"
          className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium text-sand-50 transition hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-300"
        >
          <ArrowLeft size={18} strokeWidth={1.5} aria-hidden />
          Back to course
        </Link>
        <p className="font-display text-xl font-semibold">Course map</p>
        <Button
          buttonRef={configButtonRef}
          disabled={checkingAccess}
          variant={configOpen ? 'accent' : 'onDark'}
          size="sm"
          icon={configUnlocked ? <Settings2 size={14} strokeWidth={1.5} /> : <Lock size={13} strokeWidth={1.5} />}
          onClick={() => {
            if (configOpen) {
              closeConfig();
            } else if (configUnlocked) {
              setConfigOpen(true);
              setEditor(DEFAULT_EDITOR_STATE);
            } else {
              // The visitor may have signed in in another tab since the page loaded.
              setCheckingAccess(true);
              checkIsAdmin()
                .then((ok) => {
                  setConfigUnlocked(ok);
                  if (ok) {
                    setConfigOpen(true);
                    setEditor(DEFAULT_EDITOR_STATE);
                  } else {
                    setAskPassword(true);
                  }
                })
                .finally(() => setCheckingAccess(false));
            }
          }}
        >
          Config
        </Button>
      </header>

      <div className="relative min-h-[420px] flex-1">
        <div
          className="absolute inset-0 touch-none"
          onClick={() => {
            // clicking anywhere outside the card (tees stop propagation)
            // closes it and flies the camera back to the default view
            if (!configMode && selectedHole !== null) setSelectedHole(null);
          }}
        >
          <Canvas shadows camera={{ position: config.camera.position, fov: config.lens.fov }} dpr={[1, 2]}>
            <Suspense fallback={null}>
              <SceneReady onReady={() => setSceneReady(true)} />
              <RendererBridge onReady={(api) => { exportApi.current = api; }} />
              <MapScene
                config={config}
                home={initialConfig.camera}
                editor={sceneEditor}
                selectedHole={selectedHole}
                onSelectHole={setSelectedHole}
                onEditorChange={patchEditor}
                onMarkerDragged={markerDragged}
                onTeeDragged={teeDragged}
                onPropMoved={propChange}
                onRoutePointMoved={routePointMoved}
                onStrokeCommit={strokeCommit}
                onScatterCommit={scatterCommit}
                onReady={(api) => {
                  viewApi.current = api;
                }}
                reducedMotion={!!reducedMotion}
                lens={contextLens}
                controlsEnabled={configMode}
                exportMode={configMode && editor.tab === 'export'}
                exportSettings={editor.exportSettings}
                onExportChange={exportChange}
                cameraHole={configMode ? (previewing ? editor.editHole : null) : selectedHole}
                holeView={
                  configMode
                    ? previewing
                      ? holeViewForEdit
                      : null
                    : selectedHole !== null
                      ? (config.holeViews[String(selectedHole)] ?? null)
                      : null
                }
              />
            </Suspense>
          </Canvas>
        </div>

        <LoadingOverlay done={sceneReady} />

        <div className="pointer-events-none absolute inset-0 z-20">
          <AnimatePresence>
            {!configMode && selectedHoleData && (
              <HolePanel key="hole-panel" hole={selectedHoleData} onClose={() => setSelectedHole(null)} />
            )}
          </AnimatePresence>

          <AnimatePresence>
            {configOpen && (
              <ConfigPanel
                key="config-panel"
                state={editor}
                onState={patchEditor}
                config={config}
                dirty={dirty}
                lens={contextLens}
                onLensChange={updateLens}
                holeView={holeViewForEdit}
                draftCamera={draftCamera}
                onSetKeyframe={setKeyframe}
                onCaptureCamera={captureCamera}
                onClearHoleView={clearHoleView}
                onAnimSeconds={setAnimSeconds}
                previewing={previewing}
                onTogglePreview={() => setPreviewing((v) => !v)}
                strokeCount={config.paint.strokes.length}
                onUndoStroke={undoStroke}
                onClearPaint={clearPaint}
                onPaintStyleChange={paintStyleChange}
                onPaintOrderChange={paintOrderChange}
                onExportChange={exportChange}
                onTakePlate={takePlate}
                exportBusy={editor.exporting}
                scatterStrokeCount={config.scatter.strokes.length}
                onUndoScatter={undoScatter}
                onClearScatter={clearScatter}
                onAddProp={addProp}
                onRemoveProp={removeProp}
                onPropChange={propChange}
                onAddRoute={addRoute}
                onRemoveRoute={removeRoute}
                onRouteChange={routeChange}
                onAddPoint={addPoint}
                onRemovePoint={removePoint}
                onTerrainChange={terrainChange}
                onTreesChange={treesChange}
                onEnvChange={envChange}
                onSave={saveConfig}
                saving={saving}
                onClose={closeConfig}
              />
            )}
          </AnimatePresence>

          {!configMode && selectedHole === null && (
            <p className="absolute bottom-3 left-1/2 -translate-x-1/2 border border-sand-50/20 bg-navy-950/80 px-3 py-2 text-xs font-medium text-sand-50">
              Tap a numbered tee to fly to a hole
            </p>
          )}

          {askPassword && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="config-password-title"
              className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-navy-950/50"
              onClick={closePassword}
              // Escape has to close it: the dialog covers the whole map and the
              // only other way out is finding the Cancel button.
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  closePassword();
                }
              }}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-[300px] border border-navy-950/15 bg-sand-50 p-5"
              >
                <p id="config-password-title" className="flex items-center gap-2 font-display text-lg font-semibold text-navy-950">
                  <Lock size={15} strokeWidth={1.5} aria-hidden /> Config editor
                </p>
                <p className="mt-2 text-sm text-navy-950">
                  Sign in with your club admin account to edit the course map.
                </p>
                <div className="mt-4 flex gap-2">
                  <Button variant="secondary" size="md" className="flex-1" onClick={closePassword}>
                    Cancel
                  </Button>
                  <Link
                    href="/login?next=/map"
                    autoFocus
                    className="inline-flex min-h-11 flex-1 items-center justify-center bg-navy-950 px-4 text-sm font-medium text-sand-50 hover:bg-navy-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-950"
                  >
                    Sign in
                  </Link>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Accessible fallback: plain hole list mirrors the map hotspots */}
      <nav aria-label="Holes" className="shrink-0 border-t border-sand-50/15 px-4 py-3 sm:px-6">
        <ul className="flex flex-wrap gap-2">
          {config.markers.map((m) => (
            <li key={m.hole}>
              <button
                onClick={() => setSelectedHole(m.hole)}
                disabled={configMode}
                aria-pressed={!configMode && selectedHole === m.hole}
                title={configMode ? 'Close the config editor to open a hole' : undefined}
                className={`flex h-11 w-11 items-center justify-center rounded-none border text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-300 disabled:cursor-not-allowed disabled:border-sand-50/10 disabled:text-sand-50/25 ${
                  !configMode && selectedHole === m.hole
                    ? 'border-gold-300 bg-gold-400 text-navy-950'
                    : 'cursor-pointer border-sand-50/30 text-sand-50 hover:border-sand-50/70'
                }`}
              >
                {m.hole}
              </button>
            </li>
          ))}
        </ul>
      </nav>
    </div>
    </MotionConfig>
  );
}

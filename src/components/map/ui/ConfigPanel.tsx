'use client';

// The map config editor: a 300px paper panel with eight tabs (View, Holes,
// Paint, Scatter, Props, Routes, Look, Export). It owns no state; everything
// flows through ConfigPanelProps so the page controller can keep a single
// draft config.

import { useEffect, useRef, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Download,
  Play,
  Plus,
  RotateCcw,
  Save,
  Settings2,
  Square,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  TREE_SPECIES,
  type CartRoute,
  type PaintLayer,
  type PropKind,
  type PropPlacement,
  type TreeSpecies,
} from '@/data/holeMarkers';
import {
  DEFAULT_EXPORT,
  type ConfigPanelProps,
  type ConfigTab,
  type EditTarget,
  type ExportSettings,
  type PropGizmoMode,
} from './configTypes';
import { Button, ColorField, Field, Section, SegmentedControl, Slider, Toggle } from './controls';

// The three props the export tab needs. They are not on ConfigPanelProps yet:
// the integrator adds them to that contract, and this local type keeps the
// panel type safe until he does. It can be deleted the moment they land, with
// PanelProps below collapsing back to ConfigPanelProps.
type ExportProps = {
  onExportChange: (patch: Partial<ExportSettings>) => void;
  onTakePlate: () => void;
  exportBusy: boolean;
};

type PanelProps = ConfigPanelProps & ExportProps;

const TABS: { value: ConfigTab; label: string }[] = [
  { value: 'view', label: 'View' },
  { value: 'holes', label: 'Holes' },
  { value: 'paint', label: 'Paint' },
  { value: 'scatter', label: 'Scatter' },
  { value: 'props', label: 'Props' },
  { value: 'routes', label: 'Routes' },
  { value: 'look', label: 'Look' },
  { value: 'export', label: 'Export' },
];

// Swatch colours for the layer stack, sampled from the illustration.
const LAYER_SWATCH: Record<PaintLayer, string> = {
  water: '#3f9c86',
  green: '#b4c46a',
  fairway: '#a8be5a',
  sand: '#e2bd94',
  grass: '#6c8f3a',
  bush: '#2f4a22',
};

const LAYER_NAME: Record<PaintLayer, string> = {
  water: 'Water',
  green: 'Green',
  fairway: 'Fairway',
  sand: 'Sand',
  grass: 'Grass',
  bush: 'Bush',
};

// Swatch colours for the scatter brush species.
const SPECIES_SWATCH: Record<TreeSpecies, string> = {
  gum: '#6f9a72',
  bush: '#549a44',
  conifer: '#3a6d33',
  shrub: '#5b8f43',
};

const SPECIES_NAME: Record<TreeSpecies, string> = {
  gum: 'Gum',
  bush: 'Bush',
  conifer: 'Conifer',
  shrub: 'Shrub',
};

const EDIT_TARGETS: { value: EditTarget; label: string }[] = [
  { value: 'flag', label: 'Move flag' },
  { value: 'tee', label: 'Move tee' },
];

const PROP_MODES: { value: PropGizmoMode; label: string }[] = [
  { value: 'translate', label: 'Move' },
  { value: 'rotate', label: 'Rotate' },
];

const PROP_LABEL: Record<PropKind, string> = {
  clubhouse: 'Clubhouse',
  bridge: 'Bridge',
  cartYard: 'Cart yard',
  practiceGreen: 'Practice green',
};

// Swatch colours for the prop list, sampled from each model: the clubhouse
// roof, the bridge planks, the cart yard paving and the putting surface.
const PROP_SWATCH: Record<PropKind, string> = {
  clubhouse: '#0f2240',
  bridge: '#b98a5a',
  cartYard: '#b9b1a4',
  practiceGreen: '#93cb52',
};

const RAD_TO_DEG = 180 / Math.PI;
const DEG_TO_RAD = Math.PI / 180;

// Seconds a cart sits in its bay, used when a route predates the setting.
const DEFAULT_CHARGE_SECONDS = 8;

const degrees = (v: number) => `${Math.round(v)}°`;
const seconds = (v: number) => `${Math.round(v)}s`;
const perSquareUnit = (v: number) => `${v.toFixed(1)} per sq unit`;
const worldUnits = (v: number) => `${v.toFixed(1)} units`;
const percentOfHeight = (v: number) => `${(v * 100).toFixed(1)}% of height`;

/* ---------- Export plate framing ---------- */

type AspectKey = '16:9' | '4:3' | '1:1' | '3:2';
type PixelKey = '2000' | '4000' | '8000';

const ASPECT_RATIO: Record<AspectKey, number> = {
  '16:9': 16 / 9,
  '4:3': 4 / 3,
  '1:1': 1,
  '3:2': 3 / 2,
};

const ASPECT_OPTIONS: { value: AspectKey; label: string }[] = [
  { value: '16:9', label: '16:9' },
  { value: '4:3', label: '4:3' },
  { value: '1:1', label: '1:1' },
  { value: '3:2', label: '3:2' },
];

const PIXEL_OPTIONS: { value: PixelKey; label: string }[] = [
  { value: '2000', label: '2000' },
  { value: '4000', label: '4000' },
  { value: '8000', label: '8000' },
];

// The stored settings are plain numbers, so the segmented controls match on
// the nearest option rather than on equality: 16/9 never round trips exactly,
// and a config written by hand may hold anything at all.
function nearestOption<T extends string>(options: { value: T }[], toNumber: (value: T) => number, target: number) {
  let best = options[0].value;
  let bestGap = Math.abs(toNumber(best) - target);
  for (const opt of options) {
    const gap = Math.abs(toNumber(opt.value) - target);
    if (gap < bestGap) {
      best = opt.value;
      bestGap = gap;
    }
  }
  return best;
}

// The long edge is whichever of the two the aspect makes longer.
function outputSize(pixels: number, aspect: number): [number, number] {
  return aspect >= 1 ? [pixels, Math.round(pixels / aspect)] : [Math.round(pixels * aspect), pixels];
}

// Folds a stored rotation onto the slider's own range, so a crop turned past
// half a turn still shows the angle the slider can actually reach.
function wrapDegrees(radians: number) {
  return Math.round((((radians * RAD_TO_DEG + 180) % 360) + 360) % 360) - 180;
}

// Prop ids read "cartYard-a1b2c". The tail alone tells two yards apart and
// fits a 300px panel, so the picker shows that rather than the whole id.
const shortId = (id: string) => id.slice(id.lastIndexOf('-') + 1) || id;

// A square swatch above its name. The swatch is capped at 64px so the two by
// two species grid does not eat the whole panel at 300px wide.
const SWATCH_BUTTON =
  'cursor-pointer rounded-none border-2 p-1 text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-950';

const LIST_ROW =
  'flex min-h-9 w-full min-w-0 cursor-pointer items-center gap-2 rounded-none border-l-2 px-2 text-left text-xs transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-navy-950';

function Hint({ children }: { children: ReactNode }) {
  return <p className="text-xs leading-snug text-navy-950/60">{children}</p>;
}

function EmptyState({ children }: { children: ReactNode }) {
  return (
    <p className="border border-navy-950/15 px-3 py-4 text-center text-xs leading-snug text-navy-950/60">
      {children}
    </p>
  );
}

/* ---------- View tab ---------- */

function ViewTab(props: ConfigPanelProps) {
  const { state, lens, onLensChange, holeView, draftCamera } = props;
  const editHole = state.editHole;
  const context = editHole !== null ? `Hole ${editHole}` : 'Default view';

  return (
    <div className="space-y-4">
      <p className="text-sm text-navy-950">
        Editing: <span className="font-semibold">{context}</span>
      </p>

      <Section title="Lens" description={editHole !== null ? 'Applies when this hole is opened.' : 'Applies to the main map view.'}>
        <Slider label="Field of view" min={18} max={95} step={1} value={lens.fov} onChange={(v) => onLensChange({ fov: v })} format={degrees} />
        <Slider label="Aperture blur" min={0} max={8} step={0.1} value={lens.bokehScale} onChange={(v) => onLensChange({ bokehScale: v })} />
        <Slider label="Depth of field" min={0.2} max={30} step={0.1} value={lens.focusRange} onChange={(v) => onLensChange({ focusRange: v })} />
        <Toggle
          label="Auto focus"
          hint="Focus on the hole, or the camera target on the default view."
          checked={lens.focusDistance === null}
          onChange={(checked) => onLensChange({ focusDistance: checked ? null : 6 })}
        />
        {lens.focusDistance !== null && (
          <Slider label="Focus distance" min={0.5} max={30} step={0.1} value={lens.focusDistance} onChange={(v) => onLensChange({ focusDistance: v })} />
        )}
      </Section>

      {editHole !== null ? (
        <Section title="Camera keyframes" description="Keyframe 1 is where the camera arrives. With keyframe 2 set, it slowly drifts from 1 to 2 and back on loop.">
          <div className="grid grid-cols-2 gap-2">
            <Button variant="primary" onClick={() => props.onSetKeyframe(1)}>
              Set keyframe 1{holeView ? ' ✓' : ''}
            </Button>
            <Button variant="primary" onClick={() => props.onSetKeyframe(2)}>
              Set keyframe 2{holeView?.position2 ? ' ✓' : ''}
            </Button>
          </div>
          {holeView?.position2 && (
            <>
              <Slider
                label="Animation speed (seconds per leg)"
                min={2}
                max={40}
                step={0.5}
                value={holeView.animSeconds ?? 8}
                onChange={props.onAnimSeconds}
              />
              <Button
                variant={props.previewing ? 'primary' : 'secondary'}
                className="w-full"
                aria-pressed={props.previewing}
                onClick={props.onTogglePreview}
                icon={props.previewing ? <Square size={14} strokeWidth={1.5} /> : <Play size={14} strokeWidth={1.5} />}
              >
                {props.previewing ? 'Stop preview' : 'Preview animation'}
              </Button>
            </>
          )}
          {holeView && (
            <Button variant="destructive" className="w-full" onClick={props.onClearHoleView} icon={<Trash2 size={14} strokeWidth={1.5} />}>
              Clear this hole&apos;s view
            </Button>
          )}
        </Section>
      ) : (
        <Section title="Default camera">
          <Button variant="primary" className="w-full" onClick={props.onCaptureCamera} icon={<Camera size={14} strokeWidth={1.5} />}>
            Use current view as default
          </Button>
          {draftCamera && (
            <pre className="overflow-x-auto border border-navy-950/15 px-2 py-1.5 font-mono text-[11px] leading-relaxed text-navy-950/70">
              {`pos    [${draftCamera.position.map((n) => n.toFixed(1)).join(', ')}]\ntarget [${draftCamera.target.map((n) => n.toFixed(1)).join(', ')}]`}
            </pre>
          )}
        </Section>
      )}
    </div>
  );
}

/* ---------- Holes tab ---------- */

function HolesTab({ state, onState, config }: ConfigPanelProps) {
  const editHole = state.editHole;
  const flag = editHole !== null ? config.markers.find((m) => m.hole === editHole) : undefined;
  const tee = editHole !== null ? config.tees.find((t) => t.hole === editHole) : undefined;

  return (
    <div className="space-y-4">
      <Hint>Click a numbered tee to select its hole, then drag the arrows</Hint>
      {editHole !== null && (
        <Section title={`Hole ${editHole}`}>
          <SegmentedControl options={EDIT_TARGETS} value={state.editTarget} onChange={(editTarget) => onState({ editTarget })} />
          <dl className="grid grid-cols-[auto_1fr_1fr] gap-x-4 gap-y-1 text-xs tabular-nums">
            <dt className="text-navy-950/60">Flag</dt>
            <dd className="text-navy-950/60">u {flag ? flag.u.toFixed(3) : '?'}</dd>
            <dd className="text-navy-950/60">v {flag ? flag.v.toFixed(3) : '?'}</dd>
            <dt className="text-navy-950/60">Tee</dt>
            <dd className="text-navy-950/60">u {tee ? tee.u.toFixed(3) : '?'}</dd>
            <dd className="text-navy-950/60">v {tee ? tee.v.toFixed(3) : '?'}</dd>
          </dl>
        </Section>
      )}
    </div>
  );
}

/* ---------- Paint tab ---------- */

// The layer stack, drawn topmost first like an image editor. config.paint.order
// is bottom to top, so the list is the reverse of it and "up" means later in
// the array.
function LayerStack({ state, onState, config, onPaintOrderChange }: ConfigPanelProps) {
  const order = config.paint.order;
  const rows = order.slice().reverse();

  const move = (layer: PaintLayer, delta: 1 | -1) => {
    const next = order.slice();
    const from = next.indexOf(layer);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= next.length) return;
    next[from] = next[to];
    next[to] = layer;
    onPaintOrderChange(next);
  };

  return (
    <Field label="Layers" hint="Higher layers paint over lower ones.">
      <ul className="divide-y divide-navy-950/15 border-y border-navy-950/15">
        {rows.map((layer, i) => {
          const active = state.paintLayer === layer;
          return (
            <li key={layer} className="flex items-center gap-1">
              <button
                type="button"
                aria-pressed={active}
                onClick={() => onState({ paintLayer: layer })}
                className={`${LIST_ROW} flex-1 ${active ? 'border-gold-400 bg-sand-100' : 'border-transparent hover:bg-sand-100'}`}
              >
                <span
                  aria-hidden
                  className="h-4 w-4 shrink-0 border border-navy-950/20"
                  style={{ backgroundColor: LAYER_SWATCH[layer] }}
                />
                <span className="truncate font-medium text-navy-950">{LAYER_NAME[layer]}</span>
              </button>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Move ${layer} up`}
                disabled={i === 0}
                onClick={() => move(layer, 1)}
                icon={<ChevronUp size={16} strokeWidth={1.5} />}
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Move ${layer} down`}
                disabled={i === rows.length - 1}
                onClick={() => move(layer, -1)}
                icon={<ChevronDown size={16} strokeWidth={1.5} />}
              />
            </li>
          );
        })}
      </ul>
    </Field>
  );
}

function PaintTab(props: ConfigPanelProps) {
  const { state, onState, config, strokeCount, onPaintStyleChange } = props;
  const style = config.paint.style;

  return (
    <div className="space-y-4">
      <LayerStack {...props} />

      <Slider label="Brush size" min={0.05} max={1.5} step={0.01} value={state.brushRadius} onChange={(brushRadius) => onState({ brushRadius })} />
      <Slider label="Edge hardness" min={0} max={1} step={0.05} value={state.brushHardness} onChange={(brushHardness) => onState({ brushHardness })} />
      <Toggle label="Erase" hint="Removes this layer's paint and reveals the base map." checked={state.brushErase} onChange={(brushErase) => onState({ brushErase })} />
      <Toggle
        label="Paint with left drag"
        hint="Off: left drag pans the camera. Right drag always rotates, wheel zooms."
        checked={state.brushEnabled}
        onChange={(brushEnabled) => onState({ brushEnabled })}
      />

      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" disabled={strokeCount === 0} onClick={props.onUndoStroke} icon={<Undo2 size={14} strokeWidth={1.5} />}>
          Undo last stroke
        </Button>
        <Button
          variant="destructive"
          disabled={strokeCount === 0}
          onClick={() => {
            if (window.confirm('Clear all paint strokes? This cannot be undone.')) props.onClearPaint();
          }}
          icon={<Trash2 size={14} strokeWidth={1.5} />}
        >
          Clear all paint
        </Button>
      </div>
      <p className="text-xs tabular-nums text-navy-950/60">
        {strokeCount} {strokeCount === 1 ? 'stroke' : 'strokes'}
      </p>

      <Section title="Colours">
        <ColorField label="Water" value={style.water} onChange={(water) => onPaintStyleChange({ water })} />
        <ColorField label="Deep water" value={style.waterDeep} onChange={(waterDeep) => onPaintStyleChange({ waterDeep })} />
        <ColorField label="Green" value={style.green} onChange={(green) => onPaintStyleChange({ green })} />
        <ColorField label="Fairway" value={style.fairway} onChange={(fairway) => onPaintStyleChange({ fairway })} />
        <ColorField label="Sand" value={style.sand} onChange={(sand) => onPaintStyleChange({ sand })} />
        <Slider label="Grass source u" min={0} max={1} step={0.005} value={style.grassSource[0]} onChange={(u) => onPaintStyleChange({ grassSource: [u, style.grassSource[1]] })} />
        <Slider label="Grass source v" min={0} max={1} step={0.005} value={style.grassSource[1]} onChange={(v) => onPaintStyleChange({ grassSource: [style.grassSource[0], v] })} />
        <Slider label="Bush source u" min={0} max={1} step={0.005} value={style.bushSource[0]} onChange={(u) => onPaintStyleChange({ bushSource: [u, style.bushSource[1]] })} />
        <Slider label="Bush source v" min={0} max={1} step={0.005} value={style.bushSource[1]} onChange={(v) => onPaintStyleChange({ bushSource: [style.bushSource[0], v] })} />
        <Hint>Where the grass and bush brushes borrow texture from on the original map</Hint>
        <Slider label="Water motion" min={0} max={1} step={0.05} value={style.waterMotion} onChange={(waterMotion) => onPaintStyleChange({ waterMotion })} />
      </Section>
    </div>
  );
}

/* ---------- Scatter tab ---------- */

function ScatterTab(props: ConfigPanelProps) {
  const { state, onState, config, scatterStrokeCount, onTreesChange } = props;
  const trees = config.trees;

  return (
    <div className="space-y-4">
      <Field label="Species">
        <div className="grid grid-cols-2 gap-2">
          {TREE_SPECIES.map((species) => {
            const active = state.scatterSpecies === species;
            return (
              <button
                key={species}
                type="button"
                aria-pressed={active}
                onClick={() => onState({ scatterSpecies: species })}
                className={`${SWATCH_BUTTON} ${active ? 'border-navy-950' : 'border-navy-950/15 hover:border-navy-950/40'}`}
              >
                <span className="mx-auto block aspect-square w-16 max-w-full" style={{ backgroundColor: SPECIES_SWATCH[species] }} />
                <span className="mt-1 block text-xs text-navy-950">{SPECIES_NAME[species]}</span>
              </button>
            );
          })}
        </div>
      </Field>

      <Slider label="Brush size" min={0.05} max={4} step={0.05} value={state.scatterRadius} onChange={(scatterRadius) => onState({ scatterRadius })} />
      <Slider
        label="Density"
        min={0.5}
        max={60}
        step={0.5}
        value={state.scatterDensity}
        onChange={(scatterDensity) => onState({ scatterDensity })}
        format={perSquareUnit}
      />
      <Slider label="Model size" min={0.2} max={4} step={0.05} value={state.scatterSize} onChange={(scatterSize) => onState({ scatterSize })} />
      <Slider label="Size variation" min={0} max={1} step={0.05} value={state.scatterJitter} onChange={(scatterJitter) => onState({ scatterJitter })} />

      <Toggle
        label="Erase"
        hint="Removes planted models under the brush, whatever species."
        checked={state.scatterErase}
        onChange={(scatterErase) => onState({ scatterErase })}
      />
      <Toggle
        label="Plant with left drag"
        hint="Off: left drag pans the camera. Right drag always rotates, wheel zooms."
        checked={state.scatterEnabled}
        onChange={(scatterEnabled) => onState({ scatterEnabled })}
      />

      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" disabled={scatterStrokeCount === 0} onClick={props.onUndoScatter} icon={<Undo2 size={14} strokeWidth={1.5} />}>
          Undo last stroke
        </Button>
        <Button
          variant="destructive"
          disabled={scatterStrokeCount === 0}
          onClick={() => {
            if (window.confirm('Clear all planted models? This cannot be undone.')) props.onClearScatter();
          }}
          icon={<Trash2 size={14} strokeWidth={1.5} />}
        >
          Clear all models
        </Button>
      </div>
      <p className="text-xs tabular-nums text-navy-950/60">
        {scatterStrokeCount} {scatterStrokeCount === 1 ? 'stroke' : 'strokes'}
      </p>

      <Section title="Model colours">
        <Slider label="Hue shift" min={-180} max={180} step={1} value={trees.hue} onChange={(hue) => onTreesChange({ hue })} format={degrees} />
        <Slider label="Saturation" min={0} max={2} step={0.05} value={trees.saturation} onChange={(saturation) => onTreesChange({ saturation })} />
        <Slider label="Lightness" min={0.4} max={1.6} step={0.02} value={trees.lightness} onChange={(lightness) => onTreesChange({ lightness })} />
      </Section>
    </div>
  );
}

/* ---------- Props tab ---------- */

function PropsTab(props: ConfigPanelProps) {
  const { state, onState, config, onAddProp, onRemoveProp, onPropChange } = props;
  const selected = config.props.find((p) => p.id === state.selectedProp) ?? null;

  return (
    <div className="space-y-4">
      {/* Two per row, with the third spanning: "Add clubhouse" only just fits
          a half-width button at 300px, so a third column would wrap it. */}
      <div className="grid grid-cols-2 gap-2">
        <Button variant="primary" onClick={() => onAddProp('clubhouse')} icon={<Plus size={14} strokeWidth={1.5} />}>
          Add clubhouse
        </Button>
        <Button variant="primary" onClick={() => onAddProp('bridge')} icon={<Plus size={14} strokeWidth={1.5} />}>
          Add bridge
        </Button>
        <Button
          variant="primary"
          className="col-span-2"
          onClick={() => onAddProp('cartYard')}
          icon={<Plus size={14} strokeWidth={1.5} />}
        >
          Add cart yard
        </Button>
        <Button
          variant="primary"
          className="col-span-2"
          onClick={() => onAddProp('practiceGreen')}
          icon={<Plus size={14} strokeWidth={1.5} />}
        >
          Add practice green
        </Button>
      </div>

      {config.props.length === 0 ? (
        <EmptyState>No props yet. Add the clubhouse and drag it into place.</EmptyState>
      ) : (
        <ul className="divide-y divide-navy-950/15 border-y border-navy-950/15">
          {config.props.map((p) => {
            const active = p.id === state.selectedProp;
            return (
              <li key={p.id}>
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => onState({ selectedProp: active ? null : p.id })}
                  className={`${LIST_ROW} ${active ? 'border-gold-400 bg-sand-100' : 'border-transparent hover:bg-sand-100'}`}
                >
                  <span
                    aria-hidden
                    className="h-4 w-4 shrink-0 border border-navy-950/20"
                    style={{ backgroundColor: PROP_SWATCH[p.kind] }}
                  />
                  <span className="shrink-0 font-medium text-navy-950">{PROP_LABEL[p.kind]}</span>
                  <span className="ml-auto truncate font-mono text-navy-950/70">{p.id}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {selected && (
        <Section title={PROP_LABEL[selected.kind]}>
          <SegmentedControl options={PROP_MODES} value={state.propMode} onChange={(propMode) => onState({ propMode })} />
          <Slider
            label="Rotation"
            min={-180}
            max={180}
            step={1}
            value={Math.round(selected.rotation * RAD_TO_DEG)}
            onChange={(deg) => onPropChange(selected.id, { rotation: deg * DEG_TO_RAD })}
            format={degrees}
          />
          <Slider label="Scale" min={0.3} max={3} step={0.01} value={selected.scale} onChange={(scale) => onPropChange(selected.id, { scale })} />
          <Button
            variant="destructive"
            className="w-full"
            onClick={() => {
              onRemoveProp(selected.id);
              onState({ selectedProp: null });
            }}
            icon={<Trash2 size={14} strokeWidth={1.5} />}
          >
            Remove {PROP_LABEL[selected.kind].toLowerCase()}
          </Button>
        </Section>
      )}

      <Hint>Drag the arrows on the map to move it. Rotate mode shows a ring.</Hint>
    </div>
  );
}

/* ---------- Routes tab ---------- */

// Picks the cart yard this route recharges at. A native select rather than a
// segmented control because the yard list grows with the map and would not
// fit a 300px panel as segments.
function YardPicker({
  route,
  yards,
  onRouteChange,
}: {
  route: CartRoute;
  yards: PropPlacement[];
  onRouteChange: ConfigPanelProps['onRouteChange'];
}) {
  // A route can hold the id of a yard that has since been removed. Treat that
  // as no yard, exactly as the scene does, so the panel never shows a
  // selection the map is not honouring.
  const active = yards.find((y) => y.id === route.yardId) ?? null;
  const stale = Boolean(route.yardId) && active === null;
  const charge = Number.isFinite(route.chargeSeconds) ? route.chargeSeconds : DEFAULT_CHARGE_SECONDS;

  return (
    <>
      <Field label="Recharge yard">
        <select
          aria-label="Recharge yard"
          value={active ? active.id : ''}
          disabled={yards.length === 0}
          onChange={(e) => onRouteChange(route.id, { yardId: e.target.value === '' ? null : e.target.value })}
          className="h-9 w-full cursor-pointer rounded-none border border-navy-950/30 bg-white px-2 text-xs text-navy-950 focus:border-navy-950 focus:outline-none disabled:cursor-not-allowed disabled:opacity-40"
        >
          <option value="">None</option>
          {yards.map((y) => (
            <option key={y.id} value={y.id}>
              Cart yard {shortId(y.id)}
            </option>
          ))}
        </select>
      </Field>
      {yards.length === 0 && <Hint>Place a cart yard on the Props tab first.</Hint>}
      {stale && <Hint>The yard this route used has been removed.</Hint>}
      {active && (
        <>
          <Slider
            label="Charge time"
            min={1}
            max={120}
            step={1}
            value={charge}
            onChange={(chargeSeconds) => onRouteChange(route.id, { chargeSeconds })}
            format={seconds}
          />
          <Hint>Carts pull in, sit for this long, then rejoin the route.</Hint>
        </>
      )}
    </>
  );
}

function RoutesTab(props: ConfigPanelProps) {
  const { state, onState, config, onAddRoute, onRemoveRoute, onRouteChange, onAddPoint, onRemovePoint } = props;
  const selectedIndex = config.routes.findIndex((r) => r.id === state.selectedRoute);
  const selected = selectedIndex >= 0 ? config.routes[selectedIndex] : null;
  const canRemovePoint = !!selected && selected.points.length > 2 && state.selectedPoint !== null;
  const yards = config.props.filter((p) => p.kind === 'cartYard');

  return (
    <div className="space-y-4">
      <Button variant="primary" className="w-full" onClick={onAddRoute} icon={<Plus size={14} strokeWidth={1.5} />}>
        Add route
      </Button>

      {config.routes.length === 0 ? (
        <EmptyState>No routes yet. Add a route and drag its points along the cart paths.</EmptyState>
      ) : (
        <ul className="divide-y divide-navy-950/15 border-y border-navy-950/15">
          {config.routes.map((r, i) => {
            const active = r.id === state.selectedRoute;
            return (
              <li key={r.id}>
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => onState({ selectedRoute: active ? null : r.id, selectedPoint: null })}
                  className={`${LIST_ROW} justify-between gap-3 ${active ? 'border-gold-400 bg-sand-100' : 'border-transparent hover:bg-sand-100'}`}
                >
                  <span className="font-medium text-navy-950">Route {i + 1}</span>
                  <span className="tabular-nums text-navy-950/70">
                    {r.points.length} {r.points.length === 1 ? 'point' : 'points'}, {r.carts} {r.carts === 1 ? 'cart' : 'carts'}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {selected && (
        <Section title={`Route ${selectedIndex + 1}`}>
          <Toggle
            label="Closed loop"
            hint="Off: carts drive to the end, turn around and drive back."
            checked={selected.closed}
            onChange={(closed) => onRouteChange(selected.id, { closed })}
          />
          <Slider label="Carts" min={0} max={6} step={1} value={selected.carts} onChange={(carts) => onRouteChange(selected.id, { carts })} />
          <Slider label="Speed" min={0.1} max={3} step={0.05} value={selected.speed} onChange={(speed) => onRouteChange(selected.id, { speed })} />
          <YardPicker route={selected} yards={yards} onRouteChange={onRouteChange} />
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={onAddPoint} icon={<Plus size={14} strokeWidth={1.5} />}>
              Add point after selected
            </Button>
            <Button variant="secondary" disabled={!canRemovePoint} onClick={onRemovePoint}>
              Remove point
            </Button>
          </div>
          <Button
            variant="destructive"
            className="w-full"
            onClick={() => {
              onRemoveRoute(selected.id);
              onState({ selectedRoute: null, selectedPoint: null });
            }}
            icon={<Trash2 size={14} strokeWidth={1.5} />}
          >
            Remove route
          </Button>
        </Section>
      )}

      <Hint>Click a point on the map to select it, then drag it.</Hint>
    </div>
  );
}

/* ---------- Look tab ---------- */

function LookTab({ config, onEnvChange, onTerrainChange }: ConfigPanelProps) {
  const { env, terrain } = config;
  return (
    <div className="space-y-4">
      <Section title="Sun and sky">
        <Slider label="Sun direction" min={0} max={360} step={1} value={env.sunAzimuth} onChange={(sunAzimuth) => onEnvChange({ sunAzimuth })} format={degrees} />
        <Slider label="Sun height" min={10} max={85} step={1} value={env.sunElevation} onChange={(sunElevation) => onEnvChange({ sunElevation })} format={degrees} />
        <Slider label="Shadow strength" min={0} max={1} step={0.05} value={env.shadowOpacity} onChange={(shadowOpacity) => onEnvChange({ shadowOpacity })} />
        <Slider label="Exposure" min={0.5} max={1.6} step={0.01} value={env.exposure} onChange={(exposure) => onEnvChange({ exposure })} />
        <Slider label="Bloom" min={0} max={1} step={0.05} value={env.bloom} onChange={(bloom) => onEnvChange({ bloom })} />
        <Slider label="Vignette" min={0} max={1} step={0.05} value={env.vignette} onChange={(vignette) => onEnvChange({ vignette })} />
        <Slider label="Ambient occlusion" min={0} max={1} step={0.05} value={env.ambientOcclusion} onChange={(ambientOcclusion) => onEnvChange({ ambientOcclusion })} />
        <ColorField label="Sky top" value={env.skyTop} onChange={(skyTop) => onEnvChange({ skyTop })} />
        <ColorField label="Sky horizon" value={env.skyHorizon} onChange={(skyHorizon) => onEnvChange({ skyHorizon })} />
        <Slider label="Fog" min={0} max={1} step={0.05} value={env.fogDensity} onChange={(fogDensity) => onEnvChange({ fogDensity })} />
      </Section>

      <Section title="Hills">
        <Slider label="Hill height" min={0} max={5} step={0.1} value={terrain.elevation} onChange={(elevation) => onTerrainChange({ elevation })} />
        <Slider label="Texture size" min={0.2} max={150} step={0.5} value={terrain.texScale} onChange={(texScale) => onTerrainChange({ texScale })} />
        <Slider label="Black point" min={0} max={150} step={1} value={terrain.blackPoint} onChange={(blackPoint) => onTerrainChange({ blackPoint })} />
        <Slider label="White point" min={120} max={255} step={1} value={terrain.whitePoint} onChange={(whitePoint) => onTerrainChange({ whitePoint })} />
        <Slider label="Contrast" min={-100} max={100} step={1} value={terrain.contrast} onChange={(contrast) => onTerrainChange({ contrast })} />
        <Slider label="Saturation" min={0} max={2.5} step={0.05} value={terrain.saturation} onChange={(saturation) => onTerrainChange({ saturation })} />
      </Section>
    </div>
  );
}

/* ---------- Export tab ---------- */

// Frames the flat top down plate. The crop is dragged on the map itself, so
// this tab holds the numbers that cannot be dragged: size, shape, rotation and
// what gets left out.
function ExportTab({ state, onExportChange, onTakePlate, exportBusy }: PanelProps) {
  const settings = state.exportSettings;
  const aspectKey = nearestOption(ASPECT_OPTIONS, (key) => ASPECT_RATIO[key], settings.aspect);
  const pixelKey = nearestOption(PIXEL_OPTIONS, Number, settings.pixels);
  const [outWidth, outHeight] = outputSize(settings.pixels, settings.aspect);

  return (
    <div className="space-y-4">
      <Hint>Frame the plate on the map, then download it. Drag inside the frame to move it.</Hint>
      <p className="text-xs tabular-nums text-navy-950/60">
        Centre u {settings.centreU.toFixed(3)}, v {settings.centreV.toFixed(3)}
      </p>

      <Slider
        label="Crop width"
        min={2}
        max={24}
        step={0.1}
        value={settings.extent}
        onChange={(extent) => onExportChange({ extent })}
        format={worldUnits}
      />
      <Slider
        label="Rotation"
        min={-180}
        max={180}
        step={1}
        value={wrapDegrees(settings.rotation)}
        onChange={(deg) => onExportChange({ rotation: deg * DEG_TO_RAD })}
        format={degrees}
      />

      <SegmentedControl
        label="Aspect"
        options={ASPECT_OPTIONS}
        value={aspectKey}
        onChange={(key) => onExportChange({ aspect: ASPECT_RATIO[key] })}
      />

      <Field label="Long edge">
        <SegmentedControl options={PIXEL_OPTIONS} value={pixelKey} onChange={(key) => onExportChange({ pixels: Number(key) })} />
        <p className="mt-1 text-xs tabular-nums text-navy-950/60">
          {outWidth} x {outHeight} pixels
        </p>
      </Field>

      <Slider
        label="Label size"
        min={0.01}
        max={0.05}
        step={0.002}
        value={settings.labelScale}
        onChange={(labelScale) => onExportChange({ labelScale })}
        format={percentOfHeight}
      />

      <Section title="Include" description="Fog, birds, carts, flags and hole cards are always left out.">
        <Toggle
          label="Trees and bushes"
          hint="Everything planted with the scatter brush."
          checked={settings.showTrees}
          onChange={(showTrees) => onExportChange({ showTrees })}
        />
        <Toggle
          label="Buildings"
          hint="Clubhouse, bridges, cart yard and practice green."
          checked={settings.showProps}
          onChange={(showProps) => onExportChange({ showProps })}
        />
        <Toggle
          label="Kangaroos"
          hint="The mob grazing beside the fairways."
          checked={settings.showKangaroos}
          onChange={(showKangaroos) => onExportChange({ showKangaroos })}
        />
        <Toggle
          label="Clouds"
          hint="Cloud cover drifting over the course."
          checked={settings.showClouds}
          onChange={(showClouds) => onExportChange({ showClouds })}
        />
      </Section>

      <div className="space-y-2 border-t border-navy-950/15 pt-4">
        <Button
          variant="accent"
          size="md"
          className="w-full"
          disabled={exportBusy}
          onClick={onTakePlate}
          icon={<Download size={16} strokeWidth={1.5} />}
        >
          {exportBusy ? 'Rendering...' : 'Download plate'}
        </Button>
        <Button
          variant="secondary"
          className="w-full"
          disabled={exportBusy}
          onClick={() => onExportChange(DEFAULT_EXPORT)}
          icon={<RotateCcw size={14} strokeWidth={1.5} />}
        >
          Reset framing
        </Button>
      </div>

      <Hint>The plate renders straight down at full resolution, so a large one takes a moment.</Hint>
    </div>
  );
}

/* ---------- Panel ---------- */

export default function ConfigPanel(props: PanelProps) {
  const { state, onState, dirty, saving, onSave, onClose } = props;
  const panelRef = useRef<HTMLDivElement>(null);

  // Each tab starts at the top. Without this the scroll offset carries over,
  // so opening a short tab after scrolling a long one shows it part way down
  // with its heading out of view.
  useEffect(() => {
    panelRef.current?.scrollTo({ top: 0 });
  }, [state.tab]);

  return (
    <motion.aside
      initial={{ opacity: 0, y: -12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      className="pointer-events-auto absolute left-3 top-3 flex max-h-[calc(100%-24px)] w-[300px] flex-col border border-navy-950/15 bg-sand-50 text-navy-950"
      aria-label="Config editor"
    >
      <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-navy-950/15 pl-4 pr-1.5">
        <p className="flex items-center gap-2 font-display text-lg font-semibold">
          <Settings2 size={16} strokeWidth={1.5} aria-hidden />
          Config editor
        </p>
        <Button variant="ghost" size="icon" aria-label="Hide config editor" onClick={onClose} icon={<X size={16} strokeWidth={1.5} />} />
      </div>

      {/* Eight tabs will not fit one 300px line: at seven the labels already
          needed 11px and no padding of their own. So the row runs as two lines
          of four, which buys each label a full 75px and its own breathing
          room. The gold underline still marks the active tab, on whichever
          line it sits. */}
      <div role="tablist" aria-label="Config sections" className="grid shrink-0 grid-cols-4 border-b border-navy-950/15 px-1">
        {TABS.map((tab) => {
          const active = state.tab === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onState({ tab: tab.value })}
              className={`-mb-px h-9 min-w-0 cursor-pointer whitespace-nowrap rounded-none border-b-2 px-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-navy-950 ${
                active ? 'border-gold-400 text-navy-950' : 'border-transparent text-navy-950/60 hover:text-navy-950'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div ref={panelRef} role="tabpanel" className="min-h-0 flex-1 overflow-y-auto p-4">
        {state.tab === 'view' && <ViewTab {...props} />}
        {state.tab === 'holes' && <HolesTab {...props} />}
        {state.tab === 'paint' && <PaintTab {...props} />}
        {state.tab === 'scatter' && <ScatterTab {...props} />}
        {state.tab === 'props' && <PropsTab {...props} />}
        {state.tab === 'routes' && <RoutesTab {...props} />}
        {state.tab === 'look' && <LookTab {...props} />}
        {state.tab === 'export' && <ExportTab {...props} />}
      </div>

      <div className="shrink-0 border-t border-navy-950/15 p-3">
        {dirty && <p className="mb-2 text-xs text-navy-950/60">Unsaved changes</p>}
        <Button variant="accent" size="md" className="w-full" disabled={saving} onClick={onSave} icon={<Save size={16} strokeWidth={1.5} />}>
          {saving ? 'Saving...' : 'Save config'}
        </Button>
      </div>
    </motion.aside>
  );
}

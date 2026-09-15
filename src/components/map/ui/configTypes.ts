// Shared contract between the config editor panel (ui/ConfigPanel.tsx), the
// 3D scene (MapScene.tsx) and the page controller (CourseMapViewer.tsx).
// Everything the editor can touch lives in EditorState + MapConfig.

import type { CameraView } from '../MapScene';
import type {
  MapConfig,
  LensConfig,
  TerrainConfig,
  TreeConfig,
  EnvConfig,
  PaintLayer,
  PaintStyle,
  PropKind,
  PropPlacement,
  CartRoute,
  HoleView,
  TreeSpecies,
} from '@/data/holeMarkers';

export type ConfigTab = 'view' | 'holes' | 'paint' | 'scatter' | 'props' | 'routes' | 'look' | 'export';

export type EditTarget = 'flag' | 'tee';

export type PropGizmoMode = 'translate' | 'rotate';

// A flat, top down plate of the course for printing or sharing. The crop is
// framed live in the viewer, then rendered off screen at full resolution with
// the moving and decorative parts switched off and the labels drawn on after.
export type ExportSettings = {
  // centre of the crop in normalised map space
  centreU: number;
  centreV: number;
  // width of the crop in world units; the height follows the aspect
  extent: number;
  // rotation of the crop about the vertical axis, in radians
  rotation: number;
  // long edge of the output image in pixels
  pixels: number;
  // output aspect, width over height
  aspect: number;
  // label type size as a fraction of the output height
  labelScale: number;
  // things that are decorative rather than part of the course plan
  showKangaroos: boolean;
  showClouds: boolean;
  showTrees: boolean;
  showProps: boolean;
};

export const DEFAULT_EXPORT: ExportSettings = {
  centreU: 0.5,
  centreV: 0.5,
  extent: 19.2,
  rotation: 0,
  pixels: 4000,
  aspect: 16 / 9,
  labelScale: 0.022,
  showKangaroos: false,
  showClouds: false,
  showTrees: true,
  showProps: true,
};

export type EditorState = {
  tab: ConfigTab;
  // holes tab
  editHole: number | null;
  editTarget: EditTarget;
  // paint tab
  paintLayer: PaintLayer;
  brushRadius: number; // world units, 0.05 .. 1.5
  brushHardness: number; // 0 .. 1
  brushErase: boolean;
  brushEnabled: boolean; // false = left-drag pans the camera instead of painting
  // scatter tab (the tree and bush planting brush)
  scatterSpecies: TreeSpecies;
  scatterRadius: number; // world units, 0.05 .. 4
  scatterDensity: number; // models per square world unit, 0.5 .. 60
  scatterSize: number; // multiplier on the species' natural size, 0.2 .. 4
  scatterJitter: number; // 0 .. 1 spread of random size variation
  scatterErase: boolean; // removes planted models of any species
  scatterEnabled: boolean; // false = left-drag pans the camera instead of planting
  // props tab
  selectedProp: string | null;
  propMode: PropGizmoMode;
  // export tab
  exportSettings: ExportSettings;
  exporting: boolean;
  // routes tab
  selectedRoute: string | null;
  selectedPoint: number | null;
};

export const DEFAULT_EDITOR_STATE: EditorState = {
  tab: 'view',
  editHole: null,
  editTarget: 'flag',
  paintLayer: 'water',
  brushRadius: 0.3,
  brushHardness: 0.5,
  brushErase: false,
  brushEnabled: true,
  scatterSpecies: 'bush',
  scatterRadius: 0.5,
  scatterDensity: 8,
  scatterSize: 1,
  scatterJitter: 0.3,
  scatterErase: false,
  scatterEnabled: true,
  selectedProp: null,
  propMode: 'translate',
  selectedRoute: null,
  selectedPoint: null,
  exportSettings: DEFAULT_EXPORT,
  exporting: false,
};

export type ConfigPanelProps = {
  state: EditorState;
  onState: (patch: Partial<EditorState>) => void;
  // the live, unsaved draft of the whole map config
  config: MapConfig;
  dirty: boolean;

  // view tab (camera + lens for the default view or the edited hole)
  lens: LensConfig; // the lens currently in effect (hole override or default)
  onLensChange: (patch: Partial<LensConfig>) => void;
  holeView: HoleView | null; // saved view for state.editHole, if any
  draftCamera: CameraView | null;
  onSetKeyframe: (k: 1 | 2) => void;
  onCaptureCamera: () => void;
  onClearHoleView: () => void;
  onAnimSeconds: (v: number) => void;
  previewing: boolean;
  onTogglePreview: () => void;

  // paint tab
  strokeCount: number;
  onUndoStroke: () => void;
  onClearPaint: () => void;
  onPaintStyleChange: (patch: Partial<PaintStyle>) => void;
  // the whole layer stack, bottom to top (later entries paint over earlier)
  onPaintOrderChange: (order: PaintLayer[]) => void;

  // scatter tab
  scatterStrokeCount: number;
  onUndoScatter: () => void;
  onClearScatter: () => void;

  // props tab
  onAddProp: (kind: PropKind) => void;
  onRemoveProp: (id: string) => void;
  onPropChange: (id: string, patch: Partial<Omit<PropPlacement, 'id' | 'kind'>>) => void;

  // routes tab
  onAddRoute: () => void;
  onRemoveRoute: (id: string) => void;
  onRouteChange: (id: string, patch: Partial<Omit<CartRoute, 'id' | 'points'>>) => void;
  onAddPoint: () => void; // inserts after state.selectedPoint (or at the end)
  onRemovePoint: () => void; // removes state.selectedPoint

  // look tab
  onTerrainChange: (patch: Partial<TerrainConfig>) => void;
  onTreesChange: (patch: Partial<TreeConfig>) => void;
  onEnvChange: (patch: Partial<EnvConfig>) => void;

  // footer
  onSave: () => void;
  saving: boolean;
  onClose: () => void;
};

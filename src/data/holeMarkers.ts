import mapConfig from './map-config.json';

// Normalised positions on the course base map: u/v are 0-1 from the top-left
// of the 16:9 map image. Live values are managed in map-config.json via the
// map viewer's config editor (password protected, dev-only saves).
export type HoleMarker = {
  hole: number;
  u: number;
  v: number;
};

export type LensConfig = {
  fov: number;
  bokehScale: number;
  focusRange: number;
  focusDistance: number | null;
};

export type HoleView = {
  // keyframe 1: the entry view for the hole
  position: [number, number, number];
  target: [number, number, number];
  // keyframe 2 (optional): when set, the camera slowly ping-pongs 1 -> 2 -> 1
  position2?: [number, number, number] | null;
  target2?: [number, number, number] | null;
  // seconds for one leg of the ping-pong
  animSeconds?: number;
  lens: LensConfig;
};

export type TerrainConfig = {
  texScale: number;
  blackPoint: number;
  whitePoint: number;
  contrast: number;
  saturation: number;
  elevation: number;
};

export type TreeConfig = {
  hue: number;
  saturation: number;
  lightness: number;
};

/* ---------- placeable props (clubhouse, bridge, ...) ---------- */

export type PropKind = 'clubhouse' | 'bridge' | 'cartYard' | 'practiceGreen';

export type PropPlacement = {
  id: string;
  kind: PropKind;
  // normalised map position, same space as hole markers
  u: number;
  v: number;
  // yaw in radians around +Y (0 = model faces +Z / "south" on the map)
  rotation: number;
  // uniform scale, 1 = the model's natural size
  scale: number;
};

/* ---------- golf cart routes ---------- */

// A point on a cart route. Snapping one to a bridge end binds the route to
// that bridge, which is what lifts the carts onto its deck as they pass.
export type RoutePoint = {
  u: number;
  v: number;
  // id of a bridge prop this point is tied to, and which end (0 = -x, 1 = +x)
  bridgeId?: string | null;
  bridgeEnd?: 0 | 1 | null;
};

export type CartRoute = {
  id: string;
  // id of a cartYard prop the carts pull into to recharge, or null to just
  // keep driving. Ignored when no prop with that id exists.
  yardId: string | null;
  // seconds a cart sits in its bay before pulling out again
  chargeSeconds: number;
  // polyline in normalised map space; carts follow a smooth Catmull-Rom
  // curve through these points
  points: RoutePoint[];
  // closed = loop forever; open = drive to the end, turn around, drive back
  closed: boolean;
  // how many carts share this route (spaced evenly)
  carts: number;
  // world units per second
  speed: number;
};

/* ---------- terrain paint (water, greens, fairways, sand, ...) ---------- */

export type PaintLayer = 'water' | 'green' | 'fairway' | 'sand' | 'grass' | 'bush';

export const PAINT_LAYERS: PaintLayer[] = ['water', 'green', 'fairway', 'sand', 'grass', 'bush'];

export type PaintStroke = {
  layer: PaintLayer;
  // erase removes this layer's paint (reveals the base map again)
  erase: boolean;
  // brush radius in world units (the map is MAP_WIDTH x MAP_HEIGHT units)
  radius: number;
  // 0 = fully soft falloff, 1 = hard edge
  hardness: number;
  // stroke path as [u, v] pairs in normalised map space
  points: [number, number][];
};

export type PaintStyle = {
  // hex colours used by the ground shader for painted areas
  water: string;
  waterDeep: string;
  green: string;
  fairway: string;
  sand: string;
  // where on the base map the "grass" and "bush" layers borrow their texture
  // from (normalised uv of a clean patch of rough / forest in the art), so
  // painted-over areas keep the look of the original illustration
  grassSource: [number, number];
  bushSource: [number, number];
  // 0..1 strength of the animated water ripple / sparkle
  waterMotion: number;
};

export type PaintConfig = {
  strokes: PaintStroke[];
  style: PaintStyle;
  // Bottom to top. Later entries paint over earlier ones, like a layer stack
  // in an image editor, and the editor can reorder them.
  order: PaintLayer[];
};

/* ---------- scattered tree and bush models ---------- */

export type TreeSpecies = 'gum' | 'bush' | 'conifer' | 'shrub';

export const TREE_SPECIES: TreeSpecies[] = ['gum', 'bush', 'conifer', 'shrub'];

export type ScatterStroke = {
  species: TreeSpecies;
  // an erase stroke removes models dropped by earlier strokes along its path
  erase: boolean;
  // brush radius in world units
  radius: number;
  // models per square world unit
  density: number;
  // multiplier on the species' natural size
  size: number;
  // 0..1 spread of random size variation around `size`
  sizeJitter: number;
  // keeps the scatter identical between sessions
  seed: number;
  points: [number, number][];
};

export type ScatterConfig = {
  strokes: ScatterStroke[];
};

/* ---------- environment / look ---------- */

export type EnvConfig = {
  // sun direction in degrees (azimuth 0..360 around +Y, elevation 10..85)
  sunAzimuth: number;
  sunElevation: number;
  // 0..1 opacity of cast shadows on the ground
  shadowOpacity: number;
  // renderer tone-mapping exposure
  exposure: number;
  // 0..1 post-processing strengths
  bloom: number;
  vignette: number;
  ambientOcclusion: number;
  // sky colours (hex) for the gradient dome, fog and background
  skyTop: string;
  skyHorizon: string;
  fogDensity: number;
};

export const DEFAULT_LENS: LensConfig = {
  fov: 46,
  bokehScale: 2,
  focusRange: 8,
  focusDistance: null,
};

export const DEFAULT_TERRAIN: TerrainConfig = {
  texScale: 2.5,
  blackPoint: 0,
  whitePoint: 255,
  contrast: 0,
  saturation: 1,
  elevation: 2.2,
};

export const DEFAULT_TREES: TreeConfig = { hue: 0, saturation: 1, lightness: 1 };

// colours sampled from the base map illustration so painted areas blend in
export const DEFAULT_PAINT_STYLE: PaintStyle = {
  water: '#3f9c86',
  waterDeep: '#2c6e64',
  green: '#b4c46a',
  fairway: '#a8be5a',
  sand: '#e2bd94',
  grassSource: [0.35, 0.233],
  bushSource: [0.25, 0.62],
  waterMotion: 0.6,
};

export const DEFAULT_PAINT_ORDER: PaintLayer[] = ['grass', 'bush', 'fairway', 'green', 'sand', 'water'];

export const DEFAULT_PAINT: PaintConfig = {
  strokes: [],
  style: DEFAULT_PAINT_STYLE,
  order: DEFAULT_PAINT_ORDER,
};

export const DEFAULT_SCATTER: ScatterConfig = { strokes: [] };

// Returns `order` with any missing layer appended and anything unknown or
// duplicated dropped, so a hand-edited or older config can never lose a layer.
export function normalisePaintOrder(order: unknown): PaintLayer[] {
  const seen = new Set<PaintLayer>();
  const out: PaintLayer[] = [];
  if (Array.isArray(order)) {
    for (const entry of order) {
      if (typeof entry !== 'string') continue;
      const layer = entry as PaintLayer;
      if (!PAINT_LAYERS.includes(layer) || seen.has(layer)) continue;
      seen.add(layer);
      out.push(layer);
    }
  }
  for (const layer of DEFAULT_PAINT_ORDER) if (!seen.has(layer)) out.push(layer);
  return out;
}

export const DEFAULT_ENV: EnvConfig = {
  sunAzimuth: 215,
  sunElevation: 52,
  shadowOpacity: 0.35,
  exposure: 1,
  bloom: 0.15,
  vignette: 0.25,
  ambientOcclusion: 0.5,
  skyTop: '#6fb3e8',
  skyHorizon: '#dbeefb',
  fogDensity: 0.5,
};

export type MapConfig = {
  camera: { position: [number, number, number]; target: [number, number, number] };
  lens: LensConfig;
  markers: HoleMarker[];
  tees: HoleMarker[];
  holeViews: Record<string, HoleView>;
  terrain: TerrainConfig;
  trees: TreeConfig;
  props: PropPlacement[];
  routes: CartRoute[];
  paint: PaintConfig;
  scatter: ScatterConfig;
  env: EnvConfig;
};

type RawConfig = {
  camera: { position: number[]; target: number[] };
  lens?: Partial<LensConfig>;
  markers: HoleMarker[];
  tees?: HoleMarker[];
  holeViews?: Record<string, HoleView>;
  terrain?: Partial<TerrainConfig>;
  trees?: Partial<TreeConfig>;
  props?: PropPlacement[];
  routes?: CartRoute[];
  paint?: { strokes?: PaintStroke[]; style?: Partial<PaintStyle>; order?: unknown };
  scatter?: { strokes?: ScatterStroke[] };
  env?: Partial<EnvConfig>;
};

const raw = mapConfig as unknown as RawConfig;

export const holeMarkers: HoleMarker[] = raw.markers;

export const defaultTees: HoleMarker[] =
  raw.tees ?? raw.markers.map((m) => ({ hole: m.hole, u: m.u + 0.02, v: m.v + 0.02 }));

export const defaultHoleViews: Record<string, HoleView> = raw.holeViews ?? {};

export const defaultCamera = {
  position: raw.camera.position as [number, number, number],
  target: raw.camera.target as [number, number, number],
};

export const defaultLens: LensConfig = { ...DEFAULT_LENS, ...(raw.lens ?? {}) };
export const defaultTerrain: TerrainConfig = { ...DEFAULT_TERRAIN, ...(raw.terrain ?? {}) };
export const defaultTrees: TreeConfig = { ...DEFAULT_TREES, ...(raw.trees ?? {}) };
export const defaultProps: PropPlacement[] = raw.props ?? [];
export const defaultRoutes: CartRoute[] = raw.routes ?? [];
export const defaultPaint: PaintConfig = {
  strokes: raw.paint?.strokes ?? [],
  style: { ...DEFAULT_PAINT_STYLE, ...(raw.paint?.style ?? {}) },
  order: normalisePaintOrder(raw.paint?.order),
};

export const defaultScatter: ScatterConfig = { strokes: raw.scatter?.strokes ?? [] };
export const defaultEnv: EnvConfig = { ...DEFAULT_ENV, ...(raw.env ?? {}) };

export const defaultMapConfig: MapConfig = {
  camera: defaultCamera,
  lens: defaultLens,
  markers: holeMarkers,
  tees: defaultTees,
  holeViews: defaultHoleViews,
  terrain: defaultTerrain,
  trees: defaultTrees,
  props: defaultProps,
  routes: defaultRoutes,
  paint: defaultPaint,
  scatter: defaultScatter,
  env: defaultEnv,
};

// World-space constants shared by the scene: the map plane is 19.2 x 10.8
// units (16:9), centred on the origin, lying in the XZ plane.
export const MAP_WIDTH = 19.2;
export const MAP_HEIGHT = 10.8;

export function markerToWorld(m: { u: number; v: number }): [number, number, number] {
  return [(m.u - 0.5) * MAP_WIDTH, 0, (m.v - 0.5) * MAP_HEIGHT];
}

export function worldToMarker(x: number, z: number): { u: number; v: number } {
  return { u: x / MAP_WIDTH + 0.5, v: z / MAP_HEIGHT + 0.5 };
}

// sun direction as a unit vector from env angles (used by lights and shaders)
export function sunDirection(env: Pick<EnvConfig, 'sunAzimuth' | 'sunElevation'>): [number, number, number] {
  const az = (env.sunAzimuth * Math.PI) / 180;
  const el = (env.sunElevation * Math.PI) / 180;
  return [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)];
}

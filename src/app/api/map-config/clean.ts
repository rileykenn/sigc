import {
  DEFAULT_ENV,
  DEFAULT_LENS,
  DEFAULT_PAINT_STYLE,
  DEFAULT_TERRAIN,
  DEFAULT_TREES,
  PAINT_LAYERS,
  TREE_SPECIES,
  normalisePaintOrder,
  type CartRoute,
  type EnvConfig,
  type HoleMarker,
  type HoleView,
  type LensConfig,
  type MapConfig,
  type PaintConfig,
  type PaintLayer,
  type PaintStroke,
  type PaintStyle,
  type PropKind,
  type ScatterConfig,
  type RoutePoint,
  type ScatterStroke,
  type TreeSpecies,
  type PropPlacement,
  type TerrainConfig,
  type TreeConfig,
} from '@/data/holeMarkers';

// Pure validation and serialisation for the map config editor. No IO lives
// here so the rules can be exercised directly and reused outside the route.
//
// Policy: structural problems (camera, markers, tees) reject the whole
// request; everything else is clamped to a sensible range or, for list
// entries such as props, routes and paint strokes, silently dropped.

export type CleanResult = { ok: true; config: MapConfig } | { ok: false; error: string };

export const CONFIG_LIMITS = {
  holes: 9,
  props: 50,
  routes: 20,
  routePoints: { min: 2, max: 64 },
  strokes: 4000,
  strokePoints: { min: 1, max: 4000 },
  scatterStrokes: 2000,
  idMaxLength: 40,
} as const;

const ID_PATTERN = /^[a-z0-9-]+$/i;
const HEX_PATTERN = /^#[0-9a-f]{6}$/i;
const PROP_KINDS: readonly PropKind[] = ['clubhouse', 'bridge', 'cartYard', 'practiceGreen'];
const TAU = Math.PI * 2;

/* ---------- primitive helpers ---------- */

type Rec = Record<string, unknown>;

const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);

const rec = (v: unknown): Rec => (isRec(v) ? v : {});

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

const round4 = (n: number) => Math.round(n * 10000) / 10000;

// Numbers are rounded to 4 decimals before clamping so the file stays tidy.
const num = (v: unknown, fallback: number, min: number, max: number) =>
  finite(v) ? clamp(round4(v), min, max) : fallback;

const int = (v: unknown, fallback: number, min: number, max: number) =>
  finite(v) ? clamp(Math.round(v), min, max) : fallback;

const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);

const hex = (v: unknown, fallback: string) =>
  typeof v === 'string' && HEX_PATTERN.test(v) ? v.toLowerCase() : fallback;

const isId = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= CONFIG_LIMITS.idMaxLength && ID_PATTERN.test(v);

const isPropKind = (v: unknown): v is PropKind =>
  typeof v === 'string' && (PROP_KINDS as readonly string[]).includes(v);

const isPaintLayer = (v: unknown): v is PaintLayer =>
  typeof v === 'string' && (PAINT_LAYERS as readonly string[]).includes(v);

const isTreeSpecies = (v: unknown): v is TreeSpecies =>
  typeof v === 'string' && (TREE_SPECIES as readonly string[]).includes(v);

// Camera vectors keep 3 decimals, matching the original editor output.
const vec3 = (v: unknown): [number, number, number] | null =>
  Array.isArray(v) && v.length === 3 && v.every(finite)
    ? (v.map((n) => Math.round(n * 1000) / 1000) as [number, number, number])
    : null;

// A [u, v] pair in normalised map space, clamped into the map.
const uvPair = (v: unknown): [number, number] | null =>
  Array.isArray(v) && v.length === 2 && finite(v[0]) && finite(v[1])
    ? [num(v[0], 0, 0, 1), num(v[1], 0, 0, 1)]
    : null;

// Brush strokes may legitimately run off the edge of the map: the pointer ray
// hits the ground plane well outside the course, and the rasteriser simply
// clips whatever lands off canvas. Clamping those points to the border would
// fold the stroke back onto the edge and smear the paint along it after a
// reload, so stroke points keep a generous margin instead.
const STROKE_UV_MARGIN = 0.5;
const strokePoint = (v: unknown): [number, number] | null =>
  Array.isArray(v) && v.length === 2 && finite(v[0]) && finite(v[1])
    ? [
        num(v[0], 0, -STROKE_UV_MARGIN, 1 + STROKE_UV_MARGIN),
        num(v[1], 0, -STROKE_UV_MARGIN, 1 + STROKE_UV_MARGIN),
      ]
    : null;

// Wrap any angle into [-PI, PI) then tidy to 4 decimals.
const wrapAngle = (r: number) => {
  let a = (r + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return round4(a - Math.PI);
};

/* ---------- section cleaners ---------- */

function cleanLens(src: unknown): LensConfig {
  const l = rec(src);
  return {
    fov: num(l.fov, DEFAULT_LENS.fov, 15, 100),
    bokehScale: num(l.bokehScale, DEFAULT_LENS.bokehScale, 0, 10),
    focusRange: num(l.focusRange, DEFAULT_LENS.focusRange, 0.1, 40),
    focusDistance: finite(l.focusDistance) ? num(l.focusDistance, 6, 0.2, 40) : null,
  };
}

// Markers and tees must be exactly one entry per hole; a missing or
// out-of-range hole number falls back to the entry's position in the list.
function cleanMarkers(src: unknown): HoleMarker[] | null {
  if (!Array.isArray(src) || src.length !== CONFIG_LIMITS.holes) return null;
  const out: HoleMarker[] = [];
  for (let i = 0; i < src.length; i++) {
    const m = src[i];
    if (!isRec(m)) return null;
    const hole =
      Number.isInteger(m.hole) && (m.hole as number) >= 1 && (m.hole as number) <= CONFIG_LIMITS.holes
        ? (m.hole as number)
        : i + 1;
    out.push({ hole, u: num(m.u, 0.5, 0, 1), v: num(m.v, 0.5, 0, 1) });
  }
  return out;
}

function cleanHoleViews(src: unknown): Record<string, HoleView> {
  const out: Record<string, HoleView> = {};
  if (!isRec(src)) return out;
  for (const [key, view] of Object.entries(src)) {
    if (!/^[1-9]$/.test(key) || !isRec(view)) continue;
    const position = vec3(view.position);
    const target = vec3(view.target);
    if (!position || !target) continue;
    const position2 = vec3(view.position2);
    const target2 = vec3(view.target2);
    const hasSecond = position2 !== null && target2 !== null;
    out[key] = {
      position,
      target,
      position2: hasSecond ? position2 : null,
      target2: hasSecond ? target2 : null,
      animSeconds: num(view.animSeconds, 8, 0.5, 60),
      lens: cleanLens(view.lens),
    };
  }
  return out;
}

function cleanTerrain(src: unknown): TerrainConfig {
  const t = rec(src);
  return {
    texScale: num(t.texScale, DEFAULT_TERRAIN.texScale, 0.2, 500),
    blackPoint: num(t.blackPoint, DEFAULT_TERRAIN.blackPoint, 0, 150),
    whitePoint: num(t.whitePoint, DEFAULT_TERRAIN.whitePoint, 120, 255),
    contrast: num(t.contrast, DEFAULT_TERRAIN.contrast, -100, 100),
    saturation: num(t.saturation, DEFAULT_TERRAIN.saturation, 0, 2.5),
    elevation: num(t.elevation, DEFAULT_TERRAIN.elevation, 0, 5),
  };
}

function cleanTrees(src: unknown): TreeConfig {
  const t = rec(src);
  return {
    hue: num(t.hue, DEFAULT_TREES.hue, -180, 180),
    saturation: num(t.saturation, DEFAULT_TREES.saturation, 0, 2),
    lightness: num(t.lightness, DEFAULT_TREES.lightness, 0.3, 1.8),
  };
}

// Props need a valid id, kind and position; rotation and scale are tidied.
// Duplicate ids keep the first occurrence so scene keys stay unique.
function cleanProps(src: unknown): PropPlacement[] {
  const out: PropPlacement[] = [];
  if (!Array.isArray(src)) return out;
  const seen = new Set<string>();
  for (const p of src) {
    if (out.length >= CONFIG_LIMITS.props) break;
    if (!isRec(p) || !isId(p.id) || !isPropKind(p.kind) || !finite(p.u) || !finite(p.v)) continue;
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    out.push({
      id: p.id,
      kind: p.kind,
      u: num(p.u, 0.5, 0, 1),
      v: num(p.v, 0.5, 0, 1),
      rotation: finite(p.rotation) ? wrapAngle(p.rotation) : 0,
      scale: num(p.scale, 1, 0.2, 5),
    });
  }
  return out;
}

// Routes drop malformed points first; a route survives only if at least two
// valid points remain. Extra points beyond the cap are trimmed, not fatal.
function cleanRoutes(src: unknown): CartRoute[] {
  const out: CartRoute[] = [];
  if (!Array.isArray(src)) return out;
  const seen = new Set<string>();
  for (const r of src) {
    if (out.length >= CONFIG_LIMITS.routes) break;
    if (!isRec(r) || !isId(r.id) || !Array.isArray(r.points)) continue;
    if (seen.has(r.id)) continue;
    const points: RoutePoint[] = [];
    for (const pt of r.points) {
      if (points.length >= CONFIG_LIMITS.routePoints.max) break;
      if (!isRec(pt) || !finite(pt.u) || !finite(pt.v)) continue;
      // A bridge binding only survives with both halves present; the scene
      // ignores one that names a prop that is no longer there.
      const bridgeId = isId(pt.bridgeId) ? pt.bridgeId : null;
      const bridgeEnd = pt.bridgeEnd === 0 || pt.bridgeEnd === 1 ? pt.bridgeEnd : null;
      const bound = bridgeId !== null && bridgeEnd !== null;
      points.push({
        u: num(pt.u, 0.5, 0, 1),
        v: num(pt.v, 0.5, 0, 1),
        bridgeId: bound ? bridgeId : null,
        bridgeEnd: bound ? bridgeEnd : null,
      });
    }
    if (points.length < CONFIG_LIMITS.routePoints.min) continue;
    seen.add(r.id);
    out.push({
      id: r.id,
      points,
      closed: bool(r.closed, false),
      carts: int(r.carts, 1, 0, 8),
      speed: num(r.speed, 1, 0.05, 4),
      // the yard is validated as an id only; the scene ignores one that does
      // not point at a placed cartYard prop, so a deleted yard cannot break
      // a route
      yardId: isId(r.yardId) ? r.yardId : null,
      chargeSeconds: num(r.chargeSeconds, 8, 1, 120),
    });
  }
  return out;
}

function cleanStroke(src: unknown): PaintStroke | null {
  if (!isRec(src) || !isPaintLayer(src.layer) || !finite(src.radius) || !Array.isArray(src.points)) return null;
  const points: [number, number][] = [];
  for (const pt of src.points) {
    if (points.length >= CONFIG_LIMITS.strokePoints.max) break;
    const pair = strokePoint(pt);
    if (pair) points.push(pair);
  }
  if (points.length < CONFIG_LIMITS.strokePoints.min) return null;
  return {
    layer: src.layer,
    erase: bool(src.erase, false),
    radius: num(src.radius, 0.3, 0.02, 3),
    hardness: num(src.hardness, 0.5, 0, 1),
    points,
  };
}

function cleanPaintStyle(src: unknown): PaintStyle {
  const s = rec(src);
  const d = DEFAULT_PAINT_STYLE;
  return {
    water: hex(s.water, d.water),
    waterDeep: hex(s.waterDeep, d.waterDeep),
    green: hex(s.green, d.green),
    fairway: hex(s.fairway, d.fairway),
    sand: hex(s.sand, d.sand),
    grassSource: uvPair(s.grassSource) ?? [...d.grassSource],
    bushSource: uvPair(s.bushSource) ?? [...d.bushSource],
    waterMotion: num(s.waterMotion, d.waterMotion, 0, 1),
  };
}

function cleanPaint(src: unknown): PaintConfig {
  const p = rec(src);
  const strokes: PaintStroke[] = [];
  if (Array.isArray(p.strokes)) {
    for (const s of p.strokes) {
      if (strokes.length >= CONFIG_LIMITS.strokes) break;
      const stroke = cleanStroke(s);
      if (stroke) strokes.push(stroke);
    }
  }
  // normalisePaintOrder guarantees all six layers appear exactly once, so a
  // stale or hand-edited order can never drop one out of the stack
  return { strokes, style: cleanPaintStyle(p.style), order: normalisePaintOrder(p.order) };
}

// A scatter stroke drops tree models along its path. Only the path and the
// brush settings are stored; the models themselves are rebuilt from the seed,
// so the file stays small no matter how many trees a stroke plants.
function cleanScatterStroke(src: unknown): ScatterStroke | null {
  if (!isRec(src) || !isTreeSpecies(src.species) || !Array.isArray(src.points)) return null;
  const points: [number, number][] = [];
  for (const pt of src.points) {
    if (points.length >= CONFIG_LIMITS.strokePoints.max) break;
    const pair = strokePoint(pt);
    if (pair) points.push(pair);
  }
  if (points.length < CONFIG_LIMITS.strokePoints.min) return null;
  return {
    species: src.species,
    erase: bool(src.erase, false),
    radius: num(src.radius, 0.4, 0.05, 4),
    density: num(src.density, 6, 0.2, 200),
    size: num(src.size, 1, 0.1, 6),
    sizeJitter: num(src.sizeJitter, 0.3, 0, 1),
    seed: int(src.seed, 1, 0, 2147483647),
    points,
  };
}

function cleanScatter(src: unknown): ScatterConfig {
  const p = rec(src);
  const strokes: ScatterStroke[] = [];
  if (Array.isArray(p.strokes)) {
    for (const s of p.strokes) {
      if (strokes.length >= CONFIG_LIMITS.scatterStrokes) break;
      const stroke = cleanScatterStroke(s);
      if (stroke) strokes.push(stroke);
    }
  }
  return { strokes };
}

function cleanEnv(src: unknown): EnvConfig {
  const e = rec(src);
  const d = DEFAULT_ENV;
  return {
    sunAzimuth: num(e.sunAzimuth, d.sunAzimuth, 0, 360),
    sunElevation: num(e.sunElevation, d.sunElevation, 10, 85),
    shadowOpacity: num(e.shadowOpacity, d.shadowOpacity, 0, 1),
    exposure: num(e.exposure, d.exposure, 0.3, 2),
    bloom: num(e.bloom, d.bloom, 0, 1),
    vignette: num(e.vignette, d.vignette, 0, 1),
    ambientOcclusion: num(e.ambientOcclusion, d.ambientOcclusion, 0, 1),
    skyTop: hex(e.skyTop, d.skyTop),
    skyHorizon: hex(e.skyHorizon, d.skyHorizon),
    fogDensity: num(e.fogDensity, d.fogDensity, 0, 1),
  };
}

/* ---------- public API ---------- */

export function cleanConfig(body: unknown): CleanResult {
  if (!isRec(body)) return { ok: false, error: 'Config must be a JSON object' };

  const camera = rec(body.camera);
  const position = vec3(camera.position);
  const target = vec3(camera.target);
  if (!position || !target) {
    return { ok: false, error: 'camera.position and camera.target must be [x, y, z] number triples' };
  }

  const markers = cleanMarkers(body.markers);
  const tees = cleanMarkers(body.tees);
  if (!markers || !tees) {
    return { ok: false, error: `markers and tees must each contain exactly ${CONFIG_LIMITS.holes} entries` };
  }

  const config: MapConfig = {
    camera: { position, target },
    lens: cleanLens(body.lens),
    markers,
    tees,
    holeViews: cleanHoleViews(body.holeViews),
    terrain: cleanTerrain(body.terrain),
    trees: cleanTrees(body.trees),
    props: cleanProps(body.props),
    routes: cleanRoutes(body.routes),
    paint: cleanPaint(body.paint),
    scatter: cleanScatter(body.scatter),
    env: cleanEnv(body.env),
  };
  return { ok: true, config };
}

// Pretty-prints with 2 spaces, except paint.strokes which is written one
// stroke per line so a few thousand strokes do not turn the file into a
// wall of single numbers. Returns the text with a trailing newline.
export function serialiseConfig(config: MapConfig): string {
  const strokes = config.paint.strokes;
  const scatter = config.scatter.strokes;

  // The placeholder must appear exactly once. Cleaned strings are limited to
  // ids and hex colours, so a random token cannot collide, but check anyway.
  let token = '';
  let scatterToken = '';
  let quoted = '';
  let scatterQuoted = '';
  let json = '';
  for (let attempt = 0; attempt < 8; attempt++) {
    token = `__paint_strokes_${Math.random().toString(36).slice(2)}_${attempt}__`;
    scatterToken = `__scatter_strokes_${Math.random().toString(36).slice(2)}_${attempt}__`;
    quoted = JSON.stringify(token);
    scatterQuoted = JSON.stringify(scatterToken);
    json = JSON.stringify(
      {
        camera: config.camera,
        lens: config.lens,
        markers: config.markers,
        tees: config.tees,
        holeViews: config.holeViews,
        terrain: config.terrain,
        trees: config.trees,
        props: config.props,
        routes: config.routes,
        paint: { strokes: token, style: config.paint.style, order: config.paint.order },
        scatter: { strokes: scatterToken },
        env: config.env,
      },
      null,
      2,
    );
    const first = json.indexOf(quoted);
    const firstScatter = json.indexOf(scatterQuoted);
    const uniquePaint = first !== -1 && first === json.lastIndexOf(quoted);
    const uniqueScatter = firstScatter !== -1 && firstScatter === json.lastIndexOf(scatterQuoted);
    if (uniquePaint && uniqueScatter) break;
    quoted = '';
    scatterQuoted = '';
  }
  if (!quoted || !scatterQuoted) {
    throw new Error('serialiseConfig could not place unique stroke placeholders');
  }

  // one stroke per line: readable without turning the file into a wall of
  // single numbers
  const asLines = (list: unknown[]) =>
    list.length === 0
      ? '[]'
      : '[\n' + list.map((s) => '      ' + JSON.stringify(s)).join(',\n') + '\n    ]';
  // Function replacer so "$" sequences inside the block are never interpreted.
  const out =
    json.replace(quoted, () => asLines(strokes)).replace(scatterQuoted, () => asLines(scatter)) + '\n';

  let parsed: unknown;
  try {
    parsed = JSON.parse(out);
  } catch {
    throw new Error('serialiseConfig produced invalid JSON');
  }
  if (
    !isRec(parsed) ||
    !isRec(parsed.paint) ||
    !Array.isArray(parsed.paint.strokes) ||
    parsed.paint.strokes.length !== strokes.length ||
    !isRec(parsed.scatter) ||
    !Array.isArray(parsed.scatter.strokes) ||
    parsed.scatter.strokes.length !== scatter.length
  ) {
    throw new Error('serialiseConfig lost a stroke list during formatting');
  }
  return out;
}

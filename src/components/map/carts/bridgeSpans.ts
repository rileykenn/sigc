import { markerToWorld, type CartRoute, type PropPlacement } from '@/data/holeMarkers';
import {
  BRIDGE_DECK_HALF,
  BRIDGE_DECK_HALF_WIDTH,
  bridgeDeckPitch,
  bridgeDeckY,
} from '../props/Bridge';
import { MODEL_OFFSET } from '../props/PropModel';
import { ROUTE_Y } from './routeCurve';

// The bridges a route actually crosses, and the maths that lifts a cart onto
// the deck as it drives over one.
//
// A route opts in by having a point snapped to a bridge end, which is what the
// route editor writes. Only bridges named that way are considered, so a route
// that merely passes near an unrelated bridge is left on the ground.

export type BridgeSpan = {
  // centre of the bridge in world space
  x: number;
  z: number;
  // rotation of the deck about Y; the deck runs along the local x axis
  yaw: number;
  scale: number;
  // half the drivable span and half the deck width, already scaled
  halfLen: number;
  halfWidth: number;
};

export type DeckHit = {
  // height of the deck surface at this point
  y: number;
  // slope along the direction of travel, as a pitch in radians
  pitch: number;
  // 0 at the very edge of the deck, 1 well inside it, for easing on and off
  blend: number;
};

// Every bridge some point of this route is bound to. Duplicate bindings (both
// ends snapped, which is the normal case) collapse to one span.
export function buildBridgeSpans(route: CartRoute, props: PropPlacement[]): BridgeSpan[] {
  const ids = new Set<string>();
  for (const p of route.points) if (p.bridgeId && p.bridgeEnd != null) ids.add(p.bridgeId);
  if (ids.size === 0) return [];

  const spans: BridgeSpan[] = [];
  for (const prop of props) {
    if (prop.kind !== 'bridge' || !ids.has(prop.id)) continue;
    const [ox, , oz] = markerToWorld(prop);
    const [dx, , dz] = MODEL_OFFSET.bridge;
    const c = Math.cos(prop.rotation);
    const s = Math.sin(prop.rotation);
    // the model offset is in the bridge's own frame, so rotate it too
    const cx = ox + prop.scale * (dx * c + dz * s);
    const cz = oz + prop.scale * (-dx * s + dz * c);
    spans.push({
      x: cx,
      z: cz,
      yaw: prop.rotation,
      scale: prop.scale,
      halfLen: BRIDGE_DECK_HALF * prop.scale,
      halfWidth: BRIDGE_DECK_HALF_WIDTH * prop.scale,
    });
  }
  return spans;
}

// How far off the deck's centre line a cart may be and still count as on it.
// A little slack, because the route curve is smooth and will not run exactly
// down the middle of the planks.
const WIDTH_SLACK = 2.2;
// Fraction of the half span used to ease the lift on and off at each end, so
// a cart rolls onto the deck rather than stepping up onto it.
const EDGE_EASE = 0.22;

// Deck height and slope under a world point, or null when the point is not
// over any of this route's bridges. forwardX and forwardZ are the cart's
// travel direction, used to give the pitch the right sign.
export function sampleDeck(
  spans: BridgeSpan[],
  x: number,
  z: number,
  forwardX: number,
  forwardZ: number
): DeckHit | null {
  for (let i = 0; i < spans.length; i++) {
    const span = spans[i];
    const c = Math.cos(span.yaw);
    const s = Math.sin(span.yaw);
    // world to the bridge's own frame: the inverse of the placement rotation
    const rx = x - span.x;
    const rz = z - span.z;
    const lx = rx * c - rz * s;
    const lz = rx * s + rz * c;
    if (Math.abs(lx) > span.halfLen) continue;
    if (Math.abs(lz) > span.halfWidth * WIDTH_SLACK) continue;

    // ease the lift in over the first and last slice of the span
    const t = 1 - Math.abs(lx) / span.halfLen;
    const e = Math.min(1, t / EDGE_EASE);
    const blend = e * e * (3 - 2 * e);

    const localX = lx / span.scale;
    const deckY = ROUTE_Y + (bridgeDeckY(localX) - bridgeDeckY(BRIDGE_DECK_HALF)) * span.scale;

    // the deck's downhill direction in world space, along the local +x axis
    const axisX = c;
    const axisZ = -s;
    const along = forwardX * axisX + forwardZ * axisZ;
    const sign = along >= 0 ? 1 : -1;
    // nose up going uphill: pitch is negative on the climb
    const pitch = -bridgeDeckPitch(localX) * sign;

    return { y: deckY, pitch, blend };
  }
  return null;
}

import * as THREE from 'three';
import { markerToWorld, type CartRoute, type PropPlacement } from '@/data/holeMarkers';
import { CART_YARD_APPROACH, CART_YARD_BAYS, type CartBay } from '../props/CartYard';
import { MODEL_OFFSET } from '../props/PropModel';
import { ROUTE_Y } from './routeCurve';

// Where a cart leaves its route to charge, and the path it takes in and out.
//
// A dock is built once per cart from three fixed points: the spot on the route
// closest to the yard's approach, the approach itself, and the bay. The cart
// drives that curve forward to park and backward to rejoin, so it always
// returns to the exact arc position it left from and the route it was on is
// never disturbed.

export type Dock = {
  // arc-length fraction of the route where the cart peels off and rejoins
  exitU: number;
  // in-and-out path: route point, approach, bay
  curve: THREE.CatmullRomCurve3;
  length: number;
  // yaw the cart holds while parked, in world space
  parkedYaw: number;
};

// Local yard point to world, honouring the prop's placement. PropModel wraps
// every model in a centring offset, so that has to be applied before the
// prop's own rotation and scale or the bays would sit off the paving.
function yardToWorld(prop: PropPlacement, local: { x: number; z: number }): THREE.Vector3 {
  const [ox, , oz] = markerToWorld(prop);
  const [dx, , dz] = MODEL_OFFSET[prop.kind];
  const c = Math.cos(prop.rotation);
  const s = Math.sin(prop.rotation);
  const x = (local.x + dx) * prop.scale;
  const z = (local.z + dz) * prop.scale;
  // the group rotates about Y, so x and z mix the usual way
  return new THREE.Vector3(ox + x * c + z * s, ROUTE_Y, oz - x * s + z * c);
}

// Walks the curve looking for the sample nearest the target. Coarse then fine,
// which is plenty for placing a turn-off and far cheaper than a real solve.
function nearestU(curve: THREE.CatmullRomCurve3, target: THREE.Vector3, coarse = 240): number {
  const point = new THREE.Vector3();
  let bestU = 0;
  let bestD = Infinity;
  for (let i = 0; i <= coarse; i++) {
    const u = i / coarse;
    curve.getPointAt(u, point);
    const d = point.distanceToSquared(target);
    if (d < bestD) {
      bestD = d;
      bestU = u;
    }
  }
  const span = 1 / coarse;
  for (let i = -10; i <= 10; i++) {
    const u = Math.min(1, Math.max(0, bestU + (i / 10) * span));
    curve.getPointAt(u, point);
    const d = point.distanceToSquared(target);
    if (d < bestD) {
      bestD = d;
      bestU = u;
    }
  }
  return bestU;
}

// Builds the dock for one cart, or null when the route has no usable yard.
// bayIndex is taken modulo the number of bays, so more carts than bays simply
// share and queue rather than stacking on one spot.
export function buildDock(
  route: CartRoute,
  curve: THREE.CatmullRomCurve3,
  yard: PropPlacement | undefined,
  bayIndex: number
): Dock | null {
  if (!yard || yard.kind !== 'cartYard' || CART_YARD_BAYS.length === 0) return null;
  const bay: CartBay = CART_YARD_BAYS[((bayIndex % CART_YARD_BAYS.length) + CART_YARD_BAYS.length) % CART_YARD_BAYS.length];

  const approachWorld = yardToWorld(yard, CART_YARD_APPROACH);
  const bayWorld = yardToWorld(yard, bay);
  const exitU = nearestU(curve, approachWorld);
  const exitPoint = curve.getPointAt(exitU, new THREE.Vector3());

  // A yard parked far from the route would send carts across the course, so
  // ignore one that is not plausibly beside it.
  if (exitPoint.distanceTo(approachWorld) > 6) return null;

  const dock = new THREE.CatmullRomCurve3([exitPoint, approachWorld, bayWorld], false, 'centripetal');
  dock.arcLengthDivisions = 120;

  // The bay yaw is in the yard's local frame; the prop's own rotation turns it.
  const parkedYaw = bay.yaw + yard.rotation;

  return { exitU, curve: dock, length: dock.getLength(), parkedYaw };
}

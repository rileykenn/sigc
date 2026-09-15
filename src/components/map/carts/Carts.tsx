'use client';

import { useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { CartRoute, PropPlacement } from '@/data/holeMarkers';
import { buildDock, type Dock } from './docking';
import { buildBridgeSpans, sampleDeck, type BridgeSpan } from './bridgeSpans';
import GolfCart, { WHEEL_RADIUS, WHEEL_Z, type GolfCartHandle } from './GolfCart';
import { ROUTE_Y, useRouteCurves } from './routeCurve';

// Golf carts driving the configured routes. Closed routes loop; open routes
// drive to the end, pause, turn around on the spot and drive back.

// seconds a cart spends turning around at the end of an open route
const TURN_PAUSE = 1;
// carts crawl into and out of the bay rather than driving at route speed
const DOCK_SPEED = 0.55;
// bank into turns: roll per rad/s of yaw rate, clamped
const MAX_BANK = 0.08;
const BANK_GAIN = 0.11;
// curvature (rad per world unit) where the cart starts slowing, and where it
// reaches its slowest, as a fraction of route speed
const TIGHT_START = 1.2;
const TIGHT_FULL = 4;
const TIGHT_SPEED = 0.6;
// half the arc-length window (as a fraction of the route) used to estimate
// the tangent with a central difference
const TANGENT_STEP = 0.0025;
// body bob: radians of phase per unit travelled and the peak lift
const BOB_FREQ = 55;
const BOB_AMP = 0.0012;

type CartsProps = {
  routes: CartRoute[];
  // placed props, so a route can find the cart yard it recharges at
  props: PropPlacement[];
  frozen: boolean;
};

function wrapAngle(a: number) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

// Signed gap between two arc fractions. A closed route wraps, so 0.99 and
// 0.01 are close together, not a lap apart.
function wrapU(d: number, closed: boolean) {
  if (!closed) return d;
  let v = d % 1;
  if (v > 0.5) v -= 1;
  if (v < -0.5) v += 1;
  return v;
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Position and forward direction at arc-length fraction u, written into the
// provided vectors so nothing is allocated per frame.
function sampleCurve(
  curve: THREE.CatmullRomCurve3,
  closed: boolean,
  u: number,
  pos: THREE.Vector3,
  tan: THREE.Vector3,
  a: THREE.Vector3,
  b: THREE.Vector3
) {
  curve.getPointAt(u, pos);
  let ua = u - TANGENT_STEP;
  let ub = u + TANGENT_STEP;
  if (closed) {
    ua = (ua + 1) % 1;
    ub = ub % 1;
  } else {
    ua = Math.max(0, ua);
    ub = Math.min(1, ub);
  }
  curve.getPointAt(ua, a);
  curve.getPointAt(ub, b);
  tan.subVectors(b, a);
  tan.y = 0;
  if (tan.lengthSq() < 1e-12) tan.set(0, 0, 1);
  else tan.normalize();
}

// A cart is either running its route, driving into or out of a charging bay,
// or sitting in one. Docking never moves the cart along the route, so it
// always rejoins exactly where it left.
type CartMode = 'route' | 'dockIn' | 'charging' | 'dockOut';

type CartState = {
  curve: THREE.CatmullRomCurve3 | null;
  length: number;
  mode: CartMode;
  // distance along the dock curve while docking
  dockDist: number;
  // seconds left on charge
  charge: number;
  // true once this lap's turn-off has been passed, so a cart docks once a lap
  docked: boolean;
  // arc-length distance from the start of the route
  dist: number;
  // travel direction along the route (open routes flip at each end)
  dir: 1 | -1;
  // seconds left in the turnaround, 0 while driving
  pause: number;
  turnFrom: number;
  heading: number;
  // true until the heading has been read from the curve once
  snap: boolean;
  roll: number;
  speedScale: number;
  bobPhase: number;
  // current lift and tilt from riding a bridge deck, eased toward the target
  deckY: number;
  deckPitch: number;
};

type CartRunnerProps = {
  route: CartRoute;
  curve: THREE.CatmullRomCurve3;
  dock: Dock | null;
  spans: BridgeSpan[];
  index: number;
  count: number;
  variant: number;
  frozen: boolean;
};

function CartRunner({ route, curve, dock, spans, index, count, variant, frozen }: CartRunnerProps) {
  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const cart = useRef<GolfCartHandle>(null);
  const tmp = useMemo(
    () => ({ pos: new THREE.Vector3(), tan: new THREE.Vector3(), a: new THREE.Vector3(), b: new THREE.Vector3() }),
    []
  );
  const state = useRef<CartState>({
    curve: null,
    length: 0,
    mode: 'route',
    dockDist: 0,
    charge: 0,
    docked: false,
    dist: 0,
    dir: 1,
    pause: 0,
    turnFrom: 0,
    heading: 0,
    snap: true,
    roll: 0,
    speedScale: 1,
    bobPhase: 0,
    deckY: 0,
    deckPitch: 0,
  });

  useFrame((_, rawDelta) => {
    const rootObj = root.current;
    const bodyObj = body.current;
    const handle = cart.current;
    if (!rootObj || !bodyObj || !handle) return;
    const s = state.current;

    // (re)initialise when the curve changes: new carts start at their even
    // offset, existing carts keep their fraction of the way round
    if (s.curve !== curve) {
      const length = curve.getLength();
      s.dist = s.curve && s.length > 0 ? (s.dist / s.length) * length : (index / Math.max(1, count)) * length;
      s.curve = curve;
      s.length = length;
      s.pause = 0;
      s.snap = true;
      s.mode = 'route';
      s.dockDist = 0;
      s.charge = 0;
      s.docked = false;
    }
    const length = s.length;
    if (!(length > 0)) return;

    if (frozen) {
      // reduced motion: park the carts at their start offsets facing along the route
      const u = (index / Math.max(1, count)) % 1;
      sampleCurve(curve, route.closed, u, tmp.pos, tmp.tan, tmp.a, tmp.b);
      rootObj.position.copy(tmp.pos);
      rootObj.rotation.y = Math.atan2(tmp.tan.x, tmp.tan.z);
      bodyObj.position.y = 0;
      bodyObj.rotation.set(0, 0, 0);
      return;
    }

    const delta = Math.min(rawDelta, 0.1);
    let travelled = 0;
    let rollTarget = 0;
    let speedTarget = 1;
    let wheelSpin = 0;

    if (dock && s.mode !== 'route') {
      // Driving the dock curve: forward on the way in, backward on the way
      // out, so the cart retraces its own path and lands back on the route
      // facing the way it was going.
      if (s.mode === 'charging') {
        s.charge = Math.max(0, s.charge - delta);
        dock.curve.getPointAt(1, tmp.pos);
        // ease onto the bay heading rather than snapping to it
        const dh = wrapAngle(dock.parkedYaw - s.heading);
        s.heading += dh * (1 - Math.pow(0.01, delta));
        if (s.charge === 0) {
          s.mode = 'dockOut';
          s.dockDist = dock.length;
        }
      } else {
        const speed = route.speed * DOCK_SPEED;
        const step = speed * delta;
        const inbound = s.mode === 'dockIn';
        s.dockDist = inbound ? s.dockDist + step : s.dockDist - step;
        travelled = step;
        wheelSpin = inbound ? step : -step;
        s.bobPhase += step * BOB_FREQ;

        if (inbound && s.dockDist >= dock.length) {
          s.dockDist = dock.length;
          s.mode = 'charging';
          s.charge = route.chargeSeconds;
        } else if (!inbound && s.dockDist <= 0) {
          s.dockDist = 0;
          s.mode = 'route';
        }

        const du = THREE.MathUtils.clamp(s.dockDist / dock.length, 0, 1);
        dock.curve.getPointAt(du, tmp.pos);
        // tangent by central difference, flipped when reversing out
        const ua = Math.max(0, du - 0.02);
        const ub = Math.min(1, du + 0.02);
        dock.curve.getPointAt(ua, tmp.a);
        dock.curve.getPointAt(ub, tmp.b);
        tmp.tan.subVectors(tmp.b, tmp.a);
        tmp.tan.y = 0;
        if (tmp.tan.lengthSq() < 1e-12) tmp.tan.set(0, 0, 1);
        else tmp.tan.normalize();
        const sign = inbound ? 1 : -1;
        const target = Math.atan2(tmp.tan.x * sign, tmp.tan.z * sign);
        const dh = wrapAngle(target - s.heading);
        s.heading += dh * (1 - Math.pow(0.0005, delta));
        rollTarget = THREE.MathUtils.clamp(-(dh / Math.max(delta, 1e-4)) * BANK_GAIN, -MAX_BANK, MAX_BANK);
      }
    } else if (s.pause > 0) {
      // turning around on the spot at the end of an open route
      s.pause = Math.max(0, s.pause - delta);
      const p = 1 - s.pause / TURN_PAUSE;
      const eased = 0.5 - 0.5 * Math.cos(Math.PI * p);
      const next = s.turnFrom + Math.PI * eased;
      // the outer wheels roll a little as the cart pivots
      wheelSpin = (next - s.heading) * WHEEL_Z;
      s.heading = next;
      if (s.pause === 0) s.dir = s.dir === 1 ? -1 : 1;
      sampleCurve(curve, route.closed, s.dist / length, tmp.pos, tmp.tan, tmp.a, tmp.b);
    } else {
      const speed = route.speed * s.speedScale;
      travelled = speed * delta;
      let reachedEnd = false;
      if (route.closed) {
        s.dist = (s.dist + travelled) % length;
      } else {
        let next = s.dist + s.dir * travelled;
        if (next >= length) {
          travelled = length - s.dist;
          next = length;
          reachedEnd = true;
        } else if (next <= 0) {
          travelled = s.dist;
          next = 0;
          reachedEnd = true;
        }
        s.dist = next;
      }

      sampleCurve(curve, route.closed, s.dist / length, tmp.pos, tmp.tan, tmp.a, tmp.b);
      const target = Math.atan2(tmp.tan.x * s.dir, tmp.tan.z * s.dir);
      if (s.snap) {
        s.heading = target;
        s.snap = false;
      }
      const dh = wrapAngle(target - s.heading);
      s.heading = target;
      if (travelled > 1e-5) {
        // curvature from heading change per unit distance: slow on tight bends
        const curvature = Math.abs(dh) / travelled;
        speedTarget = 1 - (1 - TIGHT_SPEED) * smoothstep(TIGHT_START, TIGHT_FULL, curvature);
        // lean into the turn by the yaw rate
        rollTarget = THREE.MathUtils.clamp(-(dh / delta) * BANK_GAIN, -MAX_BANK, MAX_BANK);
      }
      wheelSpin = travelled;
      s.bobPhase += travelled * BOB_FREQ;
      if (reachedEnd) {
        // start the turnaround from the heading the cart arrived with
        s.pause = TURN_PAUSE;
        s.turnFrom = s.heading;
      }

      if (dock) {
        // Peel off when the cart passes the turn-off. The window is the
        // distance covered this frame, so it triggers exactly once however
        // fast the route runs, and the docked flag keeps it to one visit per
        // lap rather than re-triggering while the cart sits on the spot.
        const u = s.dist / length;
        const gap = Math.abs(wrapU(u - dock.exitU, route.closed));
        const window = Math.max(travelled / length, 1e-4) * 1.5;
        if (gap <= window) {
          if (!s.docked) {
            s.docked = true;
            s.mode = 'dockIn';
            s.dockDist = 0;
          }
        } else if (gap > window * 4) {
          s.docked = false;
        }
      }
    }

    // smoothing so the bank and the slow-down never snap
    s.roll += (rollTarget - s.roll) * (1 - Math.pow(0.02, delta));
    s.speedScale += (speedTarget - s.speedScale) * (1 - Math.pow(0.05, delta));

    rootObj.position.copy(tmp.pos);
    rootObj.rotation.y = s.heading;

    // Riding a bridge: lift the cart onto the deck and tilt it to the slope.
    // Both are damped, so the transition at each abutment is a roll-on rather
    // than a step, and a cart that is not over a deck settles back to zero.
    let targetLift = 0;
    let targetPitch = 0;
    if (spans.length > 0) {
      const hit = sampleDeck(spans, tmp.pos.x, tmp.pos.z, Math.sin(s.heading), Math.cos(s.heading));
      if (hit) {
        targetLift = (hit.y - ROUTE_Y) * hit.blend;
        targetPitch = hit.pitch * hit.blend;
      }
    }
    const k = 1 - Math.pow(0.0001, delta);
    s.deckY += (targetLift - s.deckY) * k;
    s.deckPitch += (targetPitch - s.deckPitch) * k;
    rootObj.position.y += s.deckY;

    // speed-dependent bob: taller and quicker the faster the cart goes
    const bobStrength = THREE.MathUtils.clamp((route.speed * s.speedScale) / 0.6, 0, 1);
    bodyObj.position.y = Math.abs(Math.sin(s.bobPhase)) * BOB_AMP * bobStrength;
    bodyObj.rotation.set(Math.sin(s.bobPhase) * 0.006 * bobStrength + s.deckPitch, 0, s.roll);

    const spin = wheelSpin / WHEEL_RADIUS;
    if (spin !== 0) {
      for (let i = 0; i < handle.wheels.length; i++) handle.wheels[i].rotation.x += spin;
    }
  });

  return (
    <group ref={root}>
      <group ref={body}>
        <GolfCart ref={cart} variant={variant} />
      </group>
    </group>
  );
}

function RouteCarts({
  route,
  curve,
  yard,
  props,
  variantBase,
  frozen,
}: {
  route: CartRoute;
  curve: THREE.CatmullRomCurve3;
  yard: PropPlacement | undefined;
  props: PropPlacement[];
  variantBase: number;
  frozen: boolean;
}) {
  const count = Math.max(0, Math.floor(route.carts));

  // the bridges this route is actually bound to, rebuilt only when the route
  // bindings or the placed props change
  const spans = useMemo(() => buildBridgeSpans(route, props), [route, props]);

  // One dock per cart, each aimed at its own bay. Rebuilt only when the route
  // shape, the yard placement or the cart count actually changes.
  const docks = useMemo(() => {
    const out: (Dock | null)[] = [];
    for (let i = 0; i < count; i++) out.push(buildDock(route, curve, yard, i));
    return out;
  }, [route, curve, yard, count]);

  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        // keyed on the count so a change re-spaces every cart evenly
        <CartRunner
          key={`${count}-${i}`}
          route={route}
          curve={curve}
          dock={docks[i] ?? null}
          spans={spans}
          index={i}
          count={count}
          variant={variantBase + i}
          frozen={frozen}
        />
      ))}
    </>
  );
}

export default function Carts({ routes, props, frozen }: CartsProps) {
  const curves = useRouteCurves(routes);
  const yards = useMemo(() => {
    const map = new Map<string, PropPlacement>();
    for (const p of props) if (p.kind === 'cartYard') map.set(p.id, p);
    return map;
  }, [props]);

  // every cart on the map gets its own variant, counted across routes
  const nodes: ReactNode[] = [];
  let variantBase = 0;
  for (const route of routes) {
    const curve = curves.get(route.id);
    if (!curve) continue;
    nodes.push(
      <RouteCarts
        key={route.id}
        route={route}
        curve={curve}
        yard={route.yardId ? yards.get(route.yardId) : undefined}
        props={props}
        variantBase={variantBase}
        frozen={frozen}
      />
    );
    variantBase += Math.max(0, Math.floor(route.carts));
  }

  return <>{nodes}</>;
}

import { useMemo } from 'react';
import * as THREE from 'three';
import { markerToWorld, type CartRoute } from '@/data/holeMarkers';

// Cart routes are polylines in normalised map space. The editor draws them
// and the carts drive them, so both go through the same curve builder here.

// Height of the ground plane; routes sit exactly on it.
export const ROUTE_Y = 0.015;

// The geometric part of a route, the only thing a curve depends on.
export type RouteCurveSource = Pick<CartRoute, 'id' | 'closed' | 'points'>;

// Builds a smooth curve through the route's points, or null when the route
// has fewer than two points and therefore no path to follow.
export function routeToCurve(route: Pick<CartRoute, 'closed' | 'points'>): THREE.CatmullRomCurve3 | null {
  if (route.points.length < 2) return null;
  const points = route.points.map((p) => {
    const [x, , z] = markerToWorld(p);
    return new THREE.Vector3(x, ROUTE_Y, z);
  });
  const curve = new THREE.CatmullRomCurve3(points, route.closed, 'centripetal');
  // finer arc-length table for long routes so getPointAt stays uniform
  curve.arcLengthDivisions = Math.max(200, route.points.length * 48);
  return curve;
}

// Evenly spaced points along the curve for drawing a route line. Returns
// segments + 1 points; for closed curves the last point repeats the first.
export function sampleRoute(curve: THREE.CatmullRomCurve3, segments = 96): THREE.Vector3[] {
  return curve.getSpacedPoints(Math.max(1, Math.floor(segments)));
}

// Serialises everything the curves depend on (id, closed flag, points) so
// unrelated edits such as speed or cart count do not rebuild them.
export function routeCurvesKey(routes: CartRoute[]): string {
  return JSON.stringify(
    routes.map((r): RouteCurveSource => ({ id: r.id, closed: r.closed, points: r.points }))
  );
}

// Shared curves for the editor and the carts, memoised on routeCurvesKey.
// The memo rebuilds from the key itself so its inputs are exactly its deps.
export function useRouteCurves(routes: CartRoute[]): Map<string, THREE.CatmullRomCurve3> {
  const key = routeCurvesKey(routes);
  return useMemo(() => {
    const sources = JSON.parse(key) as RouteCurveSource[];
    const curves = new Map<string, THREE.CatmullRomCurve3>();
    for (const source of sources) {
      const curve = routeToCurve(source);
      if (curve) curves.set(source.id, curve);
    }
    return curves;
  }, [key]);
}

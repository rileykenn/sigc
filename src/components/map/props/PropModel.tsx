'use client';

import type { PropKind } from '@/data/holeMarkers';
import Bridge, { BRIDGE_FOOTPRINT } from './Bridge';
import CartYard, { CART_YARD_FOOTPRINT } from './CartYard';
import Clubhouse, { CLUBHOUSE_FOOTPRINT } from './Clubhouse';
import PracticeGreen, { PRACTICE_GREEN_FOOTPRINT } from './PracticeGreen';

// Registry for the placeable models. Everything the props layer needs to know
// about a kind lives here: how to render it, how big it is at scale 1 and what
// to call it in the editor.

export type PropFootprint = { w: number; d: number; h: number };

export const PROP_FOOTPRINTS: Record<PropKind, PropFootprint> = {
  // real extents, which run a little past the nominal footprint constants
  clubhouse: CLUBHOUSE_FOOTPRINT,
  bridge: { w: 0.63, d: BRIDGE_FOOTPRINT.d, h: 0.13 },
  cartYard: CART_YARD_FOOTPRINT,
  practiceGreen: PRACTICE_GREEN_FOOTPRINT,
};

// Correction for any model not built around its own origin, so the drag gizmo,
// the selection ring and the saved u/v all agree with what the eye sees. Every
// model currently centres itself, so these are all zero; the hook stays because
// a model that cannot centre itself would otherwise drift silently.
export const MODEL_OFFSET: Record<PropKind, [number, number, number]> = {
  clubhouse: [0, 0, 0],
  bridge: [0, 0, 0],
  cartYard: [0, 0, 0],
  practiceGreen: [0, 0, 0],
};

export const PROP_LABELS: Record<PropKind, string> = {
  clubhouse: 'Clubhouse',
  bridge: 'Bridge',
  cartYard: 'Cart yard',
  practiceGreen: 'Practice green',
};

// Radius of the selection ring drawn under a prop, in model units.
export function propRadius(kind: PropKind): number {
  const f = PROP_FOOTPRINTS[kind];
  return Math.hypot(f.w, f.d) / 2;
}

// One entry per kind, so adding a model is a single line here rather than
// another arm on a chain of ternaries.
const MODELS: Record<PropKind, () => React.JSX.Element> = {
  clubhouse: Clubhouse,
  bridge: Bridge,
  cartYard: CartYard,
  practiceGreen: PracticeGreen,
};

export default function PropModel({ kind }: { kind: PropKind }) {
  const Model = MODELS[kind];
  return (
    <group position={MODEL_OFFSET[kind]}>
      <Model />
    </group>
  );
}

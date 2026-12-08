import type { HoleRow } from '@/lib/types';

// The course's three sets of tees, in the order the club lists them: white
// first, then blue, then red. The scorecard, the hole guide, the admin and the
// 3D course map all read this list, so the names, colours and order are set
// here and nowhere else. Each tee's distances live in their own column of the
// holes table.
export type Tee = {
  id: 'white' | 'blue' | 'red';
  /** As it reads on the page: "White". */
  label: string;
  column: 'metres_white' | 'metres_blue' | 'metres_red';
  /** Classes for the small colour square shown beside the name. */
  chip: string;
  /** Shown on the 3D course map's hole card. The club asked for blue and red there. */
  onMap: boolean;
};

export const TEES: readonly Tee[] = [
  { id: 'white', label: 'White', column: 'metres_white', chip: 'border border-navy-950/40 bg-white', onMap: false },
  { id: 'blue', label: 'Blue', column: 'metres_blue', chip: 'bg-blue-700', onMap: true },
  { id: 'red', label: 'Red', column: 'metres_red', chip: 'bg-red-600', onMap: true },
];

/** A hole's distance from one set of tees, or 0 when none has been entered. */
export function metresFrom(hole: HoleRow, tee: Tee): number {
  return Number(hole[tee.column]) || 0;
}

/**
 * The tees with at least one distance entered across these holes, in order.
 * A tee the club has not measured yet stays off the page instead of showing a
 * row of zeros.
 */
export function teesWithDistances(holes: HoleRow[], tees: readonly Tee[] = TEES): Tee[] {
  return tees.filter((tee) => holes.some((hole) => metresFrom(hole, tee) > 0));
}

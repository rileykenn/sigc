'use client';

import dynamic from 'next/dynamic';
import type { MapConfig } from '@/data/holeMarkers';
import type { HoleRow } from '@/lib/types';

// The fallback matches the viewer's own loading cover exactly (dark ground,
// same wording and type), so the handover from the chunk loading to the scene
// loading is invisible rather than a flash of a different coloured screen.
const CourseMapViewer = dynamic(() => import('@/components/map/CourseMapViewer'), {
  ssr: false,
  loading: () => (
    <div className="flex min-h-[100dvh] items-center justify-center bg-navy-950">
      <p className="font-display text-2xl text-sand-50">Loading the course</p>
    </div>
  ),
});

export default function MapClient({ initialConfig, holes }: { initialConfig: MapConfig; holes: HoleRow[] }) {
  return <CourseMapViewer initialConfig={initialConfig} holes={holes} />;
}

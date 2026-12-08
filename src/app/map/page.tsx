import { getHoles } from '@/lib/content';
import { loadMapConfig } from '@/lib/mapConfig';
import MapClient from './MapClient';

// Always read the latest saved config and hole guide, so a change made in the
// Config panel or at /admin/course shows on the next visit without a redeploy.
export const dynamic = 'force-dynamic';

export default async function MapPage() {
  const [initialConfig, holes] = await Promise.all([loadMapConfig(), getHoles()]);
  return <MapClient initialConfig={initialConfig} holes={holes} />;
}

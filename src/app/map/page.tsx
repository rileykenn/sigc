import { loadMapConfig } from '@/lib/mapConfig';
import MapClient from './MapClient';

// Always read the latest saved config, so a change made in the Config panel
// shows on the next visit without a redeploy.
export const dynamic = 'force-dynamic';

export default async function MapPage() {
  return <MapClient initialConfig={await loadMapConfig()} />;
}

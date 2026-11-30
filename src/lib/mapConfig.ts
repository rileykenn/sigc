import { cleanConfig } from '@/app/api/map-config/clean';
import { defaultMapConfig, type MapConfig } from '@/data/holeMarkers';
import { publicClient, readOrFallback } from '@/lib/supabase/public';

// The live course map config. Admins save it from the Config panel on /map
// into public.map_config (one row, id 1); until that row exists, or when
// Supabase cannot be reached, the map uses the copy shipped in
// src/data/map-config.json. Stored values are cleaned again on the way out so
// a hand-edited row cannot break the scene.
export async function loadMapConfig(): Promise<MapConfig> {
  const supabase = publicClient();
  if (!supabase) return defaultMapConfig;

  const read = supabase
    .from('map_config')
    .select('config')
    .eq('id', 1)
    .maybeSingle()
    .then(({ data, error }) => {
      if (error) {
        console.error('Could not load the map config:', error.message);
        return defaultMapConfig;
      }
      if (!data) return defaultMapConfig;
      const result = cleanConfig(data.config);
      return result.ok ? result.config : defaultMapConfig;
    });

  return readOrFallback(read, defaultMapConfig);
}

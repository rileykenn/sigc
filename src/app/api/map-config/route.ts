import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { loadMapConfig } from '@/lib/mapConfig';
import { cleanConfig } from './clean';

// The map config editor on /map saves here. The config lives in
// public.map_config (see supabase/migrations/20261201000000_map_config.sql),
// so the club's admins can change the course from the live site. Saving needs
// a CMS admin session; the table's own rules enforce the same thing. All
// validation lives in ./clean.ts.

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(await loadMapConfig());
}

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Sign in to save the map' }, { status: 401 });
  }
  const { data: isAdmin, error: adminError } = await supabase.rpc('is_admin');
  if (adminError || isAdmin !== true) {
    return NextResponse.json({ error: 'This account cannot edit the map' }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be JSON' }, { status: 400 });
  }

  const result = cleanConfig(body);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  const { error } = await supabase
    .from('map_config')
    .upsert({ id: 1, config: result.config, updated_at: new Date().toISOString(), updated_by: user.id });
  if (error) {
    console.error('Could not save the map config:', error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

import { NextResponse } from 'next/server';
import fs from 'node:fs/promises';
import path from 'node:path';
import { cleanConfig, serialiseConfig } from './clean';

// Dev-only helper for the map config editor: persists the whole MapConfig
// (camera, lens, markers, tees, hole views, terrain, trees, props, routes,
// paint and environment) into src/data/map-config.json. All validation
// lives in ./clean.ts; saving is disabled in production builds.

const CONFIG_PATH = path.join(process.cwd(), 'src', 'data', 'map-config.json');

export async function GET() {
  const raw = await fs.readFile(CONFIG_PATH, 'utf8');
  return NextResponse.json(JSON.parse(raw));
}

export async function POST(req: Request) {
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: 'Config editing is disabled in production' }, { status: 403 });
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

  await fs.writeFile(CONFIG_PATH, serialiseConfig(result.config));
  return NextResponse.json({ ok: true });
}

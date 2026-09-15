import { createClient } from '@supabase/supabase-js';

// How long a public read may block a server render before we give up and use
// the local fallback data. A paused or unreachable Supabase project otherwise
// stalls the page for the full DNS/connect timeout (~7s). An AbortSignal is not
// enough on its own: a hanging getaddrinfo is not cancellable, so we race the
// whole read against a timer and abandon the in-flight request.
const READ_TIMEOUT_MS = 2500;

// Anonymous, read-only client for public pages. Returns null when the
// environment is not configured, so callers fall back to seeded content.
export function publicClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

// Resolves to `fallback` if `read` has not settled within READ_TIMEOUT_MS, or
// if it rejects. The abandoned promise is left to settle on its own.
export async function readOrFallback<T>(read: PromiseLike<T>, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expiry = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), READ_TIMEOUT_MS);
  });
  try {
    return await Promise.race([Promise.resolve(read).catch(() => fallback), expiry]);
  } finally {
    clearTimeout(timer);
  }
}

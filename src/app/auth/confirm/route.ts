import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

// Where a password reset email lands. The link carries a one-shot credential
// that has to be redeemed for a session before the person can choose a new
// password, and that redemption has to happen here rather than in a page:
// a Server Component cannot reliably set cookies, and src/proxy.ts does not
// run on /auth/*, so this handler is the only place the session can be stored.
//
// Two link shapes are accepted. `token_hash` is what the recommended email
// template sends and it works from any device. `code` is what the stock
// template sends, and it only works in the browser that asked for the reset,
// because the matching verifier is a cookie on that browser.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type');
  const code = searchParams.get('code');

  // The client writes session cookies through setAll; they are collected here
  // and attached to the redirect, so the browser is guaranteed to receive them.
  const pending: { name: string; value: string; options: CookieOptions }[] = [];
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          pending.push(...list);
        },
      },
    }
  );

  const fail = (reason: 'expired' | 'wrong-browser' | 'invalid') =>
    NextResponse.redirect(new URL(`/forgot-password?error=${reason}`, origin));

  let failure: NextResponse | null = null;

  if (tokenHash && type === 'recovery') {
    const { error } = await supabase.auth.verifyOtp({ type: 'recovery', token_hash: tokenHash });
    // An expired link and an already-used one are rejected identically, so they
    // share one message rather than risk telling someone the wrong thing.
    if (error) failure = fail(error.code === 'otp_expired' || error.status === 403 ? 'expired' : 'invalid');
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) failure = fail(error.code === 'pkce_code_verifier_not_found' ? 'wrong-browser' : 'expired');
  } else {
    failure = fail('invalid');
  }

  // Never redirect to /login on success: the session is live by now, and the
  // proxy would bounce them straight into the CMS without setting a password.
  const res = failure ?? NextResponse.redirect(new URL('/reset-password', origin));
  pending.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
  // Marks the session as "arrived via a reset link", so the proxy can hold them
  // on the reset page until they actually choose a password.
  if (!failure) res.cookies.set('sigc-recovery', '1', { path: '/', maxAge: 900, sameSite: 'lax' });
  return res;
}

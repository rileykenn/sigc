import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

export async function proxy(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  // Without Supabase configured there is no way to tell who anyone is, and
  // createServerClient throws rather than returning null. Left unhandled that
  // takes down /login and /admin with an opaque 500, which is exactly how a
  // missing environment variable presented in production. Fail closed instead:
  // /admin is refused, and /login still renders so the deployment can be
  // diagnosed from the browser.
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    console.error(
      'Supabase is not configured: set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Sign-in is disabled until then.'
    );
    if (request.nextUrl.pathname.startsWith('/admin')) {
      const to = request.nextUrl.clone();
      to.pathname = '/login';
      to.search = '?error=unconfigured';
      return NextResponse.redirect(to);
    }
    return supabaseResponse;
  }

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  // Refreshes the auth token if needed; do not run other logic before this
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;

  if (!user && pathname.startsWith('/admin')) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    return NextResponse.redirect(url);
  }

  // Signed in is not the same as allowed in: only accounts listed in
  // public.admin_users may use the CMS. The database applies the same rule to
  // every read and write through is_admin() (see
  // supabase/migrations/20261118121500_admin_allowlist.sql), so this check
  // only keeps everyone else away from screens that would fail for them
  // anyway. It fails closed: if the question cannot be answered (that
  // migration has not been run, Supabase is unreachable), the answer is no.
  let isAdmin = false;
  if (user) {
    const { data, error } = await supabase.rpc('is_admin');
    if (error) console.error('Could not check CMS access with is_admin():', error.message);
    isAdmin = !error && data === true;
  }

  if (user && !isAdmin && pathname.startsWith('/admin')) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = '?error=not-admin';
    return NextResponse.redirect(url);
  }

  // A reset link hands over a full session, so someone could click it and then
  // navigate straight into the CMS without ever choosing a new password. The
  // /auth/confirm handler sets this marker, and /reset-password clears it once
  // a password has been saved. It is a gate on finishing the flow, not a
  // security boundary: deleting the cookie only reaches an area this session is
  // already entitled to.
  if (user && pathname.startsWith('/admin') && request.cookies.get('sigc-recovery')?.value === '1') {
    const url = request.nextUrl.clone();
    url.pathname = '/reset-password';
    url.search = '';
    return NextResponse.redirect(url);
  }

  // Only admins are sent on. Anyone else signed in stays on /login, where they
  // can sign in as someone else; sending them to /admin would loop straight
  // back here.
  if (user && isAdmin && pathname === '/login') {
    const url = request.nextUrl.clone();
    const next = request.nextUrl.searchParams.get('next');
    url.pathname = next && next.startsWith('/') && !next.startsWith('//') ? next : '/admin';
    url.search = '';
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}

export const config = {
  matcher: ['/admin/:path*', '/login'],
};

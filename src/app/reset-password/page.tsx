'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, KeyRound, Loader2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

const MIN_LENGTH = 8;

const field =
  'block w-full appearance-none rounded-lg border border-navy-200 px-4 py-3 text-navy-950 placeholder-navy-300 shadow-sm focus:border-navy-500 focus:outline-none focus:ring-2 focus:ring-navy-500/30 sm:text-sm transition-colors';

// Reached from a reset link, after /auth/confirm has traded that link for a
// session. Without one there is nothing to update, so the form is not rendered.
export default function ResetPasswordPage() {
  const router = useRouter();
  const [ready, setReady] = useState<boolean | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    // getUser round-trips to Supabase, so it cannot be fooled by a stale cookie.
    createClient()
      .auth.getUser()
      .then(({ data }) => setReady(Boolean(data.user)));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < MIN_LENGTH) {
      setError(`Use at least ${MIN_LENGTH} characters.`);
      return;
    }
    if (password !== confirm) {
      setError('Those passwords do not match.');
      return;
    }

    setLoading(true);
    const { error: updateError } = await createClient().auth.updateUser({ password });

    if (updateError) {
      setError(
        updateError.code === 'weak_password'
          ? `That password is too easy to guess. ${updateError.message}`
          : updateError.message
      );
      setLoading(false);
      return;
    }

    // The password is set, so the holding gate in src/proxy.ts can come down.
    document.cookie = 'sigc-recovery=; Max-Age=0; path=/';
    router.push('/admin');
    router.refresh();
  };

  return (
    <div className="min-h-screen bg-sand-50 flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-navy-100">
          <KeyRound size={24} strokeWidth={1.5} className="text-navy-700" />
        </div>
        <h1 className="mt-6 text-center font-display text-3xl font-semibold tracking-tight text-navy-950">
          Set a new password
        </h1>
        <p className="mt-2 text-center text-sm text-navy-900/60">
          Sussex Inlet Golf Club content management
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-8 px-4 shadow-sm shadow-navy-900/5 sm:rounded-2xl sm:px-10 ring-1 ring-navy-100">
          {ready === null ? (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-navy-900/60">
              <Loader2 size={18} strokeWidth={1.5} className="animate-spin" />
              Checking your link
            </div>
          ) : ready === false ? (
            <>
              <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 ring-1 ring-red-100">
                This reset link is no longer valid. Links expire, and each one can only be used once.
              </p>
              <Link
                href="/forgot-password"
                className="group mt-6 flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-gold-400 px-7 py-3.5 text-sm font-semibold text-navy-950 transition hover:bg-gold-300 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-700"
              >
                Request a new link
                <ArrowRight size={18} strokeWidth={1.5} className="transition-transform group-hover:translate-x-1" />
              </Link>
            </>
          ) : (
            <form className="space-y-6" onSubmit={handleSubmit}>
              <div>
                <label htmlFor="password" className="block text-sm font-medium text-navy-800">
                  New password
                </label>
                <p className="mt-0.5 text-xs text-navy-900/50">At least {MIN_LENGTH} characters.</p>
                <div className="mt-1">
                  <input
                    id="password"
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={field}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="confirm" className="block text-sm font-medium text-navy-800">
                  Confirm new password
                </label>
                <div className="mt-1">
                  <input
                    id="confirm"
                    name="confirm"
                    type="password"
                    autoComplete="new-password"
                    required
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    className={field}
                  />
                </div>
              </div>

              {error && (
                <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 ring-1 ring-red-100">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="group flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-gold-400 px-7 py-3.5 text-sm font-semibold text-navy-950 transition hover:bg-gold-300 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-700 disabled:cursor-wait disabled:opacity-70"
              >
                {loading ? (
                  <>
                    Saving
                    <Loader2 size={18} strokeWidth={1.5} className="animate-spin" />
                  </>
                ) : (
                  <>
                    Save and sign in
                    <ArrowRight size={18} strokeWidth={1.5} className="transition-transform group-hover:translate-x-1" />
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

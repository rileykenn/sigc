'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowRight, Loader2, Mail } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

const field =
  'block w-full appearance-none rounded-lg border border-navy-200 px-4 py-3 text-navy-950 placeholder-navy-300 shadow-sm focus:border-navy-500 focus:outline-none focus:ring-2 focus:ring-navy-500/30 sm:text-sm transition-colors';

// Why someone was sent back here from a reset link that did not work.
const LINK_ERRORS: Record<string, string> = {
  expired: 'That link has expired or has already been used. Request a new one below.',
  'wrong-browser':
    'Open the reset link in the same browser you requested it from, or request a new one below.',
  invalid: 'That link was not valid. Request a new one below.',
};

function ForgotPasswordForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const linkError = LINK_ERRORS[params.get('error') ?? ''] ?? null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const supabase = createClient();
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/confirm`,
    });

    setLoading(false);
    if (resetError) {
      setError(
        resetError.code === 'over_email_send_rate_limit'
          ? 'Too many reset emails have been sent to that address. Try again in a few minutes.'
          : resetError.message
      );
      return;
    }
    setSent(true);
  };

  return (
    <div className="bg-white py-8 px-4 shadow-sm shadow-navy-900/5 sm:rounded-2xl sm:px-10 ring-1 ring-navy-100">
      {sent ? (
        <>
          {/* Deliberately neutral: Supabase does not say whether an address
              exists, and neither should this page. */}
          <p className="rounded-lg bg-fairway-50 px-4 py-3 text-sm text-fairway-700 ring-1 ring-fairway-100">
            If that address belongs to an admin account, a reset link is on its way. Check the inbox,
            and open the link in this same browser.
          </p>
          <button
            type="button"
            onClick={() => setSent(false)}
            className="mt-6 w-full cursor-pointer text-center text-sm text-navy-900/60 transition-colors hover:text-navy-900"
          >
            Send it to a different address
          </button>
        </>
      ) : (
        <form className="space-y-6" onSubmit={handleSubmit}>
          {linkError && (
            <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 ring-1 ring-red-100">
              {linkError}
            </p>
          )}

          <div>
            <label htmlFor="email" className="block text-sm font-medium text-navy-800">
              Email address
            </label>
            <div className="mt-1">
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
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
                Sending link
                <Loader2 size={18} strokeWidth={1.5} className="animate-spin" />
              </>
            ) : (
              <>
                Send reset link
                <ArrowRight size={18} strokeWidth={1.5} className="transition-transform group-hover:translate-x-1" />
              </>
            )}
          </button>
        </form>
      )}

      <div className="mt-6 text-center">
        <Link href="/login" className="text-sm text-navy-900/60 transition-colors hover:text-navy-900">
          &larr; Back to sign in
        </Link>
      </div>
    </div>
  );
}

export default function ForgotPasswordPage() {
  return (
    <div className="min-h-screen bg-sand-50 flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-navy-100">
          <Mail size={24} strokeWidth={1.5} className="text-navy-700" />
        </div>
        <h1 className="mt-6 text-center font-display text-3xl font-semibold tracking-tight text-navy-950">
          Reset your password
        </h1>
        <p className="mt-2 text-center text-sm text-navy-900/60">
          We will email you a link to set a new one
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        {/* useSearchParams needs a Suspense boundary to prerender. */}
        <Suspense fallback={<div className="h-64" />}>
          <ForgotPasswordForm />
        </Suspense>
      </div>
    </div>
  );
}

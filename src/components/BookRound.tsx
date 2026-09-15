'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, ExternalLink, Phone, X } from 'lucide-react';
import { SITE_DEFAULTS, type SiteSettings } from '@/lib/site';

// "Book a round" used to dial the club straight away, which was wrong for
// members: they book their own tee times on the club's booking sheet. The
// button now asks which one you are first, then sends you to the right place.

type Props = {
  children: React.ReactNode;
  className: string;
  settings?: SiteSettings;
};

type Step = 'ask' | 'visitor';

const choice =
  'flex w-full cursor-pointer items-center justify-between gap-4 border border-navy-950/20 bg-white px-5 py-4 text-left transition-colors duration-200 hover:border-navy-950 hover:bg-navy-950 hover:text-sand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-700';

const tertiary =
  'inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-medium text-navy-900 underline decoration-gold-500 decoration-1 underline-offset-[6px] transition-colors hover:text-navy-950 hover:decoration-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-700';

export default function BookRound({ children, className, settings }: Props) {
  const s = settings ?? SITE_DEFAULTS;
  const reducedMotion = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>('ask');
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  const close = useCallback(() => setOpen(false), []);

  // Esc closes, and the page behind must not scroll while the dialog is up.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [open, close]);

  // Hand focus to the panel so a keyboard or screen reader user lands inside
  // the dialog, and give it back to the button on the way out. Guarded by
  // wasOpen so the very first render does not pull focus to a button nobody
  // has touched.
  useEffect(() => {
    if (open) panelRef.current?.focus();
    else if (wasOpen.current) triggerRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          // Always open on the first question, however it was last closed.
          setStep('ask');
          setOpen(true);
        }}
        className={className}
      >
        {children}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            className="fixed inset-0 z-[100] flex items-end justify-center p-4 sm:items-center"
            initial={reducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reducedMotion ? { opacity: 1 } : { opacity: 0 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
          >
            <button
              type="button"
              aria-label="Close"
              tabIndex={-1}
              onClick={close}
              className="absolute inset-0 h-full w-full cursor-default bg-navy-950/70"
            />

            <motion.div
              ref={panelRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="book-round-title"
              tabIndex={-1}
              initial={reducedMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="relative w-full max-w-md border border-navy-950/20 bg-sand-50 p-7 outline-none sm:p-9"
            >
              <button
                type="button"
                onClick={close}
                aria-label="Close"
                className="absolute right-3 top-3 flex h-10 w-10 cursor-pointer items-center justify-center text-navy-900/60 transition-colors hover:text-navy-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-700"
              >
                <X size={18} strokeWidth={1.5} aria-hidden="true" />
              </button>

              {step === 'ask' ? (
                <>
                  <h2
                    id="book-round-title"
                    className="font-display text-3xl font-semibold tracking-tight text-navy-950"
                  >
                    Book a round
                  </h2>
                  <div aria-hidden="true" className="mt-4 h-px w-12 bg-gold-400" />
                  <p className="mt-5 leading-relaxed text-navy-900/75">Are you a club member?</p>

                  <div className="mt-6 space-y-3">
                    <a href={s.booking_url} target="_blank" rel="noopener noreferrer" className={choice}>
                      <span>
                        <span className="block font-semibold">Yes, I am a member</span>
                        <span className="mt-0.5 block text-sm opacity-75">{s.booking_member_note}</span>
                      </span>
                      <ExternalLink size={18} strokeWidth={1.5} aria-hidden="true" className="shrink-0" />
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>

                    <button type="button" onClick={() => setStep('visitor')} className={choice}>
                      <span>
                        <span className="block font-semibold">No, I am a visitor</span>
                        <span className="mt-0.5 block text-sm opacity-75">Call the pro shop to book a tee time</span>
                      </span>
                      <Phone size={18} strokeWidth={1.5} aria-hidden="true" className="shrink-0" />
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <h2
                    id="book-round-title"
                    className="font-display text-3xl font-semibold tracking-tight text-navy-950"
                  >
                    Give us a call
                  </h2>
                  <div aria-hidden="true" className="mt-4 h-px w-12 bg-gold-400" />
                  <p className="mt-5 leading-relaxed text-navy-900/75">{s.booking_visitor_note}</p>

                  <a
                    href={s.contact_phone_href}
                    className="mt-6 flex h-14 w-full cursor-pointer items-center justify-center gap-2.5 bg-navy-950 px-6 font-display text-2xl font-semibold tabular-nums text-sand-50 transition-colors duration-200 hover:bg-navy-800 active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-700"
                  >
                    <Phone size={20} strokeWidth={1.5} aria-hidden="true" />
                    {s.contact_phone}
                  </a>

                  <p className="mt-6 border-t border-navy-950/15 pt-5 leading-relaxed text-navy-900/75">
                    Not a member?{' '}
                    <Link href="/membership" onClick={close} className={tertiary}>
                      Sign up here
                    </Link>
                  </p>

                  <button
                    type="button"
                    onClick={() => setStep('ask')}
                    className={`mt-5 ${tertiary} no-underline hover:underline`}
                  >
                    <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" />
                    Back
                  </button>
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

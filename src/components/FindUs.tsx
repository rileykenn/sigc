import Link from 'next/link';
import { getSettings } from '@/lib/content';
import { Wine } from 'lucide-react';

const tertiary =
  'inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-medium text-navy-900 underline decoration-gold-500 decoration-1 underline-offset-[6px] transition-colors hover:text-navy-950 hover:decoration-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-700';

// Same tertiary link at text-lg for the phone and email lines (text-sm swapped, not stacked).
const tertiaryLarge = tertiary.replace('text-sm', 'text-lg');

// Short address block. Full details and the map are on /contact.
export default async function FindUs() {
  const s = await getSettings();
  return (
    <section id="contact" className="bg-sand-100 py-16 sm:py-20">
      <div className="mx-auto max-w-2xl px-6 text-center">
        <h2 className="font-display text-3xl font-semibold tracking-tight text-navy-950 sm:text-4xl">
          Find us
        </h2>
        <address className="mt-8 font-display text-2xl not-italic leading-snug text-navy-950">
          {s.address_line1}
          <br />
          {s.address_line2}
        </address>
        <div className="mt-6 flex flex-col items-center gap-2 text-lg">
          <a href={s.contact_phone_href} className={`${tertiaryLarge} tabular-nums`}>
            {s.contact_phone}
          </a>
          <a href={`mailto:${s.contact_email}`} className={tertiaryLarge}>
            {s.contact_email}
          </a>
        </div>
        <p className="mx-auto mt-6 max-w-[52ch] leading-relaxed text-navy-900/75">
          {s.hours_full}
        </p>
        <p className="mx-auto mt-6 flex max-w-[52ch] items-start justify-center gap-2 text-sm leading-relaxed text-navy-900/70">
          <Wine size={16} strokeWidth={1.5} aria-hidden="true" className="mt-1 shrink-0" />
          <span>{s.licence_note}</span>
        </p>
        <div className="mt-8">
          <Link href="/contact" className={tertiary}>
            Directions and map
          </Link>
        </div>
      </div>
    </section>
  );
}

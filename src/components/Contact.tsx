import { Phone, Mail, MapPin, Clock, Wine } from 'lucide-react';
import CopyEmailButton from '@/components/CopyEmailButton';
import SocialLinks from '@/components/SocialLinks';
import BookRound from '@/components/BookRound';
import { getSettings } from '@/lib/content';

const primaryOnLight =
  'inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap px-6 text-sm font-semibold transition-colors duration-200 active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 bg-navy-950 text-sand-50 hover:bg-navy-800 focus-visible:outline-navy-700';

const tertiaryOnLight =
  'inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-medium text-navy-900 underline decoration-gold-500 decoration-1 underline-offset-[6px] transition-colors hover:text-navy-950 hover:decoration-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-700';

const phoneLink = tertiaryOnLight.replace('text-sm', 'font-display text-2xl tabular-nums');
const emailLink = `${tertiaryOnLight} break-all`;

const cell = 'border-t border-navy-950 pt-4';
const label = 'flex items-center gap-2 text-sm font-medium text-navy-700';
const icon = 'shrink-0 text-navy-700';

// Server-rendered body of the /contact page: facts grid, map band, licence note.
export default async function Contact() {
  const s = await getSettings();
  const address = `${s.address_line1}, ${s.address_line2}`;
  return (
    <section className="bg-white py-16 sm:py-24">
      <div className="mx-auto max-w-6xl px-6">
        <dl className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className={cell}>
            <dt className={label}>
              <Phone size={20} strokeWidth={1.5} aria-hidden="true" className={icon} />
              Phone
            </dt>
            <dd className="mt-1">
              <a href={s.contact_phone_href} className={phoneLink}>
                {s.contact_phone}
              </a>
            </dd>
          </div>

          <div className={cell}>
            <dt className={label}>
              <Mail size={20} strokeWidth={1.5} aria-hidden="true" className={icon} />
              Email
            </dt>
            <dd className="mt-1 flex flex-col items-start">
              <a href={`mailto:${s.contact_email}`} className={emailLink}>
                {s.contact_email}
              </a>
              <CopyEmailButton email={s.contact_email} />
            </dd>
          </div>

          <div className={cell}>
            <dt className={label}>
              <MapPin size={20} strokeWidth={1.5} aria-hidden="true" className={icon} />
              Address
            </dt>
            <dd className="mt-1">
              <p className="leading-relaxed text-navy-950">{address}</p>
              <a
                href={s.maps_url}
                target="_blank"
                rel="noopener noreferrer"
                className={`${tertiaryOnLight} mt-1`}
              >
                Open in Google Maps
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </dd>
          </div>

          <div className={cell}>
            <dt className={label}>
              <Clock size={20} strokeWidth={1.5} aria-hidden="true" className={icon} />
              Hours
            </dt>
            <dd className="mt-1 leading-relaxed text-navy-900/75">
              {s.hours_full}
            </dd>
          </div>
        </dl>

        <div className="mt-12">
          <BookRound settings={s} className={primaryOnLight}>
            Book a round
          </BookRound>
        </div>
      </div>

      <div className="mt-16 border-y border-navy-950/15">
        <iframe
          src={s.map_embed_src}
          className="block h-[420px] w-full"
          allowFullScreen
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          title="Sussex Inlet Golf Club location"
        />
      </div>

      <div className="mx-auto mt-12 flex max-w-6xl flex-col gap-8 px-6 md:flex-row md:items-start md:justify-between">
        <div className="flex items-start gap-4">
          <Wine size={20} strokeWidth={1.5} aria-hidden="true" className="mt-0.5 shrink-0 text-navy-700" />
          <div>
            <p className="text-sm font-medium text-navy-700">Licensed premises</p>
            <p className="mt-1 max-w-[62ch] text-sm leading-relaxed text-navy-900/70">
              {s.licence_note}
            </p>
          </div>
        </div>
        <SocialLinks variant="dark" className="-ml-3 md:ml-0" settings={s} />
      </div>
    </section>
  );
}

import type { Metadata } from 'next';
import Image from 'next/image';
import { Heart, Mail, Megaphone, Phone, Users } from 'lucide-react';
import PageHeader from '@/components/PageHeader';
import { getSponsors } from '@/lib/content';
import { getSettings } from '@/lib/content';

export const metadata: Metadata = {
  title: 'Sponsorship | Sussex Inlet Golf Club',
  description:
    'Support a community golf club and put your business in front of members and visitors every week of the year.',
};

const reasons = [
  { icon: Users, text: 'Reach hundreds of members and visitors each week' },
  { icon: Heart, text: 'Back a volunteer-run community club' },
  { icon: Megaphone, text: 'Signage and recognition around the course' },
];

export const revalidate = 300;

export default async function SponsorshipPage() {
  const [sponsors, s] = await Promise.all([getSponsors(), getSettings()]);
  return (
    <>
      <PageHeader
        title="Sponsor the club"
        intro={s.sponsorship_intro}
      />

      {/* Where your support goes */}
      <section className="bg-white py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-6">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-2">
            <div>
              <h2 className="font-display text-3xl font-semibold tracking-tight text-navy-950 [text-wrap:balance] sm:text-4xl">
                Where your support goes
              </h2>
              <p className="mt-5 max-w-[62ch] leading-relaxed text-navy-900/75">
                {s.sponsorship_body}
              </p>
              <ul className="mt-8 border-t border-navy-950/15">
                {reasons.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.text} className="flex items-start gap-3 border-b border-navy-950/10 py-4">
                      <Icon size={20} strokeWidth={1.5} aria-hidden="true" className="mt-0.5 shrink-0 text-navy-700" />
                      <span className="leading-relaxed text-navy-900/75">{item.text}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
            <div className="relative aspect-[16/10] overflow-hidden border border-navy-950/10">
              <Image
                src={s.sponsorship_image}
                alt="Sponsor boards beside a fairway at Sussex Inlet Golf Club"
                fill
                sizes="(min-width: 1024px) 50vw, 100vw"
                loading="eager"
                className="object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Current sponsors */}
      <section className="bg-sand-50 py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-6">
          <h2 className="font-display text-3xl font-semibold tracking-tight text-navy-950 [text-wrap:balance] sm:text-4xl">
            Thanks to our sponsors
          </h2>
          <p className="mt-5 max-w-[62ch] leading-relaxed text-navy-900/75">
            {s.sponsors_body}
          </p>
          {sponsors.length > 0 && (
            <ul className="mt-10 grid gap-px border border-navy-950/15 bg-navy-950/15 sm:grid-cols-2 lg:grid-cols-3">
              {sponsors.map((sponsor) => {
                const body = (
                  <>
                    {sponsor.logo_url ? (
                      <div className="relative h-16 w-full">
                        <Image
                          src={sponsor.logo_url}
                          alt={sponsor.name}
                          fill
                          sizes="(min-width: 1024px) 320px, (min-width: 640px) 45vw, 90vw"
                          className="object-contain object-left"
                        />
                      </div>
                    ) : (
                      <p className="font-display text-2xl font-semibold text-navy-950">{sponsor.name}</p>
                    )}
                    {sponsor.blurb && (
                      <p className="mt-3 text-sm leading-relaxed text-navy-900/75">{sponsor.blurb}</p>
                    )}
                  </>
                );
                return (
                  <li key={sponsor.id} className="bg-sand-50">
                    {sponsor.website_url ? (
                      <a
                        href={sponsor.website_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex h-full flex-col justify-center p-6 transition-colors hover:bg-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-navy-700"
                      >
                        {body}
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    ) : (
                      <div className="flex h-full flex-col justify-center p-6">{body}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          <div className="relative mt-10 aspect-[16/10] overflow-hidden border border-navy-950/10">
            <Image
              src={s.sponsors_image}
              alt="Sponsor signs lining the course at Sussex Inlet Golf Club"
              fill
              sizes="(min-width: 1152px) 1104px, 100vw"
              className="object-cover"
            />
          </div>
        </div>
      </section>

      {/* Become a sponsor */}
      <section className="bg-white py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-6">
          <div className="max-w-[62ch]">
            <h2 className="font-display text-3xl font-semibold tracking-tight text-navy-950 [text-wrap:balance] sm:text-4xl">
              Become a sponsor
            </h2>
            <p className="mt-5 leading-relaxed text-navy-900/75">
              Call or email the club to talk through sponsorship packages and what would suit your business.
            </p>
            <div className="mt-8 flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-8">
              <a
                href={`mailto:${s.contact_email}`}
                className="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap bg-navy-950 px-6 text-sm font-semibold text-sand-50 transition-colors duration-200 hover:bg-navy-800 active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-700"
              >
                <Mail size={16} strokeWidth={1.5} aria-hidden="true" />
                Email the club
              </a>
              <a
                href={s.contact_phone_href}
                className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-medium text-navy-900 underline decoration-gold-500 decoration-1 underline-offset-[6px] transition-colors hover:text-navy-950 hover:decoration-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-700"
              >
                <Phone size={16} strokeWidth={1.5} aria-hidden="true" />
                {s.contact_phone}
              </a>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

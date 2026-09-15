import Image from 'next/image';
import Link from 'next/link';
import { getSettings } from '@/lib/content';
import { paragraphs } from '@/lib/site';

const tertiary =
  'inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-medium text-navy-900 underline decoration-gold-500 decoration-1 underline-offset-[6px] transition-colors hover:text-navy-950 hover:decoration-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-700';

export default async function Welcome() {
  const s = await getSettings();
  return (
    <section className="bg-white py-16 sm:py-20">
      <div className="mx-auto grid max-w-6xl items-center gap-10 px-6 lg:grid-cols-12 lg:gap-16">
        <div className="relative aspect-[4/3] overflow-hidden border border-navy-950/10 lg:col-span-5 lg:aspect-[4/5]">
          <Image
            src={s.welcome_image}
            alt={s.welcome_image_alt}
            fill
            sizes="(max-width: 1024px) 100vw, 40vw"
            className="object-cover"
          />
        </div>
        <div className="lg:col-span-7">
          <h2 className="font-display text-3xl font-semibold tracking-tight text-navy-950 [text-wrap:balance] sm:text-4xl">
            {s.welcome_heading}
          </h2>
          {paragraphs(s.welcome_body).map((text, i) => (
            <p key={i} className={`max-w-[62ch] leading-relaxed text-navy-900/75 ${i === 0 ? 'mt-5' : 'mt-4'}`}>
              {text}
            </p>
          ))}
          <div className="mt-8 flex flex-wrap gap-x-8 gap-y-3">
            <Link href="/about" className={tertiary}>
              About the club
            </Link>
            <Link href="/course" className={tertiary}>
              Course guide and scorecard
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

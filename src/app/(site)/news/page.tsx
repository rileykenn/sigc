import type { Metadata } from 'next';
import Image from 'next/image';
import PageHeader from '@/components/PageHeader';
import { getNews } from '@/lib/content';
import { getSettings } from '@/lib/content';
import { paragraphs } from '@/lib/site';
import { NEWS_CATEGORIES, NEWS_CATEGORY_LABELS, type NewsCategory } from '@/lib/types';

export const metadata: Metadata = {
  title: 'News and results | Sussex Inlet Golf Club',
  description: 'Competition results and notices from around Sussex Inlet Golf Club: members, ladies and veterans.',
};

export const revalidate = 300;

const sectionBlurbs: Record<NewsCategory, string> = {
  members: 'Club competition results, member announcements and general club news.',
  ladies: "Wednesday competition results, ladies' events and upcoming fixtures.",
  vets: 'Tuesday veterans competition results and upcoming events.',
};

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// "6 September 2026", built from a fixed array so the server and the client
// render the same string regardless of locale.
function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

export default async function NewsPage() {
  const [posts, s] = await Promise.all([getNews(), getSettings()]);

  return (
    <>
      <PageHeader title="News and results" intro={s.news_intro} />

      <section className="bg-white py-16 sm:py-24">
        <div className="mx-auto max-w-3xl px-6">
          {posts.length === 0 ? (
            <div className="border border-navy-950/15 bg-sand-50 px-6 py-12 text-center">
              <p className="font-display text-2xl font-semibold text-navy-950">Nothing posted yet</p>
              <p className="mx-auto mt-3 max-w-[62ch] leading-relaxed text-navy-900/75">{s.news_empty}</p>
              {s.facebook_url && (
                <a
                  href={s.facebook_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-medium text-navy-900 underline decoration-gold-500 decoration-1 underline-offset-[6px] transition-colors hover:text-navy-950 hover:decoration-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-700"
                >
                  Sussex Inlet Golf Club on Facebook
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              )}
            </div>
          ) : (
            NEWS_CATEGORIES.map((category) => {
              const inSection = posts.filter((p) => p.category === category);
              if (inSection.length === 0) return null;
              return (
                <div key={category} id={category} className="mb-16 scroll-mt-20 last:mb-0">
                  <h2 className="font-display text-3xl font-semibold tracking-tight text-navy-950 [text-wrap:balance] sm:text-4xl">
                    {NEWS_CATEGORY_LABELS[category]}
                  </h2>
                  <p className="mt-3 max-w-[62ch] leading-relaxed text-navy-900/75">{sectionBlurbs[category]}</p>

                  <div className="mt-8 border-t border-navy-950/15">
                    {inSection.map((post) => (
                      <article key={post.id} className="border-b border-navy-950/10 py-8">
                        <time dateTime={post.published_at} className="text-sm tabular-nums text-navy-900/60">
                          {formatDate(post.published_at)}
                        </time>
                        <h3 className="mt-2 font-display text-2xl font-semibold text-navy-950 [text-wrap:balance]">
                          {post.title}
                        </h3>
                        {post.image_url && (
                          <div className="relative mt-5 aspect-[16/10] overflow-hidden border border-navy-950/10">
                            <Image
                              src={post.image_url}
                              alt={post.title}
                              fill
                              sizes="(max-width: 768px) 100vw, 720px"
                              className="object-cover"
                            />
                          </div>
                        )}
                        {paragraphs(post.body).map((text, i) => (
                          <p key={i} className="mt-4 max-w-[62ch] leading-relaxed text-navy-900/75">
                            {text}
                          </p>
                        ))}
                      </article>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
    </>
  );
}

import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import PageHeader from '@/components/PageHeader';
import HoleAccordion from '@/components/course/HoleAccordion';
import { getCourseRules, getHoles } from '@/lib/content';
import { getSettings } from '@/lib/content';
import { TEES, metresFrom, teesWithDistances } from '@/lib/tees';

export const metadata: Metadata = {
  title: 'The course | Sussex Inlet Golf Club',
  description:
    'Nine holes through native bushland on the NSW South Coast. Scorecard, hole-by-hole guide and local knowledge for Sussex Inlet Golf Club.',
};

const primaryOnLight =
  'inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap px-6 text-sm font-semibold transition-colors duration-200 active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 bg-navy-950 text-sand-50 hover:bg-navy-800 focus-visible:outline-navy-700';

export const revalidate = 300;

// A scorecard cell for a distance the club has not entered yet.
function NotMeasured() {
  return (
    <>
      <span aria-hidden="true">–</span>
      <span className="sr-only">Not measured yet</span>
    </>
  );
}

export default async function CoursePage() {
  const [holes, courseRules, s] = await Promise.all([getHoles(), getCourseRules(), getSettings()]);
  // Scorecard totals are added up from the holes, so they can never disagree
  // with the row above them.
  const totalPar = holes.reduce((sum, h) => sum + h.par, 0);
  // One scorecard row per set of tees with distances entered, white first.
  const tees = teesWithDistances(holes);
  // "white, blue and red"
  const teeNames = tees
    .map((t) => t.label.toLowerCase())
    .join(', ')
    .replace(/, ([^,]*)$/, ' and $1');
  // The 18-hole length from the first set of tees with a total filled in,
  // named so the figure cannot be taken for another tee's.
  const length = TEES.map((tee) => ({ tee, value: (s[`course_metres_${tee.id}`] ?? '').trim() })).find(
    (t) => t.value !== ''
  );
  const stats = [
    { label: 'Holes', value: s.course_holes },
    { label: 'Par (18 holes)', value: s.course_par },
    { label: 'Rating', value: s.course_rating },
    { label: 'Slope', value: s.course_slope },
    ...(length ? [{ label: `Metres, 18 holes (${length.tee.label.toLowerCase()} tees)`, value: length.value }] : []),
  ];

  return (
    <>
      <PageHeader
        title="The course"
        intro="Nine holes through native bushland on the NSW South Coast. Here is the scorecard, a hole-by-hole guide and the local knowledge that saves a shot or two."
      />

      {/* Map link and aerial */}
      <section className="bg-white pb-16 sm:pb-24">
        <div className="mx-auto max-w-6xl px-6 pt-10">
          <Link href="/map" className={primaryOnLight}>
            3D course map
          </Link>
          <div className="relative mt-8 aspect-[16/10] overflow-hidden border border-navy-950/10">
            <Image
              src={s.course_image}
              alt={s.course_image_alt}
              fill
              sizes="(max-width: 1152px) 100vw, 1104px"
              className="object-cover"
              preload={true}
            />
          </div>
        </div>
      </section>

      {/* Stats row */}
      <section className="border-y border-navy-950/15 bg-white py-10">
        <div className="mx-auto max-w-6xl px-6">
          <div className="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3 lg:grid-cols-5">
            {stats.map((stat) => (
              <div key={stat.label} className="border-l border-navy-950/15 pl-4">
                <div className="font-display text-3xl font-semibold tabular-nums text-navy-950 sm:text-4xl">
                  {stat.value}
                </div>
                <div className="mt-1 text-sm text-navy-900/70">{stat.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Scorecard */}
      <section id="scorecard" className="bg-sand-50 py-16 sm:py-24">
        <div className="mx-auto max-w-5xl px-6">
          <h2 className="font-display text-3xl font-semibold tracking-tight text-navy-950 [text-wrap:balance] sm:text-4xl">
            Scorecard
          </h2>
          {tees.length > 0 && (
            <p className="mt-3 leading-relaxed text-navy-900/75">Distances in metres from the {teeNames} tees.</p>
          )}
          {/* relative: the screen-reader-only text in unmeasured cells is
              absolutely positioned, and must stay inside this scroller rather
              than widening the page. */}
          <div className="relative mt-8 overflow-x-auto border border-navy-950/15 bg-white">
            <table className="w-full min-w-[640px] text-sm tabular-nums">
              <thead>
                <tr className="border-b border-navy-950/60">
                  <th scope="col" className="px-4 py-3.5 text-left font-medium text-navy-900/70">
                    Hole
                  </th>
                  {holes.map((h) => (
                    <th key={h.number} scope="col" className="px-3 py-3.5 text-center font-semibold text-navy-950">
                      {h.number}
                    </th>
                  ))}
                  <th scope="col" className="px-4 py-3.5 text-center font-semibold text-navy-950">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-navy-950/10">
                  <th scope="row" className="px-4 py-3 text-left font-normal text-navy-900/70">
                    Par
                  </th>
                  {holes.map((h) => (
                    <td key={h.number} className="px-3 py-3 text-center font-semibold text-navy-950">
                      {h.par}
                    </td>
                  ))}
                  <td className="bg-sand-100 px-4 py-3 text-center font-semibold text-navy-950">
                    {totalPar}
                  </td>
                </tr>
                <tr className={tees.length > 0 ? 'border-b border-navy-950/10' : undefined}>
                  <th scope="row" className="px-4 py-3 text-left font-normal text-navy-900/70">
                    Index
                  </th>
                  {holes.map((h) => (
                    <td key={h.number} className="px-3 py-3 text-center text-navy-900/70">
                      {h.stroke_index}
                    </td>
                  ))}
                  <td className="bg-sand-100 px-4 py-3" />
                </tr>
                {tees.map((tee, i) => {
                  // A total is only shown once every hole has a distance, so a
                  // tee the club is part-way through measuring cannot show a
                  // short course.
                  const complete = holes.every((h) => metresFrom(h, tee) > 0);
                  const total = holes.reduce((sum, h) => sum + metresFrom(h, tee), 0);
                  return (
                    <tr key={tee.id} className={i < tees.length - 1 ? 'border-b border-navy-950/10' : undefined}>
                      <th scope="row" className="px-4 py-3 text-left font-normal text-navy-900/70">
                        <span className="flex items-center gap-2 whitespace-nowrap">
                          <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 ${tee.chip}`} />
                          {tee.label} tees
                        </span>
                      </th>
                      {holes.map((h) => {
                        const metres = metresFrom(h, tee);
                        return (
                          <td key={h.number} className="px-3 py-3 text-center text-navy-900/70">
                            {metres > 0 ? metres : <NotMeasured />}
                          </td>
                        );
                      })}
                      <td className="bg-sand-100 px-4 py-3 text-center font-semibold text-navy-950">
                        {complete ? total.toLocaleString() : <NotMeasured />}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Hole by hole */}
      <section id="holes" className="bg-white py-16 sm:py-24">
        <div className="mx-auto max-w-3xl px-6">
          <h2 className="font-display text-3xl font-semibold tracking-tight text-navy-950 [text-wrap:balance] sm:text-4xl">
            Hole by hole
          </h2>
          <div className="mt-10">
            <HoleAccordion holes={holes} />
          </div>
        </div>
      </section>

      {/* Etiquette */}
      <section id="etiquette" className="bg-sand-50 py-16 sm:py-24">
        <div className="mx-auto max-w-3xl px-6">
          <h2 className="font-display text-3xl font-semibold tracking-tight text-navy-950 [text-wrap:balance] sm:text-4xl">
            Course etiquette
          </h2>
          <p className="mt-3 max-w-[62ch] leading-relaxed text-navy-900/75">
            A few local rules that keep the course in good shape and the neighbours on side.
          </p>
          <ul className="mt-8 border-t border-navy-950/15">
            {courseRules.map((rule, i) => (
              <li
                key={rule.id}
                className="flex items-start gap-4 border-b border-navy-950/10 py-3.5 leading-relaxed text-navy-900/75"
              >
                <span className="w-6 shrink-0 pt-1 text-right text-sm tabular-nums text-navy-900/50">{i + 1}</span>
                {rule.body}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}

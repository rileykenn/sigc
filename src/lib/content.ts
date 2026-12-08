import { cache } from 'react';
import { publicClient, readOrFallback } from '@/lib/supabase/public';
import { holes as fallbackHoleData, courseRules as fallbackRuleBodies } from '@/data/courseData';
import { membershipTypes as fallbackMembershipData } from '@/data/membership';
import { SITE_DEFAULTS, type SiteSettings } from '@/lib/site';
import { usablePhotoUrl } from '@/lib/photoUrl';
import type {
  CompetitionRow,
  CourseRuleRow,
  DirectorRow,
  GalleryImageRow,
  GallerySection,
  HoleRow,
  HomeSlideRow,
  MembershipTypeRow,
  NewsRow,
  SponsorRow,
} from '@/lib/types';

// Reads for the CMS-backed content tables. Each one follows the same shape as
// getRates and getEvents: read Supabase, fall back to the seeded data in
// src/data when the table is empty or the project is unreachable, so the site
// still renders if the database goes away.

// Generic list read. `fallback` is used on error, on timeout and on an empty
// table, which keeps a half-configured CMS from rendering a blank page.
async function list<T>(table: string, order: string, fallback: T[]): Promise<T[]> {
  const supabase = publicClient();
  if (!supabase) return fallback;
  const read = supabase
    .from(table)
    .select('*')
    .order(order)
    .then(({ data, error }) => (error || !data || data.length === 0 ? fallback : (data as T[])));
  return readOrFallback(read, fallback);
}

// --- Course guide -------------------------------------------------------

export const fallbackHoles: HoleRow[] = fallbackHoleData.map((h) => ({
  id: `fallback-hole-${h.number}`,
  number: h.number,
  par: h.par,
  stroke_index: h.strokeIndex,
  metres_white: h.metresWhite,
  metres_blue: h.metresBlue,
  metres_red: h.metresRed,
  description: h.description,
  tip: h.tip,
  photo_url: null,
}));

export const fallbackCourseRules: CourseRuleRow[] = fallbackRuleBodies.map((body, i) => ({
  id: `fallback-rule-${i}`,
  body,
  sort_order: i + 1,
}));

export const getHoles = () => list<HoleRow>('holes', 'number', fallbackHoles);
export const getCourseRules = () => list<CourseRuleRow>('course_rules', 'sort_order', fallbackCourseRules);

// --- Competition days ---------------------------------------------------

export const fallbackCompetitions: CompetitionRow[] = [
  {
    id: 'fallback-mens',
    slug: 'mens',
    title: "Men's competition",
    day: 'Every Sunday',
    kind: 'AGU competition',
    description:
      'The main weekly club competition is open to all financial members. Formats change through the year: stroke, stableford and special events.',
    sort_order: 1,
  },
  {
    id: 'fallback-women',
    slug: 'women',
    title: "Women's competition",
    day: 'Every Wednesday',
    kind: "Women's golf",
    description:
      'The women play every Wednesday. It is a welcoming group for women golfers of all abilities, with social and competitive formats.',
    sort_order: 2,
  },
  {
    id: 'fallback-vets',
    slug: 'vets',
    title: 'Veterans competition',
    day: 'Every Tuesday',
    kind: 'Veterans',
    description:
      'The veterans play every Tuesday, open to all veteran members. It is a good social morning of golf, with competitive and social formats.',
    sort_order: 3,
  },
];

export const getCompetitions = () => list<CompetitionRow>('competitions', 'sort_order', fallbackCompetitions);

// --- News ---------------------------------------------------------------

// News has no seeded fallback: an empty list is a real state (nothing posted
// yet) and the page has copy for it.
export async function getNews(): Promise<NewsRow[]> {
  const supabase = publicClient();
  if (!supabase) return [];
  const read = supabase
    .from('news')
    .select('*')
    .eq('published', true)
    .order('published_at', { ascending: false })
    .then(({ data, error }) => (error || !data ? [] : (data as NewsRow[])));
  return readOrFallback<NewsRow[]>(read, []);
}

// --- Sponsors -----------------------------------------------------------

export async function getSponsors(): Promise<SponsorRow[]> {
  const supabase = publicClient();
  if (!supabase) return [];
  const read = supabase
    .from('sponsors')
    .select('*')
    .order('sort_order')
    .then(({ data, error }) => (error || !data ? [] : (data as SponsorRow[])));
  return readOrFallback<SponsorRow[]>(read, []);
}

// --- Directors ----------------------------------------------------------

// Stray spaces never reach the page, and a photo address next/image cannot load
// counts as no photo, so it can neither tip the board into photo mode with an
// empty frame nor break the page.
const tidyDirector = (d: DirectorRow): DirectorRow => ({
  ...d,
  name: d.name.replace(/\s+/g, ' ').trim(),
  role: d.role.replace(/\s+/g, ' ').trim(),
  photo_url: usablePhotoUrl(d.photo_url),
});

// No seeded fallback: the club enters its own board, and until it does the
// About page leaves the section out rather than showing made-up people. A row
// saved without a name is skipped, so a half-finished entry in the admin can
// never reach the website.
export async function getDirectors(): Promise<DirectorRow[]> {
  const supabase = publicClient();
  if (!supabase) return [];
  const read = supabase
    .from('directors')
    .select('*')
    .order('sort_order')
    .then(({ data, error }) =>
      error || !data ? [] : (data as DirectorRow[]).map(tidyDirector).filter((d) => d.name !== '')
    );
  return readOrFallback<DirectorRow[]>(read, []);
}

// --- Membership ---------------------------------------------------------

export const fallbackMembershipTypes: MembershipTypeRow[] = fallbackMembershipData.map((m, i) => ({
  id: `fallback-${m.id}`,
  slug: m.id,
  label: m.label,
  price: m.price,
  description: m.desc,
  sort_order: i + 1,
}));

export const getMembershipTypes = () =>
  list<MembershipTypeRow>('membership_types', 'sort_order', fallbackMembershipTypes);

// --- Homepage photos ----------------------------------------------------

export const fallbackHomeSlides: HomeSlideRow[] = [
  {
    id: 'fallback-slide-1',
    image_url: '/images/drone/DJI_0120.webp',
    alt: 'A fairway at Sussex Inlet Golf Club from above, bordered by bushland and a pond',
    sort_order: 1,
  },
  {
    id: 'fallback-slide-2',
    image_url: '/images/golfplaying.webp',
    alt: 'A player at the top of her backswing on the tee',
    sort_order: 2,
  },
  {
    id: 'fallback-slide-3',
    image_url: '/images/wildlife.webp',
    alt: 'Kangaroos grazing beside the fairway in morning light',
    sort_order: 3,
  },
  {
    id: 'fallback-slide-4',
    image_url: '/images/drone/DJI_0112.webp',
    alt: 'The clubhouse, carts and practice green from above at golden hour',
    sort_order: 4,
  },
];

export const getHomeSlides = () => list<HomeSlideRow>('home_slides', 'sort_order', fallbackHomeSlides);

// --- Gallery ------------------------------------------------------------

export async function getGallery(): Promise<Record<GallerySection, GalleryImageRow[]>> {
  const rows = await list<GalleryImageRow>('gallery_images', 'sort_order', []);
  return {
    course: rows.filter((r) => r.section === 'course'),
    club: rows.filter((r) => r.section === 'club'),
  };
}

// --- Site settings ------------------------------------------------------

// Settings from Supabase layered over the defaults, so a missing or blank row
// falls back to the seeded copy rather than rendering an empty page. Wrapped in
// cache() so the layout, the footer and the page body can each ask for settings
// and share a single read per request.
export const getSettings = cache(async (): Promise<SiteSettings> => {
  const supabase = publicClient();
  if (!supabase) return SITE_DEFAULTS;
  const read = supabase
    .from('site_settings')
    .select('key, value')
    .then(({ data, error }) => {
      if (error || !data) return SITE_DEFAULTS;
      const stored = Object.fromEntries(
        (data as { key: string; value: string }[]).filter((r) => r.value !== '').map((r) => [r.key, r.value])
      );
      return { ...SITE_DEFAULTS, ...stored };
    });
  return readOrFallback(read, SITE_DEFAULTS);
});


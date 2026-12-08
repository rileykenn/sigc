// Site settings: the free text, contact details and photos that do not belong
// in a table of their own. Stored as key/value rows in Supabase and edited at
// /admin/site, /admin/homepage and /admin/course.
//
// This module holds no data access, so a client component can import the
// defaults without pulling the Supabase client into the browser bundle. The
// reader, getSettings(), lives in src/lib/content.ts.
//
// This registry is the single source of truth. It drives three things at once:
// the admin form layout, the seed that populates the table, and the fallback
// used when Supabase is empty or unreachable. Adding a field here is all that
// is needed; no migration, no second list to keep in sync.

import type { ImagePresetKey } from '@/lib/admin/imagePresets';

export type SettingType = 'text' | 'textarea' | 'image';

export type SettingField = {
  key: string;
  label: string;
  type: SettingType;
  hint?: string;
  value: string;
  /** Image fields only. The group id cannot stand in for this: sponsorship_image
   *  and sponsors_image share a group but need different widths. */
  preset?: ImagePresetKey;
};

export type SettingGroup = {
  id: string;
  title: string;
  description: string;
  fields: SettingField[];
};

export const SETTING_GROUPS: SettingGroup[] = [
  {
    id: 'contact',
    title: 'Contact details',
    description: 'Shown in the footer, the navigation panel, the homepage and the contact page.',
    fields: [
      { key: 'contact_phone', label: 'Phone number', type: 'text', value: '(02) 4441 2259' },
      {
        key: 'contact_phone_href',
        label: 'Phone link',
        type: 'text',
        hint: 'What the phone number dials. Keep the tel: prefix and the +61 country code.',
        value: 'tel:+61244412259',
      },
      { key: 'contact_email', label: 'Email address', type: 'text', value: 'sussexgolf@shoalhaven.net.au' },
      { key: 'address_line1', label: 'Street address', type: 'text', value: '7 Golfcourse Way' },
      { key: 'address_line2', label: 'Suburb, state and postcode', type: 'text', value: 'Sussex Inlet NSW 2540' },
      {
        key: 'maps_url',
        label: 'Google Maps link',
        type: 'text',
        hint: 'Opens when someone taps "Open in Google Maps".',
        value: 'https://www.google.com/maps/search/?api=1&query=Sussex+Inlet+Golf+Club',
      },
      {
        key: 'map_embed_src',
        label: 'Google Maps embed link',
        type: 'text',
        hint: 'The map shown on the contact page. Copy this from Google Maps, Share, Embed a map.',
        value:
          'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3248.3!2d150.5776!3d-35.1761!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x6b1383e09dddb44b%3A0xd4ab937f08ed52d0!2sSussex%20Inlet%20Golf%20Club!5e0!3m2!1sen!2sau!4v1700000000000',
      },
      { key: 'facebook_url', label: 'Facebook page', type: 'text', value: 'https://www.facebook.com/SussexInletGolfClub' },
      { key: 'instagram_url', label: 'Instagram page', type: 'text', value: 'https://www.instagram.com/sussexinletgolfclub' },
    ],
  },
  {
    id: 'hours',
    title: 'Opening hours',
    description: 'The short line appears in the footer and navigation. The full line appears on the homepage and contact page.',
    fields: [
      { key: 'hours_short', label: 'Short line', type: 'text', value: 'Course and clubhouse open seven days' },
      {
        key: 'hours_full',
        label: 'Full description',
        type: 'textarea',
        value:
          'Course and clubhouse open seven days. Sunday is competition day, with member groups midweek, so call ahead to check course availability.',
      },
      {
        key: 'licence_note',
        label: 'Liquor licence note',
        type: 'textarea',
        value:
          'Licensed premises. All alcohol consumed on the course must be purchased from the pro shop, and no alcohol may be taken off the premises.',
      },
    ],
  },
  {
    id: 'booking',
    title: 'Booking a round',
    description: 'Controls the "Book a round" pop-up that appears across the site.',
    fields: [
      {
        key: 'booking_url',
        label: 'Member booking sheet',
        type: 'text',
        hint: 'Where members go to book their own tee time.',
        value: 'https://sussexinletgolf.thymesoft.net/Account/LogOn?ReturnUrl=%2F',
      },
      {
        key: 'booking_member_note',
        label: 'Note for members',
        type: 'textarea',
        value: 'Sign in to the member booking sheet to put your name down for a tee time.',
      },
      {
        key: 'booking_visitor_note',
        label: 'Note for visitors',
        type: 'textarea',
        value: 'Give the pro shop a call and we will book you in. Visitors are always welcome.',
      },
    ],
  },
  {
    id: 'homepage',
    title: 'Homepage',
    description: 'The headline over the photos and the welcome section beneath it.',
    fields: [
      { key: 'hero_heading', label: 'Headline', type: 'text', value: 'Where nature meets the' },
      {
        key: 'hero_heading_accent',
        label: 'Headline last word',
        type: 'text',
        hint: 'Set in gold italics at the end of the headline.',
        value: 'fairway',
      },
      {
        key: 'hero_intro',
        label: 'Headline subtitle',
        type: 'textarea',
        value: 'Nine holes through native bushland at Sussex Inlet, on the NSW South Coast. Visitors always welcome.',
      },
      { key: 'welcome_heading', label: 'Welcome heading', type: 'text', value: 'Welcome to Sussex Inlet Golf Club' },
      {
        key: 'welcome_body',
        label: 'Welcome text',
        type: 'textarea',
        hint: 'Leave a blank line between paragraphs.',
        value:
          'Sussex Inlet Golf Club is where members, locals and visitors enjoy a relaxed, fun round of golf, with friendly hospitality on a beautiful but challenging course.\n\nNine holes through native bushland, played here since 1953. The club is open seven days, with clubs and carts for hire if you are travelling light, and a fully licensed clubhouse to settle into after the round.',
      },
      { key: 'welcome_image', label: 'Welcome photo', type: 'image', preset: 'photo43', value: '/images/golfcourse.webp' },
      {
        key: 'welcome_image_alt',
        label: 'Welcome photo description',
        type: 'text',
        hint: 'Read aloud by screen readers. Describe what is in the photo.',
        value: 'Players putting on a green framed by bushland at Sussex Inlet Golf Club',
      },
    ],
  },
  {
    id: 'course',
    title: 'Course guide',
    description: 'The numbers at the top of the course page and the aerial photo.',
    fields: [
      { key: 'course_rating', label: 'Course rating', type: 'text', value: '67' },
      { key: 'course_slope', label: 'Slope rating', type: 'text', value: '113' },
      { key: 'course_par', label: 'Total par', type: 'text', value: '64' },
      { key: 'course_holes', label: 'Number of holes', type: 'text', value: '9' },
      // The course page shows the first of these totals that is filled in,
      // white first. Same order as the tees in src/lib/tees.ts.
      {
        key: 'course_metres_white',
        label: 'Total metres, white tees',
        type: 'text',
        hint: 'For 18 holes. Leave blank until the white tees are measured; until then the course page shows the blue tees total.',
        value: '',
      },
      { key: 'course_metres_blue', label: 'Total metres, blue tees', type: 'text', hint: 'For 18 holes.', value: '2069' },
      { key: 'course_metres_red', label: 'Total metres, red tees', type: 'text', hint: 'For 18 holes.', value: '2069' },
      { key: 'course_grass', label: 'Grass type', type: 'text', value: 'Couch/Kikuyu fairways, Bent grass greens' },
      {
        key: 'course_preferred_lies',
        label: 'Preferred lies',
        type: 'text',
        value: 'Check the Local Rules board at the clubhouse',
      },
      { key: 'course_image', label: 'Course photo', type: 'image', preset: 'wide', value: '/images/drone/DJI_0120.webp' },
      {
        key: 'course_image_alt',
        label: 'Course photo description',
        type: 'text',
        value: 'Sussex Inlet Golf Club from the air, fairways cut through native bushland beside the water',
      },
    ],
  },
  {
    id: 'membership',
    title: 'Membership',
    description: 'The introduction above the membership application form.',
    fields: [
      {
        key: 'membership_intro',
        label: 'Membership intro',
        type: 'textarea',
        value: "Join as a full, veteran, women's, junior or social member. The application takes a few minutes.",
      },
      {
        key: 'membership_note',
        label: 'Note under the form',
        type: 'textarea',
        hint: 'Anything an applicant should know before they apply. Leave blank to hide it.',
        value: '',
      },
    ],
  },
  {
    id: 'sponsorship',
    title: 'Sponsorship',
    description: 'The sponsorship page, above the list of sponsors.',
    fields: [
      {
        key: 'sponsorship_intro',
        label: 'Sponsorship intro',
        type: 'textarea',
        value: 'Support a community golf club and put your business in front of members and visitors every week of the year.',
      },
      {
        key: 'sponsorship_body',
        label: 'Where your support goes',
        type: 'textarea',
        value:
          'Sussex Inlet Golf Club is a not-for-profit community club, run by a volunteer board for members and visitors across the Shoalhaven. Sponsorship goes straight into maintaining and improving the bushland course.',
      },
      { key: 'sponsorship_image', label: 'Sponsorship photo', type: 'image', preset: 'wideSm', value: '/images/sponsership.webp' },
      {
        key: 'sponsors_body',
        label: 'Thanks to our sponsors',
        type: 'textarea',
        value: 'Generous local businesses help keep the club running. Their boards line the course.',
      },
      { key: 'sponsors_image', label: 'Sponsor boards photo', type: 'image', preset: 'wide', value: '/images/sponsershipsigns2.webp' },
    ],
  },
  {
    id: 'news',
    title: 'News page',
    description: 'The introduction above the news posts.',
    fields: [
      { key: 'news_intro', label: 'News intro', type: 'textarea', value: 'Competition results and notices from around the club.' },
      {
        key: 'news_empty',
        label: 'Shown when there are no posts',
        type: 'textarea',
        value: 'Follow the club on Facebook for day-to-day updates.',
      },
    ],
  },
];

export type SiteSettings = Record<string, string>;

// Flattened defaults, used as the fallback whenever a key has no row yet.
export const SITE_DEFAULTS: SiteSettings = Object.fromEntries(
  SETTING_GROUPS.flatMap((g) => g.fields.map((f) => [f.key, f.value]))
);

// Splits a textarea setting into paragraphs on blank lines.
export function paragraphs(value: string): string[] {
  return value.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
}

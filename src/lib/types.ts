export const CLUBS = ['AGU', 'Vets', 'WGA', 'Gents', 'OHW', 'General', 'Sponsor'] as const;
export type Club = (typeof CLUBS)[number];

export type EventRow = {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  club: Club;
  description: string | null;
};

export type GreenFeeRow = {
  id: string;
  type: string;
  members: string;
  visitors: string;
  jr_member: string;
  jr_visitor: string;
  sort_order: number;
};

export type CartHireRow = {
  id: string;
  type: string;
  members: string;
  visitors: string;
  sort_order: number;
};

export type ApplicationStatus = 'new' | 'contacted' | 'approved' | 'declined';

export type MembershipApplicationRow = {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  dob: string | null;
  address: string;
  suburb: string;
  postcode: string;
  membership_type: string;
  emergency_name: string;
  emergency_phone: string;
  handicap: string;
  previous_club: string;
  golflink_no: string;
  status: ApplicationStatus;
  created_at: string;
};

export type HoleRow = {
  id: string;
  number: number;
  par: number;
  stroke_index: number;
  // Distance from each set of tees, in metres; 0 means not measured yet.
  // src/lib/tees.ts names them and sets their order.
  metres_white: number;
  metres_blue: number;
  metres_red: number;
  description: string;
  tip: string;
  photo_url: string | null;
};

export type CourseRuleRow = {
  id: string;
  body: string;
  sort_order: number;
};

export type CompetitionRow = {
  id: string;
  slug: string;
  title: string;
  day: string;
  kind: string;
  description: string;
  sort_order: number;
};

export const NEWS_CATEGORIES = ['members', 'women', 'vets'] as const;
export type NewsCategory = (typeof NEWS_CATEGORIES)[number];

export const NEWS_CATEGORY_LABELS: Record<NewsCategory, string> = {
  members: 'Members',
  women: 'Women',
  vets: 'Veterans',
};

export type NewsRow = {
  id: string;
  title: string;
  slug: string;
  category: NewsCategory;
  body: string;
  image_url: string | null;
  published: boolean;
  published_at: string; // YYYY-MM-DD
};

export type SponsorRow = {
  id: string;
  name: string;
  blurb: string;
  website_url: string | null;
  logo_url: string | null;
  sort_order: number;
};

export type DirectorRow = {
  id: string;
  name: string;
  role: string;
  photo_url: string | null;
  sort_order: number;
};

export type MembershipTypeRow = {
  id: string;
  slug: string;
  label: string;
  price: string;
  description: string;
  sort_order: number;
};

export type HomeSlideRow = {
  id: string;
  image_url: string;
  alt: string;
  sort_order: number;
};

export const GALLERY_SECTIONS = ['course', 'club'] as const;
export type GallerySection = (typeof GALLERY_SECTIONS)[number];

export type GalleryImageRow = {
  id: string;
  section: GallerySection;
  image_url: string;
  alt: string;
  caption: string | null;
  aspect: string;
  sort_order: number;
};

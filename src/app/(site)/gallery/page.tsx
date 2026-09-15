import type { Metadata } from 'next';
import PageHeader from '@/components/PageHeader';
import Gallery, { type GalleryImage } from '@/components/Gallery';
import { getGallery } from '@/lib/content';
import type { GalleryImageRow } from '@/lib/types';

export const metadata: Metadata = {
  title: 'Gallery | Sussex Inlet Golf Club',
  description:
    'Photographs of the Sussex Inlet Golf Club course, clubhouse, pro shop and the kangaroos that graze beside the fairways.',
};

export const revalidate = 300;

const toImage = (row: GalleryImageRow): GalleryImage => ({
  src: row.image_url,
  alt: row.alt,
  aspect: row.aspect,
  caption: row.caption ?? undefined,
});

export default async function GalleryPage() {
  const { course, club } = await getGallery();

  return (
    <>
      <PageHeader
        title="Gallery"
        intro="The course, the clubhouse and the locals who wander through."
      />
      <Gallery title="Out on the course" images={course.map(toImage)} eagerCount={3} />
      <Gallery
        title="Around the club"
        images={club.map(toImage)}
        band="sand"
        closingLine="BBQ and outdoor seating under the trees, with room for groups."
      />
    </>
  );
}

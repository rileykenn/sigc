'use client';

import { useCallback } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import {
  AddButton,
  AdminHeader,
  Card,
  DeleteButton,
  EmptyState,
  Field,
  ImageField,
  Loading,
  SaveButton,
  input,
} from '@/components/admin/ui';
import { useCollection } from '@/lib/admin/useCollection';
import { GALLERY_SECTIONS, type GalleryImageRow, type GallerySection } from '@/lib/types';

// The gallery lays photos out in masonry columns, so each one needs a fixed
// shape to reserve space with while it loads.
const SHAPES: { value: string; label: string }[] = [
  { value: 'aspect-[4/3]', label: 'Landscape' },
  { value: 'aspect-[16/10]', label: 'Wide' },
  { value: 'aspect-[4/5]', label: 'Portrait' },
  { value: 'aspect-[3/4]', label: 'Tall' },
  { value: 'aspect-square', label: 'Square' },
];

const SECTION_TITLES: Record<GallerySection, string> = {
  course: 'Out on the course',
  club: 'Around the club',
};

export default function GalleryAdminPage() {
  const blank = useCallback(
    () => ({
      section: 'course' as GallerySection,
      image_url: '',
      alt: '',
      caption: null,
      aspect: 'aspect-[4/3]',
      sort_order: 0,
    }),
    []
  );
  const photos = useCollection<GalleryImageRow>({
    table: 'gallery_images',
    order: 'sort_order',
    blank,
    label: 'photo',
  });

  const addTo = (section: GallerySection) =>
    photos.setRows((rows) => [...rows, { ...blank(), section, id: crypto.randomUUID() }]);

  // Both groups live in one table, and the two sets interleave once they are
  // sorted, so reordering has to swap a photo with its neighbour *in its own
  // group* rather than with whatever happens to sit beside it in the array.
  const moveWithinSection = (section: GallerySection, id: string, direction: -1 | 1) =>
    photos.setRows((rows) => {
      const positions = rows.flatMap((row, i) => (row.section === section ? [i] : []));
      const at = positions.findIndex((i) => rows[i].id === id);
      const to = at + direction;
      if (at < 0 || to < 0 || to >= positions.length) return rows;
      const next = [...rows];
      [next[positions[at]], next[positions[to]]] = [next[positions[to]], next[positions[at]]];
      return next;
    });

  return (
    <div className="mx-auto max-w-4xl space-y-8 pb-12">
      <AdminHeader title="Gallery" description="The photographs on the gallery page, in two groups.">
        <SaveButton saving={photos.saving} onClick={photos.save} />
      </AdminHeader>

      {photos.loading ? (
        <Loading what="photos" />
      ) : (
        GALLERY_SECTIONS.map((section) => {
          const inSection = photos.rows.filter((p) => p.section === section);
          return (
            <Card
              key={section}
              title={SECTION_TITLES[section]}
              description="Shown in this order."
              action={<AddButton onClick={() => addTo(section)} label="Add photo" />}
            >
              {inSection.length === 0 ? (
                <EmptyState>No photos in this group yet.</EmptyState>
              ) : (
                <div className="space-y-6">
                  {inSection.map((photo, i) => (
                    <div key={photo.id} className="flex items-start gap-2 border-b border-gray-100 pb-6 last:border-0 last:pb-0">
                      <div className="min-w-0 flex-1 space-y-4">
                        <ImageField
                          label={`Photo ${i + 1}`}
                          value={photo.image_url}
                          onChange={(url) => photos.update(photo.id, { image_url: url })}
                          folder={`gallery/${section}`}
                        />
                        <div className="grid gap-4 sm:grid-cols-2">
                          <Field
                            label="Photo description"
                            hint="Read aloud by screen readers. Describe what is in the photo."
                          >
                            <input
                              type="text"
                              value={photo.alt}
                              onChange={(e) => photos.update(photo.id, { alt: e.target.value })}
                              className={input}
                            />
                          </Field>
                          <Field label="Shape" hint="How the photo is cropped in the grid.">
                            <select
                              value={photo.aspect}
                              onChange={(e) => photos.update(photo.id, { aspect: e.target.value })}
                              className={input}
                            >
                              {SHAPES.map((shape) => (
                                <option key={shape.value} value={shape.value}>
                                  {shape.label}
                                </option>
                              ))}
                            </select>
                          </Field>
                        </div>
                        <Field label="Caption" hint="Optional. Printed under the photo.">
                          <input
                            type="text"
                            value={photo.caption ?? ''}
                            onChange={(e) => photos.update(photo.id, { caption: e.target.value || null })}
                            className={input}
                          />
                        </Field>
                      </div>
                      <div className="flex shrink-0 flex-col items-center gap-1">
                        <button
                          onClick={() => moveWithinSection(section, photo.id, -1)}
                          disabled={i === 0}
                          aria-label="Move photo up"
                          className="cursor-pointer rounded-lg p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 disabled:opacity-30"
                        >
                          <ChevronUp size={16} />
                        </button>
                        <button
                          onClick={() => moveWithinSection(section, photo.id, 1)}
                          disabled={i === inSection.length - 1}
                          aria-label="Move photo down"
                          className="cursor-pointer rounded-lg p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 disabled:opacity-30"
                        >
                          <ChevronDown size={16} />
                        </button>
                        <DeleteButton onClick={() => photos.remove(photo, photo.alt)} label="Delete photo" />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          );
        })
      )}

      <div className="flex justify-end">
        <SaveButton saving={photos.saving} onClick={photos.save} />
      </div>
    </div>
  );
}

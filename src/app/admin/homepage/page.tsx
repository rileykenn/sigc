'use client';

import { useCallback } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import SettingsForm from '@/components/admin/SettingsForm';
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
import { PRESETS } from '@/lib/admin/imagePresets';
import { useCollection } from '@/lib/admin/useCollection';
import type { HomeSlideRow } from '@/lib/types';

export default function HomepagePage() {
  const blank = useCallback(() => ({ image_url: '', alt: '', sort_order: 0 }), []);
  const slides = useCollection<HomeSlideRow>({ table: 'home_slides', order: 'sort_order', blank, label: 'photo' });

  return (
    <div className="mx-auto max-w-4xl space-y-8 pb-12">
      <AdminHeader
        title="Homepage"
        description="The rotating photos at the top of the homepage, the headline over them and the welcome section below."
      />

      <Card
        title="Hero photos"
        description="Shown in order, one every six seconds. Three or four works best."
        action={<AddButton onClick={slides.add} label="Add photo" />}
      >
        {slides.loading ? (
          <Loading what="photos" />
        ) : slides.rows.length === 0 ? (
          <EmptyState>No photos yet. Add one to get started.</EmptyState>
        ) : (
          <div className="space-y-6">
            {slides.rows.map((slide, i) => (
              <div key={slide.id} className="flex gap-4 border-b border-gray-100 pb-6 last:border-0 last:pb-0">
                <div className="min-w-0 flex-1 space-y-3">
                  <ImageField
                    label={`Photo ${i + 1}`}
                    value={slide.image_url}
                    onChange={(url) => slides.update(slide.id, { image_url: url })}
                    folder="hero"
                    preset={PRESETS.hero}
                  />
                  <Field
                    label="Photo description"
                    hint="Read aloud by screen readers. Describe what is in the photo."
                  >
                    <input
                      type="text"
                      value={slide.alt}
                      onChange={(e) => slides.update(slide.id, { alt: e.target.value })}
                      className={input}
                    />
                  </Field>
                </div>
                <div className="flex shrink-0 flex-col items-center gap-1">
                  <button
                    onClick={() => slides.move(slide.id, -1)}
                    disabled={i === 0}
                    aria-label="Move photo up"
                    className="cursor-pointer rounded-lg p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 disabled:opacity-30"
                  >
                    <ChevronUp size={16} />
                  </button>
                  <button
                    onClick={() => slides.move(slide.id, 1)}
                    disabled={i === slides.rows.length - 1}
                    aria-label="Move photo down"
                    className="cursor-pointer rounded-lg p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 disabled:opacity-30"
                  >
                    <ChevronDown size={16} />
                  </button>
                  <DeleteButton onClick={() => slides.remove(slide, slide.alt)} label="Delete photo" />
                </div>
              </div>
            ))}
            <div className="flex justify-end">
              <SaveButton saving={slides.saving} onClick={slides.save} />
            </div>
          </div>
        )}
      </Card>

      <SettingsForm groups={['homepage']} />
    </div>
  );
}

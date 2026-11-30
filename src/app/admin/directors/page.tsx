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
import { PRESETS } from '@/lib/admin/imagePresets';
import { useCollection } from '@/lib/admin/useCollection';
import { usablePhotoUrl } from '@/lib/photoUrl';
import type { DirectorRow } from '@/lib/types';

// Suggestions only: the field still accepts any title. Spelt the way the site
// writes them, in sentence case.
const ROLES = ['President', 'Vice president', 'Treasurer', 'Secretary', 'Captain', 'Director'];

const arrow =
  'cursor-pointer rounded-lg p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 disabled:opacity-30';

export default function DirectorsPage() {
  const blank = useCallback(() => ({ name: '', role: '', photo_url: null, sort_order: 0 }), []);
  const directors = useCollection<DirectorRow>({
    table: 'directors',
    order: 'sort_order',
    blank,
    label: 'director',
  });

  // Says, before anyone saves, how the About page will lay out the board.
  // Photos are counted the way the website counts them, so a pasted link that
  // the site cannot show does not count.
  const named = directors.rows.filter((d) => d.name.trim() !== '');
  const withPhoto = named.filter((d) => usablePhotoUrl(d.photo_url)).length;
  const photoNote =
    named.length === 0 || withPhoto === named.length
      ? null
      : withPhoto === 0
        ? 'No photos yet, so the board shows as a list of names.'
        : `${withPhoto} of ${named.length} ${withPhoto === 1 ? 'has' : 'have'} a photo. The others show their initials.`;

  return (
    <div className="mx-auto max-w-4xl space-y-8 pb-12">
      <AdminHeader
        title="Directors"
        description="The volunteer board on the About page. Check each director is happy to have their photo online."
      />

      <Card
        title="Current board"
        description="Shown in this order. Put the president first."
        action={directors.loadError ? undefined : <AddButton onClick={directors.add} label="Add director" />}
      >
        {directors.loading ? (
          <Loading what="directors" />
        ) : directors.loadError ? (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-6 py-10 text-center text-sm text-amber-800">
            The board could not be loaded, so it cannot be edited right now. Reload the page to try
            again.
          </p>
        ) : directors.rows.length === 0 ? (
          <EmptyState>No directors listed yet. Add one and the board appears on the About page.</EmptyState>
        ) : (
          <div className="space-y-6">
            <datalist id="director-roles">
              {ROLES.map((role) => (
                <option key={role} value={role} />
              ))}
            </datalist>

            {directors.rows.map((d, i) => (
              <div key={d.id} className="border-b border-gray-100 pb-6 last:border-0 last:pb-0">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1 space-y-4">
                    {!d.name.trim() && (
                      <p className="text-xs font-medium text-amber-700">
                        Hidden from the website until it has a name.
                      </p>
                    )}
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="Name">
                        {/* autoComplete off stops the browser offering the volunteer's own name. */}
                        <input
                          type="text"
                          value={d.name}
                          maxLength={60}
                          autoComplete="off"
                          onChange={(e) => directors.update(d.id, { name: e.target.value })}
                          className={input}
                        />
                      </Field>
                      <Field
                        label="Role"
                        hint="For example President, Treasurer or Captain. Leave blank to show Director."
                      >
                        <input
                          type="text"
                          list="director-roles"
                          value={d.role}
                          maxLength={60}
                          autoComplete="off"
                          onChange={(e) => directors.update(d.id, { role: e.target.value })}
                          className={input}
                        />
                      </Field>
                    </div>
                    <div>
                      <ImageField
                        label="Photo"
                        hint="Optional. Head and shoulders, facing the camera, in good light."
                        value={d.photo_url ?? ''}
                        onChange={(url) => directors.update(d.id, { photo_url: url || null })}
                        folder="directors"
                        preset={PRESETS.portrait}
                      />
                      {d.photo_url?.trim() && !usablePhotoUrl(d.photo_url) && (
                        <p className="mt-2 text-xs font-medium text-amber-700">
                          The website cannot show a photo from this address, so it will show their
                          initials. Use Upload image instead.
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-center gap-1">
                    <button
                      onClick={() => directors.move(d.id, -1)}
                      disabled={i === 0}
                      aria-label="Move director up"
                      className={arrow}
                    >
                      <ChevronUp size={16} />
                    </button>
                    <button
                      onClick={() => directors.move(d.id, 1)}
                      disabled={i === directors.rows.length - 1}
                      aria-label="Move director down"
                      className={arrow}
                    >
                      <ChevronDown size={16} />
                    </button>
                    <DeleteButton onClick={() => directors.remove(d, d.name.trim())} label="Delete director" />
                  </div>
                </div>
              </div>
            ))}

            <div className="flex flex-wrap items-center justify-end gap-4">
              {photoNote && <p className="mr-auto text-sm text-gray-500">{photoNote}</p>}
              <SaveButton saving={directors.saving} onClick={directors.save} />
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

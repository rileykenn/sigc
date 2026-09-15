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
  Loading,
  SaveButton,
  input,
  textarea,
} from '@/components/admin/ui';
import { useCollection } from '@/lib/admin/useCollection';
import type { CompetitionRow } from '@/lib/types';

export default function CompetitionsAdminPage() {
  const blank = useCallback(
    () => ({ slug: '', title: '', day: '', kind: '', description: '', sort_order: 0 }),
    []
  );
  const comps = useCollection<CompetitionRow>({
    table: 'competitions',
    order: 'sort_order',
    blank,
    label: 'competition',
  });

  const save = () => {
    // The reference is what the "About this competition" links point at, so it
    // has to be filled in and unique.
    const withRefs = comps.rows.map((c) =>
      c.slug.trim() ? c : { ...c, slug: c.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || crypto.randomUUID() }
    );
    comps.setRows(withRefs);
    comps.save(withRefs);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8 pb-12">
      <AdminHeader
        title="Competition days"
        description="The weekly competition days listed on the competition days page and summarised on What's on."
      />

      <Card
        title="Weekly competitions"
        description="Shown in this order."
        action={<AddButton onClick={comps.add} label="Add competition" />}
      >
        {comps.loading ? (
          <Loading what="competitions" />
        ) : comps.rows.length === 0 ? (
          <EmptyState>No competition days yet. Add one to get started.</EmptyState>
        ) : (
          <div className="space-y-6">
            {comps.rows.map((comp, i) => (
              <div key={comp.id} className="flex items-start gap-2 border-b border-gray-100 pb-6 last:border-0 last:pb-0">
                <div className="min-w-0 flex-1 space-y-4">
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Field label="Name">
                      <input
                        type="text"
                        value={comp.title}
                        placeholder="Men's competition"
                        onChange={(e) => comps.update(comp.id, { title: e.target.value })}
                        className={input}
                      />
                    </Field>
                    <Field label="Day">
                      <input
                        type="text"
                        value={comp.day}
                        placeholder="Every Sunday"
                        onChange={(e) => comps.update(comp.id, { day: e.target.value })}
                        className={input}
                      />
                    </Field>
                    <Field label="Kind">
                      <input
                        type="text"
                        value={comp.kind}
                        placeholder="AGU competition"
                        onChange={(e) => comps.update(comp.id, { kind: e.target.value })}
                        className={input}
                      />
                    </Field>
                  </div>
                  <Field label="Description">
                    <textarea
                      value={comp.description}
                      onChange={(e) => comps.update(comp.id, { description: e.target.value })}
                      className={textarea}
                    />
                  </Field>
                  <Field
                    label="Reference"
                    hint="Used by the links from What's on. Leave it alone unless you know you need to change it."
                  >
                    <input
                      type="text"
                      value={comp.slug}
                      placeholder="mens"
                      onChange={(e) => comps.update(comp.id, { slug: e.target.value })}
                      className={`${input} font-mono text-xs`}
                    />
                  </Field>
                </div>
                <div className="flex shrink-0 flex-col items-center gap-1">
                  <button
                    onClick={() => comps.move(comp.id, -1)}
                    disabled={i === 0}
                    aria-label="Move competition up"
                    className="cursor-pointer rounded-lg p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 disabled:opacity-30"
                  >
                    <ChevronUp size={16} />
                  </button>
                  <button
                    onClick={() => comps.move(comp.id, 1)}
                    disabled={i === comps.rows.length - 1}
                    aria-label="Move competition down"
                    className="cursor-pointer rounded-lg p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 disabled:opacity-30"
                  >
                    <ChevronDown size={16} />
                  </button>
                  <DeleteButton onClick={() => comps.remove(comp, comp.title)} label="Delete competition" />
                </div>
              </div>
            ))}
            <div className="flex justify-end">
              <SaveButton saving={comps.saving} onClick={save} />
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

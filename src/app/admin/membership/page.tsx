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
  Loading,
  SaveButton,
  input,
  textarea,
} from '@/components/admin/ui';
import { useCollection } from '@/lib/admin/useCollection';
import type { MembershipTypeRow } from '@/lib/types';

export default function MembershipAdminPage() {
  const blank = useCallback(
    () => ({ slug: '', label: '', price: '', description: '', sort_order: 0 }),
    []
  );
  const types = useCollection<MembershipTypeRow>({
    table: 'membership_types',
    order: 'sort_order',
    blank,
    label: 'membership type',
  });

  return (
    <div className="mx-auto max-w-4xl space-y-8 pb-12">
      <AdminHeader
        title="Membership"
        description="The membership tiers and prices offered on the membership page and quoted on the green fees page."
      />

      <Card
        title="Membership types"
        description="Shown in this order on the application form."
        action={<AddButton onClick={types.add} label="Add type" />}
      >
        {types.loading ? (
          <Loading what="membership types" />
        ) : types.rows.length === 0 ? (
          <EmptyState>No membership types yet. Add one to get started.</EmptyState>
        ) : (
          <div className="space-y-6">
            {types.rows.map((type, i) => (
              <div key={type.id} className="border-b border-gray-100 pb-6 last:border-0 last:pb-0">
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Name">
                    <input
                      type="text"
                      value={type.label}
                      placeholder="Full member"
                      onChange={(e) => types.update(type.id, { label: e.target.value })}
                      className={input}
                    />
                  </Field>
                  <Field label="Price">
                    <input
                      type="text"
                      value={type.price}
                      placeholder="$360/yr"
                      onChange={(e) => types.update(type.id, { price: e.target.value })}
                      className={input}
                    />
                  </Field>
                  <Field label="Reference" hint="Saved with each application. Do not change it once people have applied.">
                    <input
                      type="text"
                      value={type.slug}
                      placeholder="full"
                      onChange={(e) => types.update(type.id, { slug: e.target.value })}
                      className={`${input} font-mono text-xs`}
                    />
                  </Field>
                </div>
                <div className="mt-4 flex items-end gap-2">
                  <div className="flex-1">
                    <Field label="Description">
                      <textarea
                        value={type.description}
                        onChange={(e) => types.update(type.id, { description: e.target.value })}
                        className={textarea}
                      />
                    </Field>
                  </div>
                  <div className="flex flex-col items-center gap-1 pb-1">
                    <button
                      onClick={() => types.move(type.id, -1)}
                      disabled={i === 0}
                      aria-label="Move type up"
                      className="cursor-pointer rounded-lg p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 disabled:opacity-30"
                    >
                      <ChevronUp size={16} />
                    </button>
                    <button
                      onClick={() => types.move(type.id, 1)}
                      disabled={i === types.rows.length - 1}
                      aria-label="Move type down"
                      className="cursor-pointer rounded-lg p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 disabled:opacity-30"
                    >
                      <ChevronDown size={16} />
                    </button>
                    <DeleteButton onClick={() => types.remove(type, type.label)} label="Delete membership type" />
                  </div>
                </div>
              </div>
            ))}
            <div className="flex justify-end">
              <SaveButton saving={types.saving} onClick={types.save} />
            </div>
          </div>
        )}
      </Card>

      <SettingsForm groups={['membership']} />
    </div>
  );
}

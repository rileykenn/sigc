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
  textarea,
} from '@/components/admin/ui';
import { PRESETS } from '@/lib/admin/imagePresets';
import { useCollection } from '@/lib/admin/useCollection';
import type { SponsorRow } from '@/lib/types';

export default function SponsorsPage() {
  const blank = useCallback(
    () => ({ name: '', blurb: '', website_url: null, logo_url: null, sort_order: 0 }),
    []
  );
  const sponsors = useCollection<SponsorRow>({
    table: 'sponsors',
    order: 'sort_order',
    blank,
    label: 'sponsor',
  });

  return (
    <div className="mx-auto max-w-4xl space-y-8 pb-12">
      <AdminHeader
        title="Sponsors"
        description="The businesses listed on the sponsorship page. A sponsor with no logo shows their name instead."
      />

      <Card
        title="Current sponsors"
        description="Shown in this order."
        action={<AddButton onClick={sponsors.add} label="Add sponsor" />}
      >
        {sponsors.loading ? (
          <Loading what="sponsors" />
        ) : sponsors.rows.length === 0 ? (
          <EmptyState>No sponsors listed yet. Add one and it appears on the sponsorship page.</EmptyState>
        ) : (
          <div className="space-y-6">
            {sponsors.rows.map((sponsor, i) => (
              <div key={sponsor.id} className="border-b border-gray-100 pb-6 last:border-0 last:pb-0">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1 space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="Business name">
                        <input
                          type="text"
                          value={sponsor.name}
                          onChange={(e) => sponsors.update(sponsor.id, { name: e.target.value })}
                          className={input}
                        />
                      </Field>
                      <Field label="Website" hint="Optional. Leave blank and the name will not be a link.">
                        <input
                          type="url"
                          value={sponsor.website_url ?? ''}
                          placeholder="https://example.com.au"
                          onChange={(e) => sponsors.update(sponsor.id, { website_url: e.target.value || null })}
                          className={input}
                        />
                      </Field>
                    </div>
                    <Field label="Short description" hint="Optional. One line about the business.">
                      <textarea
                        value={sponsor.blurb}
                        onChange={(e) => sponsors.update(sponsor.id, { blurb: e.target.value })}
                        className={textarea}
                      />
                    </Field>
                    <ImageField
                      label="Logo"
                      hint="Optional. A PNG with a transparent background looks best."
                      value={sponsor.logo_url ?? ''}
                      onChange={(url) => sponsors.update(sponsor.id, { logo_url: url || null })}
                      folder="sponsors"
                      preset={PRESETS.logo}
                    />
                  </div>
                  <div className="flex shrink-0 flex-col items-center gap-1">
                    <button
                      onClick={() => sponsors.move(sponsor.id, -1)}
                      disabled={i === 0}
                      aria-label="Move sponsor up"
                      className="cursor-pointer rounded-lg p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 disabled:opacity-30"
                    >
                      <ChevronUp size={16} />
                    </button>
                    <button
                      onClick={() => sponsors.move(sponsor.id, 1)}
                      disabled={i === sponsors.rows.length - 1}
                      aria-label="Move sponsor down"
                      className="cursor-pointer rounded-lg p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 disabled:opacity-30"
                    >
                      <ChevronDown size={16} />
                    </button>
                    <DeleteButton onClick={() => sponsors.remove(sponsor, sponsor.name)} label="Delete sponsor" />
                  </div>
                </div>
              </div>
            ))}
            <div className="flex justify-end">
              <SaveButton saving={sponsors.saving} onClick={sponsors.save} />
            </div>
          </div>
        )}
      </Card>

      <SettingsForm groups={['sponsorship']} />
    </div>
  );
}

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
import { TEES } from '@/lib/tees';
import type { CourseRuleRow, HoleRow } from '@/lib/types';

// Whole numbers only, and never NaN, so a cleared box reads as 0 rather than
// writing null into a not-null column.
const num = (value: string) => Math.max(0, Math.round(Number(value) || 0));

// "blue and red": the tees the 3D course map shows.
const MAP_TEES = TEES.filter((t) => t.onMap)
  .map((t) => t.label.toLowerCase())
  .join(' and ');

export default function CourseGuidePage() {
  const blankHole = useCallback(
    () => ({
      number: 0,
      par: 4,
      stroke_index: 1,
      metres_white: 0,
      metres_blue: 0,
      metres_red: 0,
      description: '',
      tip: '',
      photo_url: null,
    }),
    []
  );
  const blankRule = useCallback(() => ({ body: '', sort_order: 0 }), []);

  const holes = useCollection<HoleRow>({ table: 'holes', order: 'number', blank: blankHole, label: 'hole' });
  const rules = useCollection<CourseRuleRow>({ table: 'course_rules', order: 'sort_order', blank: blankRule, label: 'rule' });

  return (
    <div className="mx-auto max-w-4xl space-y-8 pb-12">
      <AdminHeader
        title="Course guide"
        description="The scorecard, the hole-by-hole guide and the local rules on the course page."
      />

      <Card
        title="Hole by hole"
        description={`Par, index and tee distances feed the scorecard, and the ${MAP_TEES} distances also show on the 3D course map. Leave a tee at 0 until it is measured; it stays off the website until then. The description and tip appear when a hole is opened.`}
        action={<AddButton onClick={holes.add} label="Add hole" />}
      >
        {holes.loading ? (
          <Loading what="holes" />
        ) : holes.rows.length === 0 ? (
          <EmptyState>No holes yet. Add one to get started.</EmptyState>
        ) : (
          <div className="space-y-8">
            {holes.rows.map((hole) => (
              <div key={hole.id} className="border-b border-gray-100 pb-8 last:border-0 last:pb-0">
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="text-base font-bold text-gray-900">Hole {hole.number || '?'}</h3>
                  <DeleteButton onClick={() => holes.remove(hole, `hole ${hole.number}`)} label="Delete hole" />
                </div>

                <div className="grid grid-cols-3 gap-4">
                  <Field label="Hole">
                    <input
                      type="number"
                      value={hole.number}
                      onChange={(e) => holes.update(hole.id, { number: num(e.target.value) })}
                      className={input}
                    />
                  </Field>
                  <Field label="Par">
                    <input
                      type="number"
                      value={hole.par}
                      onChange={(e) => holes.update(hole.id, { par: num(e.target.value) })}
                      className={input}
                    />
                  </Field>
                  <Field label="Index">
                    <input
                      type="number"
                      value={hole.stroke_index}
                      onChange={(e) => holes.update(hole.id, { stroke_index: num(e.target.value) })}
                      className={input}
                    />
                  </Field>
                </div>

                {/* White, blue, red: the order the course guide lists them in.
                    items-end keeps the boxes level when one label wraps. */}
                <div className="mt-4 grid grid-cols-3 items-end gap-4">
                  {TEES.map((tee) => (
                    <Field key={tee.id} label={`${tee.label} tees (m)`}>
                      <input
                        type="number"
                        value={hole[tee.column]}
                        onChange={(e) =>
                          holes.update(hole.id, { [tee.column]: num(e.target.value) } as Partial<HoleRow>)
                        }
                        className={input}
                      />
                    </Field>
                  ))}
                </div>

                <div className="mt-4 space-y-4">
                  <Field label="Description">
                    <textarea
                      value={hole.description}
                      onChange={(e) => holes.update(hole.id, { description: e.target.value })}
                      className={textarea}
                    />
                  </Field>
                  <Field label="Local tip">
                    <textarea
                      value={hole.tip}
                      onChange={(e) => holes.update(hole.id, { tip: e.target.value })}
                      className={textarea}
                    />
                  </Field>
                  <ImageField
                    label="Hole photo"
                    hint="Optional. Shown when someone opens this hole on the course page, and at the top of its card on the 3D course map in place of the drone still."
                    value={hole.photo_url ?? ''}
                    onChange={(url) => holes.update(hole.id, { photo_url: url || null })}
                    folder="holes"
                    preset={PRESETS.wideSm}
                  />
                </div>
              </div>
            ))}
            <div className="flex justify-end">
              <SaveButton saving={holes.saving} onClick={holes.save} />
            </div>
          </div>
        )}
      </Card>

      <Card
        title="Course etiquette and local rules"
        description="One rule per line, numbered on the page in this order."
        action={<AddButton onClick={rules.add} label="Add rule" />}
      >
        {rules.loading ? (
          <Loading what="rules" />
        ) : rules.rows.length === 0 ? (
          <EmptyState>No rules yet. Add one to get started.</EmptyState>
        ) : (
          <div className="space-y-3">
            {rules.rows.map((rule, i) => (
              <div key={rule.id} className="flex items-center gap-2">
                <span className="w-6 shrink-0 text-right text-sm tabular-nums text-gray-400">{i + 1}</span>
                <input
                  type="text"
                  value={rule.body}
                  onChange={(e) => rules.update(rule.id, { body: e.target.value })}
                  className={input}
                />
                <button
                  onClick={() => rules.move(rule.id, -1)}
                  disabled={i === 0}
                  aria-label="Move rule up"
                  className="cursor-pointer rounded-lg p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 disabled:opacity-30"
                >
                  <ChevronUp size={16} />
                </button>
                <button
                  onClick={() => rules.move(rule.id, 1)}
                  disabled={i === rules.rows.length - 1}
                  aria-label="Move rule down"
                  className="cursor-pointer rounded-lg p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 disabled:opacity-30"
                >
                  <ChevronDown size={16} />
                </button>
                <DeleteButton onClick={() => rules.remove(rule, rule.body)} label="Delete rule" />
              </div>
            ))}
            <div className="flex justify-end pt-2">
              <SaveButton saving={rules.saving} onClick={rules.save} />
            </div>
          </div>
        )}
      </Card>

      <SettingsForm groups={['course']} />
    </div>
  );
}

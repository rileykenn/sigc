'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { SETTING_GROUPS, SITE_DEFAULTS, type SiteSettings } from '@/lib/site';
import { Card, Field, ImageField, Loading, SaveButton, input, textarea } from '@/components/admin/ui';
import { PRESETS } from '@/lib/admin/imagePresets';

// Renders one or more groups from the settings registry as a form. Adding a
// field to src/lib/site.ts is enough to make it editable here.
export default function SettingsForm({
  groups,
  onSaved,
}: {
  groups: string[];
  onSaved?: () => void;
}) {
  const [values, setValues] = useState<SiteSettings>(SITE_DEFAULTS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const shown = SETTING_GROUPS.filter((g) => groups.includes(g.id));

  useEffect(() => {
    let cancelled = false;
    createClient()
      .from('site_settings')
      .select('key, value')
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) toast.error('Could not load settings', { description: error.message });
        else if (data) {
          const stored = Object.fromEntries((data as { key: string; value: string }[]).map((r) => [r.key, r.value]));
          setValues({ ...SITE_DEFAULTS, ...stored });
        }
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const set = (key: string, value: string) => setValues((v) => ({ ...v, [key]: value }));

  const save = async () => {
    setSaving(true);
    // Only the fields on screen are written, so two admin pages editing
    // different groups cannot overwrite each other.
    const rows = shown.flatMap((g) => g.fields.map((f) => ({ key: f.key, value: values[f.key] ?? '' })));
    const { error } = await createClient().from('site_settings').upsert(rows);
    setSaving(false);
    if (error) {
      toast.error('Could not save settings', { description: error.message });
      return;
    }
    toast.success('Saved', { description: 'The live website will show your changes within five minutes.' });
    onSaved?.();
  };

  if (loading) return <Loading what="settings" />;

  return (
    <div className="space-y-8">
      {shown.map((group) => (
        <Card key={group.id} title={group.title} description={group.description}>
          <div className="space-y-5">
            {group.fields.map((field) =>
              field.type === 'image' ? (
                <ImageField
                  key={field.key}
                  label={field.label}
                  hint={field.hint}
                  value={values[field.key] ?? ''}
                  onChange={(url) => set(field.key, url)}
                  folder={group.id}
                  preset={PRESETS[field.preset ?? 'wideSm']}
                />
              ) : (
                <Field key={field.key} label={field.label} hint={field.hint}>
                  {field.type === 'textarea' ? (
                    <textarea
                      value={values[field.key] ?? ''}
                      onChange={(e) => set(field.key, e.target.value)}
                      className={textarea}
                    />
                  ) : (
                    <input
                      type="text"
                      value={values[field.key] ?? ''}
                      onChange={(e) => set(field.key, e.target.value)}
                      className={input}
                    />
                  )}
                </Field>
              )
            )}
          </div>
        </Card>
      ))}
      <div className="flex justify-end">
        <SaveButton saving={saving} onClick={save} />
      </div>
    </div>
  );
}

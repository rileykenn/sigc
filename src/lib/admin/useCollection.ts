'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';

type Row = { id: string; sort_order?: number };

// Load, edit and save one CMS table. Every list editor in the admin works the
// same way: pull the rows, edit them in place, then upsert the lot in one go.
// Rows that carry a sort_order are renumbered from their on-screen order at
// save time, so moving a row up is just moving it in the array.
export function useCollection<T extends Row>(options: {
  table: string;
  order: string;
  /** A fresh, unsaved row. The id is filled in for you. */
  blank: () => Omit<T, 'id'>;
  /** Used in the toasts, e.g. "sponsor". */
  label: string;
}) {
  const { table, order, blank, label } = options;
  const [rows, setRows] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  // Set when the first load fails, so a page can say so instead of showing its
  // empty state and inviting entries that could never be saved.
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    createClient()
      .from(table)
      .select('*')
      .order(order)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          toast.error(`Could not load ${label}s`, { description: error.message });
          setLoadError(error.message);
        } else setRows(data as T[]);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [table, order, label]);

  const update = useCallback(
    (id: string, patch: Partial<T>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r))),
    []
  );

  const add = useCallback(
    () => setRows((rs) => [...rs, { ...blank(), id: crypto.randomUUID() } as T]),
    [blank]
  );

  const move = useCallback((id: string, direction: -1 | 1) => {
    setRows((rs) => {
      const i = rs.findIndex((r) => r.id === id);
      const j = i + direction;
      if (i < 0 || j < 0 || j >= rs.length) return rs;
      const next = [...rs];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  }, []);

  const remove = useCallback(
    async (row: T, name: string) => {
      if (!window.confirm(`Delete the ${label} "${name || 'new'}"? This cannot be undone.`)) return;
      const { error } = await createClient().from(table).delete().eq('id', row.id);
      if (error) {
        toast.error(`Could not delete that ${label}`, { description: error.message });
        return;
      }
      setRows((rs) => rs.filter((r) => r.id !== row.id));
      toast.success(`${label[0].toUpperCase()}${label.slice(1)} deleted`);
    },
    [table, label]
  );

  // `override` lets a page massage the rows just before writing them (filling
  // in a missing slug, say) without waiting for a state update to land first.
  const save = useCallback(async (override?: T[]) => {
    setSaving(true);
    const source = override ?? rows;
    const payload = source.map((r, i) => ('sort_order' in r ? { ...r, sort_order: i + 1 } : r));
    // A row added in the browser lacks the columns the database fills in
    // itself, such as news.created_at, while the rows loaded from it carry
    // them. By default a bulk upsert writes NULL into those gaps, which a
    // NOT NULL column rejects, failing the whole save the moment a second row
    // is added. defaultToNull: false fills them from the column defaults
    // instead, and select() hands every row back as stored, so a row added
    // this session carries those columns from then on and a second save
    // leaves them alone.
    const { data, error } = await createClient().from(table).upsert(payload, { defaultToNull: false }).select();
    setSaving(false);
    if (error) {
      toast.error(`Could not save ${label}s`, { description: error.message });
      return false;
    }
    // Keep the on-screen order; take each row's stored copy where there is one.
    const stored = new Map(((data ?? []) as T[]).map((r) => [r.id, r]));
    setRows(payload.map((r) => stored.get(r.id) ?? r) as T[]);
    toast.success('Saved', { description: 'The live website will show your changes within five minutes.' });
    return true;
  }, [rows, table, label]);

  return { rows, setRows, loading, loadError, saving, add, update, move, remove, save };
}

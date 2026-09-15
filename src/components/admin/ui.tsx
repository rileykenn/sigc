'use client';

import { useRef, useState } from 'react';
import Image from 'next/image';
import { ImageUp, Loader2, Plus, Save, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';

// Shared furniture for the admin screens, so every editor looks the same and a
// new one is a page of fields rather than a page of markup.

export const input =
  'w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 outline-none transition-colors focus:border-fairway-500 focus:ring-1 focus:ring-fairway-500';

export const textarea = `${input} min-h-28 leading-relaxed`;

export function AdminHeader({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-gray-900">{title}</h1>
        <p className="mt-2 text-gray-500">{description}</p>
      </div>
      {children}
    </div>
  );
}

export function SaveButton({ saving, onClick }: { saving: boolean; onClick: () => void }) {
  return (
    <button
      onClick={() => onClick()}
      disabled={saving}
      className="flex cursor-pointer items-center gap-2 rounded-xl bg-fairway-700 px-5 py-2.5 font-medium text-white shadow-sm transition-colors hover:bg-fairway-800 disabled:opacity-70"
    >
      {saving ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}
      Save changes
    </button>
  );
}

export function AddButton({ onClick, label = 'Add' }: { onClick: () => void; label?: string }) {
  return (
    <button
      onClick={() => onClick()}
      className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-fairway-600 shadow-sm ring-1 ring-gray-200 transition-colors hover:text-fairway-700"
    >
      <Plus size={16} />
      {label}
    </button>
  );
}

export function DeleteButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      onClick={() => onClick()}
      aria-label={label}
      className="cursor-pointer rounded-lg p-2 text-gray-400 transition-colors hover:bg-red-50 hover:text-red-500"
    >
      <Trash2 size={16} />
    </button>
  );
}

export function Card({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-gray-100">
      <div className="flex items-center justify-between gap-4 border-b border-gray-100 bg-gray-50 px-6 py-5">
        <div>
          <h2 className="text-lg font-bold text-gray-900">{title}</h2>
          {description && <p className="mt-0.5 text-sm text-gray-500">{description}</p>}
        </div>
        {action}
      </div>
      <div className="p-6">{children}</div>
    </section>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-gray-700">{label}</span>
      {hint && <span className="mt-0.5 block text-xs text-gray-500">{hint}</span>}
      <span className="mt-1.5 block">{children}</span>
    </label>
  );
}

export function Loading({ what }: { what: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-24 text-gray-400">
      <Loader2 size={20} className="animate-spin" /> Loading {what}…
    </div>
  );
}

export function EmptyState({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-xl border border-dashed border-gray-200 py-10 text-center text-sm text-gray-500">
      {children}
    </p>
  );
}

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

// Uploads to the public `media` bucket and hands back the public URL. Existing
// photos are kept under their original /images path, so the field accepts both
// an uploaded URL and a typed-in path.
export function ImageField({
  label,
  hint,
  value,
  onChange,
  folder = 'uploads',
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (url: string) => void;
  folder?: string;
}) {
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const upload = async (file: File) => {
    if (file.size > MAX_UPLOAD_BYTES) {
      toast.error('That image is too large', { description: 'Images must be under 10 MB. Try resizing it first.' });
      return;
    }
    setUploading(true);
    const ext = file.name.split('.').pop()?.toLowerCase() ?? 'jpg';
    const path = `${folder}/${crypto.randomUUID()}.${ext}`;
    const supabase = createClient();
    const { error } = await supabase.storage.from('media').upload(path, file, {
      cacheControl: '31536000',
      contentType: file.type,
    });
    setUploading(false);
    if (error) {
      toast.error('Could not upload that image', { description: error.message });
      return;
    }
    const { data } = supabase.storage.from('media').getPublicUrl(path);
    onChange(data.publicUrl);
    toast.success('Image uploaded', { description: 'Remember to save your changes.' });
  };

  return (
    <div>
      <span className="text-sm font-medium text-gray-700">{label}</span>
      {hint && <span className="mt-0.5 block text-xs text-gray-500">{hint}</span>}
      <div className="mt-1.5 flex items-start gap-4">
        <div className="relative h-24 w-32 shrink-0 overflow-hidden rounded-lg bg-gray-100 ring-1 ring-gray-200">
          {value ? (
            <Image src={value} alt="" fill sizes="128px" className="object-cover" unoptimized />
          ) : (
            <span className="flex h-full items-center justify-center text-xs text-gray-400">No image</span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-fairway-600 shadow-sm ring-1 ring-gray-200 transition-colors hover:text-fairway-700 disabled:opacity-70"
            >
              {uploading ? <Loader2 size={16} className="animate-spin" /> : <ImageUp size={16} />}
              {uploading ? 'Uploading…' : 'Upload image'}
            </button>
            {value && (
              <button
                type="button"
                onClick={() => onChange('')}
                className="flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-gray-500 transition-colors hover:text-red-500"
              >
                <X size={16} />
                Remove
              </button>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) upload(file);
              e.target.value = '';
            }}
          />
          <input
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="/images/example.webp"
            className={`${input} mt-2 font-mono text-xs`}
          />
        </div>
      </div>
    </div>
  );
}

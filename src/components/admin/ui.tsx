'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { Crop, ImageUp, Loader2, Plus, Save, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import CropModal from '@/components/admin/CropModal';
import {
  PRESETS,
  galleryPreset,
  nearestGalleryShape,
  type ImagePreset,
} from '@/lib/admin/imagePresets';
import {
  ImageError,
  decode,
  defaultCrop,
  keptFraction,
  render,
  type CropRect,
  type ImageErrorCode,
} from '@/lib/admin/processImage';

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
// Every message a person can actually see when an upload fails. The raw storage
// and decoder text is logged instead: it is what made the old failures unreadable.
const UPLOAD_ERRORS: Record<ImageErrorCode, { title: string; description: string }> = {
  NOT_A_PHOTO: {
    title: 'That looks like a document, not a photo',
    description: 'Open it, take a screenshot of the page you want, then upload the screenshot.',
  },
  HEIC: {
    title: 'iPhone photos need one extra step',
    description:
      'Email the photo to yourself, then upload the copy that arrives. To stop this happening again, open Settings, then Camera, then Formats on the iPhone, and choose Most Compatible.',
  },
  CANT_DECODE: {
    title: 'We could not open that photo',
    description: 'The file may be damaged. Try a different photo.',
  },
  PASSTHROUGH_TOO_BIG: {
    title: 'That file is too large',
    description:
      'Animated images and logo files need to be under 10 MB. A normal photo is fine at any size.',
  },
};

// Keep at least this much of the photo and we trim it silently. Below it, enough
// is being thrown away that someone should say which part to keep.
const ASK_BELOW_KEPT = 0.9;

/** The decoded photo, held only while the field is on screen. */
type Source = { bitmap: ImageBitmap; objectUrl: string; file: File };

// Uploads to the public `media` bucket and hands back the public URL. Photos are
// resized, cropped to the shape of the slot they are going into, and re-encoded
// before they leave the browser, so nothing here depends on what came off the
// camera. Existing photos are kept under their original /images path, so the
// field still accepts a typed-in path as well as an uploaded URL.
export function ImageField({
  label,
  hint,
  value,
  onChange,
  folder = 'uploads',
  preset = PRESETS.wideSm,
  shapes,
  shapeValue,
  onShapeChange,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (url: string) => void;
  folder?: string;
  /** What shape and size this slot needs. See src/lib/admin/imagePresets.ts. */
  preset?: ImagePreset;
  /** Gallery only: lets the frame shape be changed from inside the crop dialog. */
  shapes?: { value: string; label: string; aspect: number }[];
  shapeValue?: string;
  onShapeChange?: (value: string) => void;
}) {
  const [phase, setPhase] = useState<'idle' | 'working' | 'uploading'>('idle');
  const [cropFor, setCropFor] = useState<ImagePreset | null>(null);
  const [chosenShape, setChosenShape] = useState(shapeValue);
  const [canAdjust, setCanAdjust] = useState(false);
  const [looksSmall, setLooksSmall] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // The decoded photo is held so the crop can be redone without reading the file
  // again, and the crop dialog renders from it. State rather than a ref because
  // it is read during render.
  const [source, setSource] = useState<Source | null>(null);

  // A 24 megapixel frame is around 90 MB once decoded, so each one is released
  // as soon as it is replaced, and again when the field leaves the screen.
  useEffect(() => {
    if (!source) return;
    return () => {
      source.bitmap.close();
      URL.revokeObjectURL(source.objectUrl);
    };
  }, [source]);

  const upload = useCallback(
    async (blob: Blob, ext: string, contentType: string) => {
      setPhase('uploading');
      // Extension and content type both come from what we produced. The original
      // filename no longer describes these bytes, and a mismatch is rejected.
      const path = `${folder}/${crypto.randomUUID()}.${ext}`;
      const supabase = createClient();
      const { error } = await supabase.storage.from('media').upload(path, blob, {
        cacheControl: '31536000',
        contentType,
      });
      setPhase('idle');

      if (error) {
        console.error('Media upload failed', error);
        const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
        toast.error(offline ? 'Could not reach the website' : 'Could not upload that photo', {
          description: offline
            ? 'Check your internet connection and try again.'
            : 'Please try again in a moment.',
        });
        return false;
      }

      const { data } = supabase.storage.from('media').getPublicUrl(path);
      onChange(data.publicUrl);
      toast.success('Image uploaded', { description: 'Remember to save your changes.' });
      return true;
    },
    [folder, onChange]
  );

  const finish = useCallback(
    async (src: Source, crop: CropRect, active: ImagePreset) => {
      setPhase('working');
      const processed = await render(src.bitmap, crop, active, src.file);
      setLooksSmall(active.fit === 'cover' && processed.width < active.maxWidth * 0.6);
      const ok = await upload(processed.blob, processed.ext, processed.contentType);
      // Only worth offering a redo once there is something on screen to judge.
      if (ok) setCanAdjust(true);
    },
    [upload]
  );

  const handleFile = async (file: File) => {
    setSource(null);
    setCanAdjust(false);
    setLooksSmall(false);
    setPhase('working');

    try {
      const decoded = await decode(file, preset);

      // Animations and vector logos would be destroyed by a canvas, so they go
      // up exactly as they arrived.
      if (decoded.kind === 'passthrough') {
        await upload(decoded.blob, decoded.ext, decoded.contentType);
        return;
      }

      const src: Source = {
        bitmap: decoded.bitmap,
        objectUrl: decoded.objectUrl,
        file,
      };
      setSource(src);

      // The gallery moves itself to the frame closest to the photo's own
      // proportions before working out whether anything needs cutting at all.
      let active = preset;
      if (shapes) {
        const shape = nearestGalleryShape(src.bitmap.width / src.bitmap.height);
        setChosenShape(shape.value);
        onShapeChange?.(shape.value);
        active = galleryPreset(shape.value);
      }

      const crop = defaultCrop(src.bitmap, active);
      if (active.fit === 'cover' && keptFraction(src.bitmap, crop) < ASK_BELOW_KEPT) {
        setPhase('idle');
        setCropFor(active);
        return;
      }

      await finish(src, crop, active);
    } catch (err) {
      setPhase('idle');
      if (!(err instanceof ImageError)) console.error('Image processing failed', err);
      const message = err instanceof ImageError ? UPLOAD_ERRORS[err.code] : UPLOAD_ERRORS.CANT_DECODE;
      toast.error(message.title, { description: message.description });
    }
  };

  const busy = phase !== 'idle';
  const buttonLabel =
    phase === 'working' ? 'Getting it ready…' : phase === 'uploading' ? 'Uploading…' : 'Upload image';
  // The preview frames the photo the way the website will, so what they approve
  // here is what the page shows.
  const previewAspect = preset.aspect ?? 4 / 3;

  return (
    <div>
      <span className="text-sm font-medium text-gray-700">{label}</span>
      {hint && <span className="mt-0.5 block text-xs text-gray-500">{hint}</span>}
      <div className="mt-1.5 flex items-start gap-4">
        <div
          className="relative w-32 shrink-0 overflow-hidden rounded-lg bg-gray-100 ring-1 ring-gray-200"
          style={{ aspectRatio: String(previewAspect) }}
        >
          {value ? (
            <Image
              src={value}
              alt=""
              fill
              sizes="128px"
              className={preset.fit === 'contain' ? 'object-contain' : 'object-cover'}
              unoptimized
            />
          ) : (
            <span className="flex h-full items-center justify-center text-xs text-gray-400">
              No image
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={busy}
              className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-fairway-600 shadow-sm ring-1 ring-gray-200 transition-colors hover:text-fairway-700 disabled:opacity-70"
            >
              {busy ? <Loader2 size={16} className="animate-spin" /> : <ImageUp size={16} />}
              {buttonLabel}
            </button>
            {canAdjust && source && !busy && (
              <button
                type="button"
                onClick={() => setCropFor(shapes ? galleryPreset(chosenShape ?? '') : preset)}
                className="flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-gray-500 transition-colors hover:text-fairway-700"
              >
                <Crop size={16} />
                Adjust crop
              </button>
            )}
            {value && !busy && (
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
          {looksSmall && (
            <p className="mt-2 text-xs text-amber-600">
              This photo is quite small and may look blurry on the website.
            </p>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFile(file);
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

      {cropFor && source && (
        <CropModal
          objectUrl={source.objectUrl}
          naturalWidth={source.bitmap.width}
          naturalHeight={source.bitmap.height}
          preset={cropFor}
          shapes={shapes}
          shapeValue={chosenShape}
          onShapeChange={(v) => {
            setChosenShape(v);
            onShapeChange?.(v);
          }}
          onCancel={() => setCropFor(null)}
          onConfirm={(crop) => {
            const active = shapes ? galleryPreset(chosenShape ?? '') : cropFor;
            setCropFor(null);
            void finish(source, crop, active);
          }}
        />
      )}
    </div>
  );
}

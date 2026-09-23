'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image as ImageIcon, X } from 'lucide-react';
import type { ImagePreset } from '@/lib/admin/imagePresets';
import type { CropRect } from '@/lib/admin/processImage';

type Shape = { value: string; label: string; aspect: number };

// Shows the whole photo with a fixed-shape window over it, and dims what falls
// outside. Deliberately not the avatar-picker model where the photo slides
// behind a fixed hole: the complaint being fixed here is about what got cut
// off, so what gets cut off has to stay on screen.

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export default function CropModal({
  objectUrl,
  naturalWidth,
  naturalHeight,
  preset,
  shapes,
  shapeValue,
  onShapeChange,
  onCancel,
  onConfirm,
}: {
  objectUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  preset: ImagePreset;
  /** Supplied only by the gallery, which lets the admin pick the frame shape. */
  shapes?: Shape[];
  shapeValue?: string;
  onShapeChange?: (value: string) => void;
  onCancel: () => void;
  onConfirm: (crop: CropRect) => void;
}) {
  const [activeShape, setActiveShape] = useState(shapeValue);
  const stageRef = useRef<HTMLDivElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  const aspect = useMemo(() => {
    if (shapes && activeShape) {
      return shapes.find((s) => s.value === activeShape)?.aspect ?? preset.aspect ?? 1;
    }
    return preset.aspect ?? naturalWidth / naturalHeight;
  }, [shapes, activeShape, preset.aspect, naturalWidth, naturalHeight]);

  // The largest window of this shape that fits inside the photo, and the
  // smallest we will let them shrink it to. The floor keeps the result from
  // being scaled up into mush, and because the window can never leave the photo
  // they also cannot produce blank bars down the sides.
  const { maxSw, minSw } = useMemo(() => {
    const fit = naturalWidth / naturalHeight > aspect ? naturalHeight * aspect : naturalWidth;
    const floor = Math.max(preset.maxWidth, Math.min(naturalWidth, naturalHeight) * 0.35);
    return { maxSw: fit, minSw: Math.min(fit, floor) };
  }, [naturalWidth, naturalHeight, aspect, preset.maxWidth]);

  // Size as a fraction of the available range, and the window's centre as a
  // fraction of the photo. Storing it this way means changing the shape or the
  // size pivots around what they were already looking at.
  const [size, setSize] = useState(1);
  const [centre, setCentre] = useState(() => {
    // Open exactly where the automatic crop would have landed, so confirming
    // without touching anything gives what they'd have got by not being asked.
    const sh = naturalWidth / naturalHeight > aspect ? naturalHeight : naturalWidth / aspect;
    return { x: 0.5, y: ((naturalHeight - sh) * 0.33 + sh / 2) / naturalHeight };
  });

  const crop = useMemo<CropRect>(() => {
    const sw = minSw + (maxSw - minSw) * size;
    const sh = sw / aspect;
    const sx = clamp(centre.x * naturalWidth - sw / 2, 0, naturalWidth - sw);
    const sy = clamp(centre.y * naturalHeight - sh / 2, 0, naturalHeight - sh);
    return { sx, sy, sw, sh };
  }, [minSw, maxSw, size, aspect, centre, naturalWidth, naturalHeight]);

  const reset = useCallback(() => {
    const source = naturalWidth / naturalHeight;
    const sh = source > aspect ? naturalHeight : naturalWidth / aspect;
    const sy = (naturalHeight - sh) * 0.33;
    setSize(1);
    setCentre({ x: 0.5, y: (sy + sh / 2) / naturalHeight });
  }, [naturalWidth, naturalHeight, aspect]);

  // Escape closes, matching the booking dialog and the mobile nav. Enter on the
  // focused button confirms, so the fastest correct answer is one keystroke.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    confirmRef.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  const drag = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, cx: centre.x, cy: centre.y };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    const stage = stageRef.current;
    if (!start || !stage) return;
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    setCentre({
      x: clamp(start.cx + (e.clientX - start.x) / rect.width, 0, 1),
      y: clamp(start.cy + (e.clientY - start.y) / rect.height, 0, 1),
    });
  };

  const endDrag = () => {
    drag.current = null;
  };

  const nudge = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = 0.01;
    const map: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = map[e.key];
    if (move) {
      e.preventDefault();
      setCentre((c) => ({ x: clamp(c.x + move[0], 0, 1), y: clamp(c.y + move[1], 0, 1) }));
      return;
    }
    if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      setSize((s) => clamp(s + 0.05, 0, 1));
    }
    if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      setSize((s) => clamp(s - 0.05, 0, 1));
    }
  };

  const pickShape = (shape: Shape) => {
    setActiveShape(shape.value);
    onShapeChange?.(shape.value);
  };

  // Percentages of the displayed photo, which is laid out at its own proportions
  // so the overlay lines up with it exactly at any size.
  const box = {
    left: `${(crop.sx / naturalWidth) * 100}%`,
    top: `${(crop.sy / naturalHeight) * 100}%`,
    width: `${(crop.sw / naturalWidth) * 100}%`,
    height: `${(crop.sh / naturalHeight) * 100}%`,
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-gray-900/60 backdrop-blur-sm" onClick={onCancel} />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Choose what to show"
        className="relative w-full max-w-xl space-y-5 rounded-2xl bg-white p-6 shadow-xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-gray-900">Choose what to show</h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close"
            className="cursor-pointer rounded-lg p-2 text-gray-400 hover:bg-gray-100"
          >
            <X size={18} />
          </button>
        </div>

        <p className="text-sm text-gray-500">
          {shapes
            ? 'Pick a shape, then drag the box over the part you want to keep.'
            : 'This photo is a different shape to the space on the website. Drag the box over the part you want to keep.'}
        </p>

        {shapes && (
          <div className="flex flex-wrap gap-2">
            {shapes.map((shape) => (
              <button
                key={shape.value}
                type="button"
                onClick={() => pickShape(shape)}
                aria-pressed={shape.value === activeShape}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                  shape.value === activeShape
                    ? 'bg-fairway-700 text-white'
                    : 'bg-white text-gray-600 ring-1 ring-gray-200 hover:bg-gray-50'
                }`}
              >
                {shape.label}
              </button>
            ))}
          </div>
        )}

        <div className="flex justify-center">
          <div ref={stageRef} className="relative w-fit max-w-full overflow-hidden rounded-xl bg-gray-100">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={objectUrl}
              alt=""
              draggable={false}
              className="block max-h-[420px] w-auto max-w-full select-none"
            />

            <div
              role="slider"
              tabIndex={0}
              aria-label="Part of the photo to keep"
              aria-valuenow={Math.round(size * 100)}
              aria-valuemin={0}
              aria-valuemax={100}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onKeyDown={nudge}
              style={{ ...box, boxShadow: '0 0 0 9999px rgba(0,0,0,0.55)' }}
              className="absolute cursor-move touch-none ring-2 ring-white outline-none focus-visible:ring-4 focus-visible:ring-fairway-400"
            >
              {/* Rule-of-thirds guides, to help line a horizon up. */}
              <div className="pointer-events-none absolute inset-0">
                <div className="absolute left-1/3 top-0 h-full w-px bg-white/30" />
                <div className="absolute left-2/3 top-0 h-full w-px bg-white/30" />
                <div className="absolute left-0 top-1/3 h-px w-full bg-white/30" />
                <div className="absolute left-0 top-2/3 h-px w-full bg-white/30" />
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <ImageIcon size={14} className="shrink-0 text-gray-400" />
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={size}
            disabled={maxSw - minSw < 1}
            onChange={(e) => setSize(Number(e.target.value))}
            aria-label="Size"
            className="flex-1 accent-fairway-700 disabled:opacity-40"
          />
          <ImageIcon size={20} className="shrink-0 text-gray-400" />
        </div>

        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            onClick={reset}
            className="cursor-pointer text-sm text-gray-500 underline hover:text-gray-700"
          >
            Start again
          </button>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={onCancel}
              className="cursor-pointer rounded-xl px-5 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-100"
            >
              Cancel
            </button>
            <button
              ref={confirmRef}
              type="button"
              onClick={() => onConfirm(crop)}
              className="cursor-pointer rounded-xl bg-fairway-700 px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-fairway-800"
            >
              Use this photo
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

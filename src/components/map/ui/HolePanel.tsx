'use client';

// The public hole card: a paper card that slides in from the right on
// desktop and rises as a bottom sheet on phones. Its numbers, words and photo
// come from the hole guide at /admin/course, the same rows as the course page.

import Image from 'next/image';
import { motion } from 'framer-motion';
import { X } from 'lucide-react';
import { usablePhotoUrl } from '@/lib/photoUrl';
import { TEES, metresFrom } from '@/lib/tees';
import type { HoleRow } from '@/lib/types';

export default function HolePanel({ hole, onClose }: { hole: HoleRow; onClose: () => void }) {
  // A photo uploaded in the admin replaces the still from the drone flyover.
  // An address next/image cannot load counts as no photo, so it cannot break
  // the map.
  const photo = usablePhotoUrl(hole.photo_url);
  const frame = photo ?? `/mapmedia/holemedia/web/hole${hole.number}poster.jpg`;
  const video = `/mapmedia/holemedia/web/hole${hole.number}.mp4`;

  // The tees the club wants on the map, leaving out any not measured for
  // this hole, followed by the stroke index.
  const figures = [
    ...TEES.filter((tee) => tee.onMap && metresFrom(hole, tee) > 0).map((tee) => ({
      key: tee.id,
      label: `${tee.label} tees`,
      chip: tee.chip,
      value: metresFrom(hole, tee),
      unit: 'm',
    })),
    { key: 'index', label: 'Index', chip: null, value: hole.stroke_index, unit: '' },
  ];

  return (
    <motion.aside
      initial={{ x: 420, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: 420, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 260, damping: 30 }}
      className="pointer-events-auto absolute inset-x-3 bottom-3 flex max-h-[calc(100%-24px)] flex-col overflow-hidden border border-navy-950/15 bg-sand-50 text-navy-950 sm:inset-x-auto sm:right-4 sm:top-4 sm:bottom-4 sm:max-h-none sm:w-[380px]"
      aria-label={`Hole ${hole.number} details`}
    >
      <div className="relative aspect-video shrink-0 bg-navy-950">
        <Image
          src={frame}
          alt={photo ? `Hole ${hole.number} at Sussex Inlet Golf Club` : `Aerial view of hole ${hole.number}`}
          fill
          sizes="(min-width: 640px) 380px, 100vw"
          className="object-cover"
          preload
        />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close hole details"
          className="absolute right-0 top-0 flex h-11 w-11 cursor-pointer items-center justify-center rounded-none bg-navy-950 text-sand-50 transition-colors hover:bg-navy-800 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sand-50"
        >
          <X size={16} strokeWidth={1.5} aria-hidden />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        <p className="text-xs text-navy-950/60">Hole {hole.number}</p>
        <p className="font-display text-4xl font-semibold leading-none text-navy-950">Par {hole.par}</p>

        <dl
          className="mt-4 grid divide-x divide-navy-950/15 border-y border-navy-950/15"
          style={{ gridTemplateColumns: `repeat(${figures.length}, minmax(0, 1fr))` }}
        >
          {figures.map((f) => (
            <div key={f.key} className="px-3 py-3 first:pl-0">
              <dt className="flex items-center gap-1.5 text-xs text-navy-950/60">
                {f.chip && <span aria-hidden="true" className={`h-2 w-2 shrink-0 ${f.chip}`} />}
                {f.label}
              </dt>
              <dd className="font-display text-2xl font-semibold tabular-nums text-navy-950">
                {f.value}
                {f.unit && <span className="text-sm font-medium text-navy-950/60">{f.unit}</span>}
              </dd>
            </div>
          ))}
        </dl>

        {hole.description && <p className="mt-4 text-sm leading-relaxed text-navy-950/80">{hole.description}</p>}

        {hole.tip.trim() && (
          <p className="mt-4 border-l-2 border-gold-400 pl-3 text-sm leading-relaxed text-navy-950">
            <span className="font-semibold">Local tip: </span>
            {hole.tip}
          </p>
        )}

        <div className="mt-5">
          <p className="mb-2 text-xs text-navy-950/60">Drone flyover</p>
          <video
            key={hole.number}
            src={`${video}#t=0.001`}
            controls
            loop
            playsInline
            preload="metadata"
            className="aspect-video w-full rounded-none bg-navy-950 object-cover"
          />
        </div>
      </div>
    </motion.aside>
  );
}

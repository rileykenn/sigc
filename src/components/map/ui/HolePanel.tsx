'use client';

// The public hole card: a paper card that slides in from the right on
// desktop and rises as a bottom sheet on phones.

import Image from 'next/image';
import { motion } from 'framer-motion';
import { X } from 'lucide-react';
import { holes } from '@/data/courseData';

export default function HolePanel({ hole, onClose }: { hole: number; onClose: () => void }) {
  const data = holes.find((h) => h.number === hole);
  if (!data) return null;

  const frame = `/mapmedia/holemedia/web/hole${data.number}poster.jpg`;
  const video = `/mapmedia/holemedia/web/hole${data.number}.mp4`;

  return (
    <motion.aside
      initial={{ x: 420, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: 420, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 260, damping: 30 }}
      className="pointer-events-auto absolute inset-x-3 bottom-3 flex max-h-[calc(100%-24px)] flex-col overflow-hidden border border-navy-950/15 bg-sand-50 text-navy-950 sm:inset-x-auto sm:right-4 sm:top-4 sm:bottom-4 sm:max-h-none sm:w-[380px]"
      aria-label={`Hole ${data.number} details`}
    >
      <div className="relative aspect-video shrink-0 bg-navy-950">
        <Image
          src={frame}
          alt={`Aerial view of hole ${data.number}`}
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
        <p className="text-xs text-navy-950/60">Hole {data.number}</p>
        <p className="font-display text-4xl font-semibold leading-none text-navy-950">Par {data.par}</p>

        <dl className="mt-4 grid grid-cols-3 divide-x divide-navy-950/15 border-y border-navy-950/15">
          <div className="px-3 py-3 first:pl-0">
            <dt className="text-xs text-navy-950/60">Men</dt>
            <dd className="font-display text-2xl font-semibold tabular-nums text-navy-950">
              {data.metresMen}
              <span className="text-sm font-medium text-navy-950/60">m</span>
            </dd>
          </div>
          <div className="px-3 py-3">
            <dt className="text-xs text-navy-950/60">Women</dt>
            <dd className="font-display text-2xl font-semibold tabular-nums text-navy-950">
              {data.metresWomen}
              <span className="text-sm font-medium text-navy-950/60">m</span>
            </dd>
          </div>
          <div className="px-3 py-3">
            <dt className="text-xs text-navy-950/60">Index</dt>
            <dd className="font-display text-2xl font-semibold tabular-nums text-navy-950">{data.strokeIndex}</dd>
          </div>
        </dl>

        <p className="mt-4 text-sm leading-relaxed text-navy-950/80">{data.description}</p>

        {data.tip && (
          <p className="mt-4 border-l-2 border-gold-400 pl-3 text-sm leading-relaxed text-navy-950">
            <span className="font-semibold">Local tip: </span>
            {data.tip}
          </p>
        )}

        <div className="mt-5">
          <p className="mb-2 text-xs text-navy-950/60">Drone flyover</p>
          <video
            key={data.number}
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

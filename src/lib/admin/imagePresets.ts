// Target geometry for every photo the CMS can upload: one preset per slot on
// the public site, so the uploader knows what shape and size to produce and the
// person uploading never has to know anything at all.
//
// The folder name is deliberately NOT the key. SettingsForm passes
// folder={group.id}, and sponsorship_image and sponsors_image both live in the
// 'sponsorship' group while needing different widths, so a preset derived from
// the folder would get those two wrong. Each field names its preset instead.

export type ImagePreset = {
  key: string;
  /** Width ÷ height the stored file is forced to. null keeps the photo's own shape. */
  aspect: number | null;
  maxWidth: number;
  /** Only read by 'contain' presets, which fit inside a box rather than filling one. */
  maxHeight?: number;
  fit: 'cover' | 'contain';
  preserveAlpha: boolean;
};

export const PRESETS = {
  // Full-bleed homepage slideshow at sizes="100vw", and Hero.tsx drifts it out
  // to scale(1.04), so it needs headroom past the widest common display.
  hero: { key: 'hero', aspect: 16 / 9, maxWidth: 2560, fit: 'cover', preserveAlpha: false },
  // aspect-[16/10] frames that can run the full width of a content column.
  wide: { key: 'wide', aspect: 16 / 10, maxWidth: 2048, fit: 'cover', preserveAlpha: false },
  // The same shape in a narrower column: news cards, and a hole panel capped at 62ch.
  wideSm: { key: 'wideSm', aspect: 16 / 10, maxWidth: 1440, fit: 'cover', preserveAlpha: false },
  // The welcome photo. Its frame is 4/3 on phones but 4/5 on desktop, so no one
  // stored crop can satisfy both; 4/3 is stored and the desktop frame trims it.
  photo43: { key: 'photo43', aspect: 4 / 3, maxWidth: 1440, fit: 'cover', preserveAlpha: false },
  // Sponsor logos sit object-contain on a cream tile: never cropped, alpha kept.
  logo: { key: 'logo', aspect: null, maxWidth: 640, maxHeight: 640, fit: 'contain', preserveAlpha: true },
  // Board portraits on the About page: aspect-[4/5] frames at most 224px wide,
  // so 800 covers a 3x screen. A 3/4 phone portrait loses only 6% and is
  // trimmed without asking; anything wider or squarer opens the crop dialog.
  portrait: { key: 'portrait', aspect: 4 / 5, maxWidth: 800, fit: 'cover', preserveAlpha: false },
} satisfies Record<string, ImagePreset>;

export type ImagePresetKey = keyof typeof PRESETS;

// The gallery lays photos out in masonry columns, so each one carries a fixed
// shape to reserve space with while it loads. These five are the choices the
// admin already sees in the Shape dropdown; the numbers let the uploader crop
// to whichever one is selected.
export const GALLERY_SHAPES: { value: string; label: string; aspect: number }[] = [
  { value: 'aspect-[4/3]', label: 'Landscape', aspect: 4 / 3 },
  { value: 'aspect-[16/10]', label: 'Wide', aspect: 16 / 10 },
  { value: 'aspect-[4/5]', label: 'Portrait', aspect: 4 / 5 },
  { value: 'aspect-[3/4]', label: 'Tall', aspect: 3 / 4 },
  { value: 'aspect-square', label: 'Square', aspect: 1 },
];

export function galleryPreset(aspectClass: string): ImagePreset {
  const shape = GALLERY_SHAPES.find((s) => s.value === aspectClass) ?? GALLERY_SHAPES[0];
  return {
    key: `gallery:${shape.value}`,
    aspect: shape.aspect,
    maxWidth: 1600,
    fit: 'cover',
    preserveAlpha: false,
  };
}

// Picks the listed shape closest to the photo's own proportions. Compared in log
// space so that being twice as wide and half as wide count as equally far off.
// Without this every new gallery photo defaults to Landscape, which quietly
// guillotines portrait shots.
export function nearestGalleryShape(sourceAspect: number) {
  return GALLERY_SHAPES.reduce((best, shape) =>
    Math.abs(Math.log(sourceAspect / shape.aspect)) < Math.abs(Math.log(sourceAspect / best.aspect))
      ? shape
      : best
  );
}

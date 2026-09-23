import type { ImagePreset } from './imagePresets';

// The whole image pipeline, in the browser, in front of the one upload call.
// A photo goes in at whatever size and format the camera produced; a web-sized
// WebP comes out. Nothing here touches React or Supabase.

export type ImageErrorCode = 'NOT_A_PHOTO' | 'HEIC' | 'CANT_DECODE' | 'PASSTHROUGH_TOO_BIG';

// Carries a code rather than a message so the UI owns the wording. Raw decoder
// and storage errors are exactly the text that made the old failures unreadable.
export class ImageError extends Error {
  code: ImageErrorCode;
  constructor(code: ImageErrorCode) {
    super(code);
    this.name = 'ImageError';
    this.code = code;
  }
}

/** A window onto the source photo, in its own pixels. */
export type CropRect = { sx: number; sy: number; sw: number; sh: number };

export type Processed = {
  blob: Blob;
  ext: string;
  contentType: string;
  width: number;
  height: number;
};

export type Decoded =
  | { kind: 'passthrough'; blob: Blob; ext: string; contentType: string }
  | { kind: 'bitmap'; bitmap: ImageBitmap; objectUrl: string };

// The bucket's own ceiling. Only the two formats that skip the canvas can still
// hit it, because everything else leaves here far smaller than it arrived.
const PASSTHROUGH_MAX_BYTES = 10 * 1024 * 1024;

// Beyond this the decode itself is the risk: a 40 MP frame is ~160 MB of RGBA,
// which a tablet will not reliably hand over.
const MAX_DECODE_PIXELS = 40_000_000;

// Anything above this gets one more pass at lower quality. Normal output lands
// far below it; this only catches a very large, very detailed photo.
const SECOND_PASS_OVER_BYTES = 1_500_000;

const startsWith = (bytes: Uint8Array, sig: number[]) => sig.every((b, i) => bytes[i] === b);

const extFromType = (type: string) =>
  type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';

/**
 * Reads the file far enough to know what it is, then decodes it. Formats that a
 * canvas would damage are handed back untouched to upload as they are.
 */
export async function decode(file: File, preset: ImagePreset): Promise<Decoded> {
  // Sniff the real bytes. file.type comes from the operating system's guess and
  // is wrong often enough to matter, most commonly for a renamed document.
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());

  if (startsWith(head, [0x25, 0x50, 0x44, 0x46])) throw new ImageError('NOT_A_PHOTO');

  // An animated GIF survives a canvas round trip as a single frozen frame, and a
  // vector logo would be flattened to pixels. Both go up exactly as they came in.
  const isGif = startsWith(head, [0x47, 0x49, 0x46, 0x38]);
  const isSvg =
    file.type === 'image/svg+xml' || /^\s*<(\?xml|svg)/i.test(new TextDecoder().decode(head));

  if (isGif || isSvg) {
    if (file.size > PASSTHROUGH_MAX_BYTES) throw new ImageError('PASSTHROUGH_TOO_BIG');
    return isGif
      ? { kind: 'passthrough', blob: file, ext: 'gif', contentType: 'image/gif' }
      : { kind: 'passthrough', blob: file, ext: 'svg', contentType: 'image/svg+xml' };
  }

  let bitmap: ImageBitmap;
  try {
    // Do not add EXIF rotation handling here. Browsers already apply the
    // camera's orientation tag unconditionally, and 'none' no longer opts out,
    // so rotating again would turn every portrait photo on its side. The flag is
    // passed for the sake of saying so out loud.
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    const heic = /\.hei[cf]$/i.test(file.name) || /hei[cf]/i.test(file.type);
    throw new ImageError(heic ? 'HEIC' : 'CANT_DECODE');
  }

  if (bitmap.width * bitmap.height > MAX_DECODE_PIXELS) {
    // Ask the decoder itself to shrink it. At this ratio its resampling is
    // indistinguishable from ours, and it never holds the full frame in memory.
    const resizeWidth = Math.min(preset.maxWidth * 2, bitmap.width);
    bitmap.close();
    bitmap = await createImageBitmap(file, {
      imageOrientation: 'from-image',
      resizeWidth,
      resizeQuality: 'high',
    });
  }

  // The object URL is what the crop modal displays. The caller owns revoking it.
  return { kind: 'bitmap', bitmap, objectUrl: URL.createObjectURL(file) };
}

/** The crop we use when nobody adjusts anything: the largest window that fits. */
export function defaultCrop(bitmap: ImageBitmap, preset: ImagePreset): CropRect {
  if (preset.fit === 'contain' || preset.aspect === null) {
    return { sx: 0, sy: 0, sw: bitmap.width, sh: bitmap.height };
  }

  const source = bitmap.width / bitmap.height;
  let sw: number;
  let sh: number;
  if (source > preset.aspect) {
    sh = bitmap.height;
    sw = sh * preset.aspect;
  } else {
    sw = bitmap.width;
    sh = sw / preset.aspect;
  }

  // Sit the window above the middle rather than on it. Horizons and heads are
  // above centre in almost every photo a golf club takes, and a dead-centre crop
  // of a tall photo into a wide frame is what cuts faces off.
  return { sx: (bitmap.width - sw) / 2, sy: (bitmap.height - sh) * 0.33, sw, sh };
}

/** How much of the original survives the crop, 0 to 1. Decides whether to ask. */
export function keptFraction(bitmap: ImageBitmap, crop: CropRect): number {
  return (crop.sw * crop.sh) / (bitmap.width * bitmap.height);
}

/** Crops, scales and re-encodes. The bitmap stays open so the crop can be redone. */
export async function render(
  bitmap: ImageBitmap,
  crop: CropRect,
  preset: ImagePreset,
  originalFile: File
): Promise<Processed> {
  let dw: number;
  let dh: number;

  if (preset.fit === 'contain') {
    // Fit inside the box, and never scale up past life size.
    const scale = Math.min(
      preset.maxWidth / crop.sw,
      (preset.maxHeight ?? preset.maxWidth) / crop.sh,
      1
    );
    dw = Math.max(1, Math.round(crop.sw * scale));
    dh = Math.max(1, Math.round(crop.sh * scale));
  } else {
    dw = Math.max(1, Math.round(Math.min(preset.maxWidth, crop.sw)));
    dh = Math.max(1, Math.round(dw / (preset.aspect as number)));
  }

  const canvas = document.createElement('canvas');
  canvas.width = dw;
  canvas.height = dh;
  const ctx = canvas.getContext('2d', { alpha: preset.preserveAlpha });
  if (!ctx) throw new ImageError('CANT_DECODE');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Crop and downscale in the one nine-argument call. Cropping into an
  // intermediate canvas and scaling that down aliases badly on grass, fences and
  // brickwork, which is most of what this club photographs.
  ctx.drawImage(bitmap, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, dw, dh);

  const toBlob = (type: string, quality: number) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

  // Never ask for image/avif here. A browser that cannot encode it returns a PNG
  // without raising anything, so the file would be larger than the original and
  // carry an extension that lies about its contents.
  let blob = await toBlob('image/webp', 0.82);

  if (!blob || blob.type !== 'image/webp') {
    // JPEG only where there is no transparency to lose: flattening a cut-out
    // logo to JPEG fills the background with black.
    if (!preset.preserveAlpha) blob = await toBlob('image/jpeg', 0.82);

    if (!blob || !blob.type.startsWith('image/')) {
      // Every encoder refused. Upload what we were given rather than nothing.
      return {
        blob: originalFile,
        ext: extFromType(originalFile.type),
        contentType: originalFile.type || 'image/jpeg',
        width: dw,
        height: dh,
      };
    }
  }

  if (blob.size > SECOND_PASS_OVER_BYTES) {
    const smaller = await toBlob('image/webp', 0.65);
    if (smaller && smaller.size < blob.size) blob = smaller;
  }

  return {
    blob,
    ext: blob.type === 'image/webp' ? 'webp' : 'jpg',
    contentType: blob.type,
    width: dw,
    height: dh,
  };
}

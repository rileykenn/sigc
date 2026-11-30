// Whether next/image is allowed to load a photo address: a file in /public, or
// an upload in this project's Supabase storage (the same rules as images in
// next.config.ts). The CMS photo fields also take a typed-in address, so a link
// pasted from Facebook or a stray space can end up stored. Depending on the
// address, next/image shows an empty frame or throws and stops the page
// rendering, so callers treat anything else as no photo.
//
// Local paths with a query string or fragment are refused too: next.config.ts
// sets no images.localPatterns, and Next 16's default rejects them in
// production as well as development.
//
// No data access here: the admin imports it to warn about the same addresses
// the website will skip.
export function usablePhotoUrl(value: string | null | undefined): string | null {
  const photo = value?.trim() ?? '';
  if (/^\/(?!\/)[^?#\s]*$/.test(photo)) return photo;

  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) return null;
  try {
    const url = new URL(photo);
    return url.protocol === 'https:' &&
      url.hostname === new URL(base).hostname &&
      url.pathname.startsWith('/storage/v1/object/public/')
      ? photo
      : null;
  } catch {
    return null;
  }
}

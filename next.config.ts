import type { NextConfig } from "next";

// Images uploaded through the CMS are served from Supabase Storage, so
// next/image has to be told that host is allowed. Derived from the same
// environment variable the Supabase clients use, so staging and production
// each allow their own project and nothing else.
const supabaseHost = process.env.NEXT_PUBLIC_SUPABASE_URL
  ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname
  : undefined;

const nextConfig: NextConfig = {
  images: {
    remotePatterns: supabaseHost
      ? [{ protocol: 'https', hostname: supabaseHost, pathname: '/storage/v1/object/public/**' }]
      : [],
  },
};

export default nextConfig;

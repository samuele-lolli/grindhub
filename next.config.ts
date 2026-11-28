import type { NextConfig } from 'next';

const isDev = process.env.NODE_ENV !== 'production';

function getSupabaseHost(): string {
  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (rawUrl) {
    try {
      return new URL(rawUrl).host;
    } catch {
      // Fallback to canonical project host below
    }
  }
  return 'flreusotdfnybdsvtnop.supabase.co';
}

const supabaseHost = getSupabaseHost();

const cspHeader = [
  "default-src 'self'",
  `script-src 'self' ${isDev ? "'unsafe-eval' " : ''}'unsafe-inline'`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' blob: data: https://api.dicebear.com https://lh3.googleusercontent.com https://${supabaseHost}`,
  "font-src 'self' data:",
  `connect-src 'self' https://${supabaseHost} wss://${supabaseHost}`,
  "object-src 'none'",
  "frame-ancestors 'none'",
  `form-action 'self' https://${supabaseHost}`,
  "base-uri 'self'",
  ...(isDev ? [] : ['upgrade-insecure-requests']),
].join('; ') + ';';

const securityHeaders = [
  {
    key: 'Content-Security-Policy',
    value: cspHeader,
  },
  {
    key: 'X-Frame-Options',
    value: 'DENY',
  },
  {
    key: 'X-Content-Type-Options',
    value: 'nosniff',
  },
  {
    key: 'Referrer-Policy',
    value: 'strict-origin-when-cross-origin',
  },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=()',
  },
  {
    key: 'X-DNS-Prefetch-Control',
    value: 'on',
  },
  {
    key: 'Cross-Origin-Opener-Policy',
    value: 'same-origin-allow-popups',
  },
  {
    key: 'Cross-Origin-Resource-Policy',
    value: 'same-origin',
  },
  ...(isDev
    ? []
    : [
        {
          key: 'Strict-Transport-Security',
          value: 'max-age=63072000; includeSubDomains; preload',
        },
      ]),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;

import type { NextConfig } from 'next';
import { readPublicConfig } from './src/config/public-env';

readPublicConfig(process.env.NEXT_PUBLIC_API_URL);

const config: NextConfig = {
  async rewrites() {
    const upstream = process.env.HOSTELFIT_API_UPSTREAM;
    if (!upstream) {
      if (process.env.NEXT_PUBLIC_API_URL === 'same-origin') {
        throw new Error('Missing HOSTELFIT_API_UPSTREAM');
      }
      return [];
    }

    const target = new URL(upstream);
    if (target.protocol !== 'https:' || target.origin !== upstream) {
      throw new Error('Invalid HOSTELFIT_API_UPSTREAM');
    }

    return [
      {
        source: '/api/v1/:path*',
        destination: `${target.origin}/api/v1/:path*`,
      },
    ];
  },
  images: {
    localPatterns: [{ pathname: '**', search: '' }],
    remotePatterns: [],
  },
  poweredByHeader: false,
  transpilePackages: ['@hostelfit/contracts', '@hostelfit/ui'],
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()',
          },
          {
            key: 'Content-Security-Policy',
            value:
              "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
          },
        ],
      },
    ];
  },
};

export default config;

import type { NextConfig } from 'next';
import { readPublicConfig } from './src/config/public-env';

readPublicConfig(process.env.NEXT_PUBLIC_API_URL);

const config: NextConfig = {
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

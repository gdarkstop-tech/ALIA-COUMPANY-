import { join } from 'node:path';
import type { NextConfig } from 'next';

const API_URL = process.env.API_URL ?? 'http://localhost:4000';
/** `/console` on the temporary test link, where one address serves the app and this console. Empty everywhere else. */
const BASE_PATH = process.env.CONSOLE_BASE_PATH ?? '';

/**
 * The admin console proxies auth and API calls through its own origin so the session cookie is
 * first-party to the console (no cross-site cookies). The API still enforces every permission.
 */
const config: NextConfig = {
  reactStrictMode: true,
  // The test link answers /console/v1 and /console/api/auth itself, with a login apart from the app's (apps/api/src/test-link/gate.ts).
  ...(BASE_PATH ? { basePath: BASE_PATH, output: 'standalone' as const, outputFileTracingRoot: join(import.meta.dirname, '../..'), images: { unoptimized: true } } : {}),
  env: { NEXT_PUBLIC_BASE_PATH: BASE_PATH },
  // Allow the dev server to be opened on 127.0.0.1 (keeps the console's cookies separate from
  // the Expo web app on localhost during local development).
  allowedDevOrigins: ['127.0.0.1', 'localhost'],
  poweredByHeader: false,
  devIndicators: false,
  transpilePackages: ['@ghayarly/shared', '@ghayarly/tokens', '@ghayarly/i18n', '@ghayarly/api-client'],
  async rewrites() {
    if (BASE_PATH) return [];
    return [
      { source: '/api/auth/:path*', destination: `${API_URL}/api/auth/:path*` },
      { source: '/v1/:path*', destination: `${API_URL}/v1/:path*` },
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

export default config;

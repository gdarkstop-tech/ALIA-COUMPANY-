'use client';
import { twoFactorClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';
import { apiPath } from './api';

/** Same-origin Better Auth client (requests are proxied by Next.js rewrites to the API). */
export const authClient = createAuthClient({
  basePath: apiPath('/api/auth'),
  plugins: [twoFactorClient({ onTwoFactorRedirect: () => window.location.assign(`${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}/login?step=2fa`) })],
});

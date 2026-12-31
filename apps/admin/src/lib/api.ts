'use client';
import { ApiError, createApiClient, throttleDelayMs } from '@ghayarly/api-client';

/** Where this console calls the API: its own address, below the base path when it shares the address with the app. */
export const apiPath = (path: string) => `${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}${path}`;

export const api = createApiClient({
  baseUrl: typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3001',
  credentials: 'include',
  fetchImpl: (input, init) => {
    const url = new URL(String(input));
    url.pathname = apiPath(url.pathname);
    return fetch(url, init);
  },
});

export { ApiError, throttleDelayMs };

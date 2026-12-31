import { ApiError, createApiClient, throttleDelayMs } from '@ghayarly/api-client';
import { onlineManager } from '@tanstack/react-query';
import { Platform } from 'react-native';
import { authClient } from './auth-client';
import { API_URL } from './config';

const isWeb = Platform.OS === 'web';

export const api = createApiClient({
  baseUrl: API_URL,
  isOnline: () => onlineManager.isOnline(),
  // Browsers send the HttpOnly session cookie; native attaches the securely stored cookie.
  credentials: isWeb ? 'include' : 'omit',
  getHeaders: async (): Promise<Record<string, string>> => {
    if (isWeb) return {};
    const cookie = await authClient.getCookie();
    return cookie ? { cookie } : {};
  },
});

export { ApiError, throttleDelayMs };

/** Refusals of the way in for doctors and nurses (ADR 0031), each with its own words. */
const JOIN_CODES = ['INVITE_INVALID', 'INVITE_OTHER_PROFESSION', 'ONE_PROFESSION_PER_ACCOUNT', 'SELFIE_CODE_EXPIRED', 'PHOTO_REQUIRED', 'SUBMISSION_LOCKED', 'IMAGE_TYPE_INVALID', 'IMAGE_TOO_LARGE', 'IMAGE_TOO_SMALL', 'IMAGE_UNREADABLE', 'CLINICIAN_NOT_APPROVED'] as const;

export function errorKey(err: unknown):
  | `join.err_${(typeof JOIN_CODES)[number]}`
  | 'errors.network'
  | 'errors.outcomeUnknown'
  | 'errors.unauthorized'
  | 'errors.forbidden'
  | 'errors.notFound'
  | 'errors.validation'
  | 'errors.rateLimited'
  | 'errors.healthConsentRequired'
  | 'errors.generic' {
  if (err instanceof ApiError) {
    if (err.code === 'OUTCOME_UNKNOWN') return 'errors.outcomeUnknown';
    if (err.isNetwork) return 'errors.network';
    if (err.code === 'HEALTH_DATA_CONSENT_REQUIRED') return 'errors.healthConsentRequired';
    const join = JOIN_CODES.find((c) => c === err.code);
    if (join) return `join.err_${join}`;
    if (err.status === 401) return 'errors.unauthorized';
    if (err.status === 403) return 'errors.forbidden';
    if (err.status === 404) return 'errors.notFound';
    if (err.status === 400 || err.status === 422) return 'errors.validation';
    if (err.status === 429) return 'errors.rateLimited';
  }
  return 'errors.generic';
}

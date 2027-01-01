import { createHmac } from 'node:crypto';
import type { IntegrationCheckKind, IntegrationCode, IntegrationGroup, ReadinessState } from '@ghayarly/shared';
import type { Env } from '../../config/env';
import { OPTIONAL_ENV_VARS, PROVIDER_ENV_VARS } from '../../integrations/ai';

/**
 * Owner Setup Center definitions (ADR 0024). Names of the variables each integration needs — never
 * their values. `required` marks what the integration needs to work fully in production.
 */
type Var = { name: keyof Env & string; required: boolean };
export type IntegrationDef = { code: IntegrationCode; group: IntegrationGroup; vars: Var[]; remoteCheck: boolean; testMessage: 'EMAIL' | 'SMS' | null };

const ai = (code: keyof typeof PROVIDER_ENV_VARS): IntegrationDef => ({
  code: code as IntegrationCode,
  group: 'AI',
  vars: PROVIDER_ENV_VARS[code].map((name) => ({ name: name as Var['name'], required: !OPTIONAL_ENV_VARS.has(name) })),
  remoteCheck: true,
  testMessage: null,
});

export const INTEGRATIONS: IntegrationDef[] = [
  ai('ANTHROPIC'),
  ai('OPENAI'),
  ai('GEMINI'),
  ai('QWEN'),
  ai('KIMI'),
  ai('GROK'),
  ai('MEDGEMMA'),
  {
    code: 'PAYMOB',
    group: 'PAYMENTS',
    vars: [
      { name: 'PAYMOB_SECRET_KEY', required: true },
      { name: 'PAYMOB_PUBLIC_KEY', required: true },
      { name: 'PAYMOB_HMAC_SECRET', required: true },
      { name: 'PAYMOB_INTEGRATION_IDS', required: true },
      // Independent transaction verification and reconciliation need the API key.
      { name: 'PAYMOB_API_KEY', required: true },
      { name: 'PAYMOB_LIVE_APPROVED', required: false },
    ],
    remoteCheck: true,
    testMessage: null,
  },
  {
    code: 'EMAIL',
    group: 'MESSAGING',
    vars: [
      { name: 'EMAIL_SMTP_URL', required: true },
      { name: 'EMAIL_FROM', required: true },
      { name: 'EMAIL_SMTP_FALLBACK_URL', required: false },
    ],
    remoteCheck: true,
    testMessage: 'EMAIL',
  },
  {
    code: 'SMS_TWILIO',
    group: 'MESSAGING',
    vars: [
      { name: 'TWILIO_ACCOUNT_SID', required: true },
      { name: 'TWILIO_AUTH_TOKEN', required: true },
      { name: 'TWILIO_FROM', required: false },
      { name: 'TWILIO_MESSAGING_SERVICE_SID', required: false },
      { name: 'SMS_PROVIDERS', required: true },
    ],
    remoteCheck: true,
    testMessage: 'SMS',
  },
  {
    code: 'SMS_VONAGE',
    group: 'MESSAGING',
    vars: [
      { name: 'VONAGE_API_KEY', required: true },
      { name: 'VONAGE_API_SECRET', required: true },
      { name: 'VONAGE_FROM', required: true },
      { name: 'VONAGE_WEBHOOK_TOKEN', required: true },
      { name: 'SMS_PROVIDERS', required: true },
    ],
    remoteCheck: true,
    testMessage: 'SMS',
  },
  {
    code: 'OBJECT_STORAGE',
    group: 'STORAGE',
    vars: [
      { name: 'S3_ENDPOINT', required: true },
      { name: 'S3_REGION', required: true },
      { name: 'S3_BUCKET', required: true },
      { name: 'S3_ACCESS_KEY_ID', required: true },
      { name: 'S3_SECRET_ACCESS_KEY', required: true },
      { name: 'S3_SSE', required: false },
      { name: 'S3_KMS_KEY_ID', required: false },
      { name: 'OBJECT_STORAGE_KEY', required: true },
      { name: 'OBJECT_STORAGE_APPROVAL_REF', required: true },
    ],
    remoteCheck: true,
    testMessage: null,
  },
  {
    code: 'APPLE_STOREKIT',
    group: 'SUBSCRIPTIONS',
    vars: [
      { name: 'APPLE_IAP_BUNDLE_ID', required: true },
      { name: 'APPLE_IAP_APP_APPLE_ID', required: true },
      { name: 'APPLE_ROOT_CERTS_DIR', required: true },
    ],
    // Signed transactions are verified offline with Apple's root certificates; the remote proof is
    // a sandbox purchase (device test), so the console check is LOCAL.
    remoteCheck: false,
    testMessage: null,
  },
  {
    code: 'GOOGLE_PLAY',
    group: 'SUBSCRIPTIONS',
    vars: [
      { name: 'GOOGLE_PLAY_PACKAGE_NAME', required: true },
      { name: 'GOOGLE_PLAY_SERVICE_ACCOUNT_JSON_BASE64', required: true },
      { name: 'GOOGLE_RTDN_AUDIENCE', required: true },
      { name: 'GOOGLE_RTDN_SERVICE_ACCOUNT_EMAIL', required: true },
    ],
    remoteCheck: true,
    testMessage: null,
  },
  // Push notifications are not implemented in this build: nothing to configure yet.
  { code: 'PUSH', group: 'PUSH', vars: [], remoteCheck: false, testMessage: null },
];

export const integrationDef = (code: IntegrationCode) => INTEGRATIONS.find((d) => d.code === code)!;

const isSet = (env: Env, name: string) => {
  const v = (env as Record<string, unknown>)[name];
  return v !== undefined && v !== null && v !== '' && v !== false;
};

export function varsSet(env: Env, def: IntegrationDef): string[] {
  return def.vars.filter((v) => isSet(env, v.name)).map((v) => v.name);
}

/**
 * 12-hex HMAC fingerprint of an integration's credential values, keyed with a server secret: it
 * changes when any credential changes and reveals nothing about the values. Null when none is set.
 */
export function integrationFingerprint(env: Env, def: IntegrationDef): string | null {
  const values = def.vars.filter((v) => isSet(env, v.name)).map((v) => `${v.name}=${String((env as Record<string, unknown>)[v.name])}`);
  if (!values.length) return null;
  return createHmac('sha256', env.BETTER_AUTH_SECRET).update(`dmw-integration|${def.code}|${values.join('|')}`).digest('hex').slice(0, 12);
}

export type LastCheck = { kind: IntegrationCheckKind; ok: boolean; detail: string; checkedAt: string; currentKey: boolean } | null;

/**
 * The five states, derived the same way as for AI providers (ADR 0019):
 * a configuration error → ERROR; nothing set → NOT_CONFIGURED; switched off → DISABLED; a remote
 * check (connection or test message) with the current credentials in the last 30 days → VERIFIED /
 * ERROR; a local-only check never makes VERIFIED; otherwise CONFIGURED.
 */
export function readinessState(p: { configured: boolean; disabled: boolean; configError: boolean; lastCheck: LastCheck }): ReadinessState {
  if (p.configError) return 'ERROR';
  if (!p.configured) return 'NOT_CONFIGURED';
  if (p.disabled) return 'DISABLED';
  const c = p.lastCheck;
  if (!c || !c.currentKey || Date.now() - Date.parse(c.checkedAt) > 30 * 86_400_000) return 'CONFIGURED';
  if (!c.ok) return 'ERROR';
  return c.kind === 'LOCAL' ? 'CONFIGURED' : 'VERIFIED';
}

/** "ow***@example.com", "+2010******89" — enough to recognise a company test recipient. */
export function maskRecipient(value: string): string {
  if (value.includes('@')) {
    const [user, domain] = value.split('@') as [string, string];
    return `${user.slice(0, 2)}***@${domain}`;
  }
  return `${value.slice(0, 5)}${'*'.repeat(Math.max(0, value.length - 7))}${value.slice(-2)}`;
}

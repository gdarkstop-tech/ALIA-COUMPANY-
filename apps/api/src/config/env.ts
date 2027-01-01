import { readFileSync } from 'node:fs';
import { z } from 'zod';

/**
 * Environment configuration. Validated once at boot; the process refuses to start with an
 * unsafe production configuration (demo mode, MFA in warn mode, dev tools, weak secrets).
 */
const bool = (fallback: boolean) =>
  z
    .enum(['true', 'false', '1', '0'])
    .optional()
    .transform((v) => (v === undefined ? fallback : v === 'true' || v === '1'));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  /** Public base URL of this API (used by Better Auth for callbacks). */
  API_PUBLIC_URL: z.string().url().default('http://localhost:4000'),
  /** Comma-separated browser origins allowed to call the API with credentials. */
  WEB_ORIGINS: z.string().default('http://localhost:8081,http://localhost:3001,http://127.0.0.1:3001'),
  /** Deep-link scheme of the mobile app (trusted by Better Auth's Expo plugin). */
  MOBILE_SCHEME: z.string().default('dressmywound'),

  /** Connection for domain queries — role WITHOUT ownership / BYPASSRLS. RLS applies. */
  DATABASE_URL_APP: z.string().min(1),
  /** Connection for Better Auth — role limited to the `auth` schema. */
  DATABASE_URL_AUTH: z.string().min(1),
  /** Schema owner. Used ONLY by the migration and seed scripts, never by the server. */
  DATABASE_URL_OWNER: z.string().optional(),

  REDIS_URL: z.string().optional(),
  /**
   * Staging only: exactly one API process exists (the temporary test link on shared hosting, ADR 0026), so
   * its own memory holds the rate-limit counters. Sign-in limits are counted in PostgreSQL either way.
   */
  SINGLE_INSTANCE: bool(false),
  /** Staging only: background jobs rest after this many minutes without a request, so a free database can sleep. */
  BACKGROUND_IDLE_MINUTES: z.coerce.number().int().min(1).max(1440).optional(),

  BETTER_AUTH_SECRET: z.string().min(32, 'BETTER_AUTH_SECRET must be at least 32 characters'),
  AUTH_REQUIRE_EMAIL_VERIFICATION: bool(false),
  /** `required`: staff/clinician endpoints reject sessions without 2FA. `warn`: allowed with a warning (dev only). */
  MFA_ENFORCEMENT: z.enum(['required', 'warn']).default('warn'),

  /**
   * Reverse proxies in front of the API in production (load balancer, CDN). The client IP used by
   * every rate limit is taken this many hops back in X-Forwarded-For; `true`-style trust would let
   * clients spoof it. Set to the real number of hops for the hosting setup.
   */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(1),

  /** Sign-in attempts per minute per IP. Defaults to 5 (production); development may raise it for E2E runs. */
  AUTH_SIGNIN_RATE_LIMIT: z.coerce.number().int().min(1).max(1000).optional(),

  /**
   * General API limits (ADR 0016). Signed-in traffic is counted per account, so many people behind
   * one carrier-grade NAT address do not throttle each other; anonymous traffic per IP; and a
   * looser per-IP ceiling over all traffic stops one address flooding with many accounts. Tests
   * default to values that never trigger unless a test lowers them.
   */
  RATE_LIMIT_ACCOUNT_PER_MIN: z.coerce.number().int().min(1).max(100_000).optional(),
  RATE_LIMIT_ANON_IP_PER_MIN: z.coerce.number().int().min(1).max(100_000).optional(),
  RATE_LIMIT_IP_CEILING_PER_MIN: z.coerce.number().int().min(1).max(1_000_000).optional(),
  /** Photo and document uploads per account per 24 hours (storage-cost and abuse cap). */
  UPLOADS_PER_ACCOUNT_PER_DAY: z.coerce.number().int().min(1).max(10_000).optional(),

  DEMO_MODE: bool(false),
  DEV_TOOLS_ENABLED: bool(false),

  /**
   * Paymob (ADR 0022) — physical TetraSol orders only, never digital subscriptions. Unified Checkout
   * via the Intention API: secret key (server only), public key (checkout URL), HMAC secret
   * (callbacks), integration IDs (card / wallet). PAYMOB_API_KEY enables transaction inquiry for
   * verification and reconciliation. Live keys are refused unless PAYMOB_LIVE_APPROVED=true.
   */
  PAYMOB_SECRET_KEY: z.string().regex(/^(egy_)?sk_(test|live)_[A-Za-z0-9]+$/, 'PAYMOB_SECRET_KEY looks like sk_test_… / sk_live_…').optional(),
  PAYMOB_PUBLIC_KEY: z.string().regex(/^(egy_)?pk_(test|live)_[A-Za-z0-9]+$/, 'PAYMOB_PUBLIC_KEY looks like pk_test_… / pk_live_…').optional(),
  PAYMOB_HMAC_SECRET: z.string().min(16).optional(),
  PAYMOB_INTEGRATION_IDS: z.string().regex(/^\d{1,12}(,\d{1,12})*$/, 'PAYMOB_INTEGRATION_IDS is a comma-separated list of integration IDs').optional(),
  PAYMOB_API_KEY: z.string().min(16).optional(),
  PAYMOB_BASE_URL: z.string().url().default('https://accept.paymob.com'),
  PAYMOB_CHECKOUT_URL: z.string().url().default('https://eg.checkout.paymob.com'),
  PAYMOB_LIVE_APPROVED: bool(false),
  /**
   * E-mail and SMS delivery (ADR 0020). A provider is used only when its credentials AND sender
   * identity are set. EMAIL_SMTP_URL: smtps://user:pass@host:465 (or smtp:// with STARTTLS, which is
   * required in production). SMS_PROVIDERS is the explicit failover order, e.g. "twilio,vonage".
   */
  EMAIL_SMTP_URL: z.string().regex(/^smtps?:\/\//, 'EMAIL_SMTP_URL must start with smtp:// or smtps://').optional(),
  EMAIL_SMTP_FALLBACK_URL: z.string().regex(/^smtps?:\/\//, 'EMAIL_SMTP_FALLBACK_URL must start with smtp:// or smtps://').optional(),
  /** Verified sender, e.g. "Dress My Wound <no-reply@example.com>". */
  EMAIL_FROM: z.string().min(5).max(200).optional(),
  SMS_PROVIDERS: z.string().regex(/^(twilio|vonage)?(,(twilio|vonage))*$/, 'SMS_PROVIDERS lists twilio and/or vonage').default(''),
  /** ISO countries SMS may be sent to (abuse / toll-fraud protection). */
  SMS_ALLOWED_COUNTRIES: z.string().regex(/^[A-Z]{2}(,[A-Z]{2})*$/).default('EG'),
  TWILIO_ACCOUNT_SID: z.string().regex(/^AC[0-9a-f]{32}$/i, 'TWILIO_ACCOUNT_SID starts with AC').optional(),
  TWILIO_AUTH_TOKEN: z.string().min(16).optional(),
  /** Registered sender ID or number, or a Messaging Service SID. */
  TWILIO_FROM: z.string().min(2).max(20).optional(),
  TWILIO_MESSAGING_SERVICE_SID: z.string().regex(/^MG[0-9a-f]{32}$/i).optional(),
  /** Official API hosts; overridable only for local mocks (https enforced in production). */
  TWILIO_BASE_URL: z.string().url().default('https://api.twilio.com'),
  VONAGE_BASE_URL: z.string().url().default('https://rest.nexmo.com'),
  VONAGE_API_KEY: z.string().min(4).optional(),
  VONAGE_API_SECRET: z.string().min(8).optional(),
  VONAGE_FROM: z.string().min(2).max(15).optional(),
  /** Secret path segment of the Vonage delivery-receipt URL (Vonage does not sign receipts). */
  VONAGE_WEBHOOK_TOKEN: z.string().regex(/^[A-Za-z0-9_-]{24,64}$/).optional(),
  /**
   * Private S3-compatible bucket for medical images (ADR 0017). All of endpoint, region, bucket and
   * credentials are needed; production additionally needs OBJECT_STORAGE_KEY and an approval
   * reference (contract / DPIA / cross-border authorisation) before the adapter is switched on.
   */
  S3_ENDPOINT: z.string().url().optional(),
  S3_REGION: z.string().min(2).optional(),
  S3_BUCKET: z.string().min(3).max(63).optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  /** Server-side encryption requested on every object: KMS (default), S3-managed keys, or the provider's own default encryption. */
  S3_SSE: z.enum(['aws:kms', 'AES256', 'provider-default']).default('aws:kms'),
  /** KMS key for SSE-KMS (ARN or alias). Required in production when S3_SSE=aws:kms. */
  S3_KMS_KEY_ID: z.string().optional(),
  /** Path-style addressing (most non-AWS S3-compatible services). */
  S3_FORCE_PATH_STYLE: bool(false),
  S3_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(120_000).default(20_000),
  /** Evidence that production photo storage is approved (contract, DPIA, PDPL / cross-border reference). */
  OBJECT_STORAGE_APPROVAL_REF: z.string().min(3).max(200).optional(),
  /** Encryption key for stored medical images (32 bytes, base64). From the secret manager; never committed. */
  OBJECT_STORAGE_KEY: z
    .string()
    .refine((v) => Buffer.from(v, 'base64').length === 32, 'OBJECT_STORAGE_KEY must be 32 bytes, base64-encoded')
    .optional(),
  /** Development / test object store directory (the local adapter is refused in production). */
  OBJECT_STORAGE_DIR: z.string().default('.data/objects'),
  /** Staging with synthetic data on one server (the test link): encrypted photos on that server's disk instead of a bucket. */
  OBJECT_STORAGE_ON_DISK: bool(false),
  /** Signs short-lived media links (≥ 32 chars). Development falls back to a key derived from BETTER_AUTH_SECRET. */
  MEDIA_LINK_SECRET: z.string().min(32).optional(),

  // Platform store billing (digital subscriptions). Unset → NOT_CONFIGURED, nothing purchasable.
  APPLE_IAP_BUNDLE_ID: z.string().optional(),
  /** Numeric App Store app id (App Store Connect → App Information). Required in production. */
  APPLE_IAP_APP_APPLE_ID: z.coerce.number().int().positive().optional(),
  /** Directory with Apple root certificates (AppleRootCA-G3.cer …) downloaded from apple.com/certificateauthority. */
  APPLE_ROOT_CERTS_DIR: z.string().optional(),
  APPLE_IAP_ONLINE_CHECKS: bool(true),
  GOOGLE_PLAY_PACKAGE_NAME: z.string().optional(),
  /** Service-account key JSON, base64-encoded. Supply from the secret manager — never commit. */
  GOOGLE_PLAY_SERVICE_ACCOUNT_JSON_BASE64: z.string().optional(),
  /** Audience configured on the Pub/Sub push subscription for Real-time developer notifications. */
  GOOGLE_RTDN_AUDIENCE: z.string().optional(),
  GOOGLE_RTDN_SERVICE_ACCOUNT_EMAIL: z.string().optional(),
  // AI providers: business-owned keys from the secret manager. Unset → NOT_CONFIGURED for that provider.
  AI_ANTHROPIC_API_KEY: z.string().min(10).optional(),
  AI_OPENAI_API_KEY: z.string().min(10).optional(),
  AI_GEMINI_API_KEY: z.string().min(10).optional(),
  /** Alibaba Cloud Model Studio: key and base URL belong to one workspace and region (no default). */
  AI_QWEN_API_KEY: z.string().min(10).optional(),
  AI_QWEN_BASE_URL: z.string().url().optional(),
  /** xAI API (Grok). */
  AI_GROK_API_KEY: z.string().min(10).optional(),
  AI_GROK_BASE_URL: z.string().url().optional(),
  /** Moonshot Kimi API (global endpoint by default; China-mainland keys need their own base URL). */
  AI_KIMI_API_KEY: z.string().min(10).optional(),
  AI_KIMI_BASE_URL: z.string().url().optional(),
  /** MedGemma's key, and the address of a company server (OpenAI-compatible, e.g. vLLM) when it is not the hosting service in chat-completions.ts. */
  AI_MEDGEMMA_BASE_URL: z.string().url().optional(),
  AI_MEDGEMMA_API_KEY: z.string().min(16).optional(),
  AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(5_000).max(600_000).default(120_000),
  /**
   * Which deployment this is. NODE_ENV=production is used for both staging and production builds;
   * staging must stay synthetic: no live payment keys, and e-mail / SMS only to OWNER_TEST_* recipients.
   */
  DEPLOYMENT_ENVIRONMENT: z.enum(['development', 'staging', 'production']).optional(),
  /** Company-controlled test recipients (Owner Setup Center test messages; the only recipients on staging). */
  OWNER_TEST_EMAILS: z
    .string()
    .regex(/^[^\s,@]+@[^\s,@]+\.[^\s,@]+(,[^\s,@]+@[^\s,@]+\.[^\s,@]+)*$/, 'OWNER_TEST_EMAILS is a comma-separated list of e-mail addresses')
    .optional(),
  /**
   * Staging only: SMTP points at the stack's own mail catcher (Mailpit). Nothing leaves the server, so
   * testers can read verification codes without a mail provider. Never shown as a verified provider.
   */
  EMAIL_TRAP: bool(false),
  /** Password for the synthetic demo accounts on staging (the development one is public in the repository). */
  DEMO_ACCOUNT_PASSWORD: z.string().min(16).optional(),
  /** Staging only: a separate password for the synthetic STAFF accounts. Unset: they cannot sign in. */
  DEMO_STAFF_PASSWORD: z.string().min(16).optional(),
  /** Receives {service, environment, code, route, requestId} for unexpected errors. Never a message or personal data. */
  ERROR_ALERT_WEBHOOK_URL: z.string().url().optional(),
  OWNER_TEST_PHONES: z.string().regex(/^\+[1-9][0-9]{7,14}(,\+[1-9][0-9]{7,14})*$/, 'OWNER_TEST_PHONES is a comma-separated list of E.164 numbers').optional(),
});

export type Env = z.infer<typeof schema>;

/**
 * Secrets can be mounted as files (Docker / Kubernetes secrets): `NAME_FILE=/run/secrets/name` sets
 * NAME from the file's content, so the value never appears in the process environment listing or a
 * compose file. A variable given both ways is refused (ambiguous).
 */
export function resolveFileSecrets(source: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = { ...source };
  for (const [key, path] of Object.entries(source)) {
    if (!key.endsWith('_FILE') || !path) continue;
    const name = key.slice(0, -5);
    if (!(name in schema.shape)) continue;
    if (source[name]) throw new Error(`Invalid environment configuration: ${name} and ${key} are both set`);
    out[name] = readFileSync(path, 'utf8').trim();
    delete out[key];
  }
  return out;
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  source = resolveFileSecrets(source);
  // A blank line copied from .env.example (`AI_QWEN_API_KEY=`) means "not set", not an invalid value.
  const parsed = schema.safeParse(Object.fromEntries(Object.entries(source).filter(([, v]) => v !== '')));
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  const env = parsed.data;
  if (env.NODE_ENV === 'production') {
    const problems: string[] = [];
    // Staging shows the synthetic showcase data on purpose; production never does.
    if (env.DEMO_MODE && env.DEPLOYMENT_ENVIRONMENT !== 'staging') problems.push('DEMO_MODE must be false in production');
    if (env.EMAIL_TRAP && env.DEPLOYMENT_ENVIRONMENT !== 'staging') problems.push('EMAIL_TRAP is for staging only');
    if (env.ERROR_ALERT_WEBHOOK_URL && !env.ERROR_ALERT_WEBHOOK_URL.startsWith('https://')) problems.push('ERROR_ALERT_WEBHOOK_URL must use https in production');
    if (env.DEV_TOOLS_ENABLED) problems.push('DEV_TOOLS_ENABLED must be false in production');
    if (env.MFA_ENFORCEMENT !== 'required') problems.push('MFA_ENFORCEMENT must be "required" in production');
    // Staging (synthetic data, link-only test site, trapped mail) lets testers in without it: ADR 0026.
    if (!env.AUTH_REQUIRE_EMAIL_VERIFICATION && env.DEPLOYMENT_ENVIRONMENT !== 'staging') problems.push('AUTH_REQUIRE_EMAIL_VERIFICATION must be true in production');
    if (env.AUTH_SIGNIN_RATE_LIMIT && env.AUTH_SIGNIN_RATE_LIMIT > 10) problems.push('AUTH_SIGNIN_RATE_LIMIT must be ≤ 10 in production');
    if (env.SINGLE_INSTANCE && env.DEPLOYMENT_ENVIRONMENT !== 'staging') problems.push('SINGLE_INSTANCE is for staging only');
    if (env.BACKGROUND_IDLE_MINUTES && env.DEPLOYMENT_ENVIRONMENT !== 'staging') problems.push('BACKGROUND_IDLE_MINUTES is for staging only (reminders and expiries must run on time)');
    if (env.OBJECT_STORAGE_ON_DISK && !(env.DEPLOYMENT_ENVIRONMENT === 'staging' && env.SINGLE_INSTANCE && env.OBJECT_STORAGE_KEY)) problems.push('OBJECT_STORAGE_ON_DISK is for single-instance staging only, with OBJECT_STORAGE_KEY');
    if (!env.REDIS_URL && !env.SINGLE_INSTANCE) problems.push('REDIS_URL is required in production (rate-limit counters shared by every API instance)');
    if (env.DATABASE_URL_OWNER) problems.push('DATABASE_URL_OWNER must not be provided to the production server process');
    if (/change-me|dev-only/i.test(env.BETTER_AUTH_SECRET)) problems.push('BETTER_AUTH_SECRET looks like a development placeholder');
    if (!env.MEDIA_LINK_SECRET) problems.push('MEDIA_LINK_SECRET is required in production (signs medical image links)');
    if (env.S3_ENDPOINT && !env.S3_ENDPOINT.startsWith('https://')) problems.push('S3_ENDPOINT must use https in production (medical images in transit)');
    if (env.PAYMOB_SECRET_KEY && !env.PAYMOB_BASE_URL.startsWith('https://')) problems.push('PAYMOB_BASE_URL must use https in production');
    if (!env.TWILIO_BASE_URL.startsWith('https://') || !env.VONAGE_BASE_URL.startsWith('https://')) problems.push('TWILIO_BASE_URL / VONAGE_BASE_URL must use https in production');
    if (!env.DEPLOYMENT_ENVIRONMENT) problems.push('DEPLOYMENT_ENVIRONMENT must be set to "staging" or "production" for a production build');
    if (env.DEPLOYMENT_ENVIRONMENT === 'staging') {
      // Staging is synthetic-only (ADR 0025): never live money, never real customers.
      if (env.PAYMOB_SECRET_KEY && /_live_/.test(env.PAYMOB_SECRET_KEY)) problems.push('Staging must use Paymob test keys only (PAYMOB_SECRET_KEY is a live key)');
      if (env.PAYMOB_LIVE_APPROVED) problems.push('PAYMOB_LIVE_APPROVED must be false on staging');
      // The trap lifts the recipient list, so it may only point at the catcher inside the stack (a bare service name).
      if (env.EMAIL_TRAP && env.EMAIL_SMTP_URL && !/^([a-z0-9-]+|127\.0\.0\.1)$/i.test(new URL(env.EMAIL_SMTP_URL).hostname)) problems.push('EMAIL_TRAP must be false with a real mail service (EMAIL_SMTP_URL)');
      if (((env.EMAIL_SMTP_URL && !env.EMAIL_TRAP) || env.SMS_PROVIDERS) && !env.OWNER_TEST_EMAILS && !env.OWNER_TEST_PHONES) problems.push('Staging with e-mail / SMS needs OWNER_TEST_EMAILS / OWNER_TEST_PHONES (the only allowed recipients)');
    }
    if (env.SMS_PROVIDERS.includes('vonage') && env.VONAGE_API_KEY && !env.VONAGE_WEBHOOK_TOKEN) problems.push('VONAGE_WEBHOOK_TOKEN is required in production (delivery receipts are otherwise unauthenticated)');
    if (env.VONAGE_WEBHOOK_TOKEN && `${env.API_PUBLIC_URL.replace(/\/$/, '')}/v1/webhooks/vonage/dlr/${env.VONAGE_WEBHOOK_TOKEN}`.length > 100) problems.push('The Vonage receipt URL must be ≤ 100 characters (shorten VONAGE_WEBHOOK_TOKEN)');
    for (const [name, url] of [['AI_QWEN_BASE_URL', env.AI_QWEN_BASE_URL], ['AI_GROK_BASE_URL', env.AI_GROK_BASE_URL], ['AI_KIMI_BASE_URL', env.AI_KIMI_BASE_URL], ['AI_MEDGEMMA_BASE_URL', env.AI_MEDGEMMA_BASE_URL]] as const) {
      if (url && !url.startsWith('https://')) problems.push(`${name} must use https in production (patient data in transit)`);
    }
    if (problems.length) throw new Error(`Refusing to start with unsafe production configuration:\n  - ${problems.join('\n  - ')}`);
  }
  return env;
}

export function webOrigins(env: Env): string[] {
  return env.WEB_ORIGINS.split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

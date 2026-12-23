/**
 * Owner Setup Center (ADR 0024): readiness of every external integration. Secret values never leave
 * the server — the API reports variable *names*, whether each is set, and check outcomes.
 */
export const INTEGRATION_CODES = [
  'ANTHROPIC', 'OPENAI', 'GEMINI', 'QWEN', 'KIMI', 'GROK', 'MEDGEMMA',
  'PAYMOB', 'EMAIL', 'SMS_TWILIO', 'SMS_VONAGE', 'OBJECT_STORAGE', 'APPLE_STOREKIT', 'GOOGLE_PLAY', 'PUSH',
] as const;
export type IntegrationCode = (typeof INTEGRATION_CODES)[number];
export const INTEGRATION_GROUPS = ['AI', 'PAYMENTS', 'MESSAGING', 'STORAGE', 'SUBSCRIPTIONS', 'PUSH'] as const;
export type IntegrationGroup = (typeof INTEGRATION_GROUPS)[number];
/** Same five states as the AI providers (ADR 0019): VERIFIED only from a remote check with the current credentials, within 30 days. */
export const READINESS_STATES = ['NOT_CONFIGURED', 'CONFIGURED', 'VERIFIED', 'ERROR', 'DISABLED'] as const;
export type ReadinessState = (typeof READINESS_STATES)[number];
export type IntegrationCheckKind = 'CONNECTION' | 'LOCAL' | 'TEST_MESSAGE';

export type IntegrationReadiness = {
  code: IntegrationCode;
  group: IntegrationGroup;
  state: ReadinessState;
  /** Machine-readable reason for NOT_CONFIGURED / DISABLED / ERROR (never a secret). */
  reason: string | null;
  mode: 'TEST' | 'LIVE' | null;
  envVars: { name: string; set: boolean; required: boolean }[];
  lastCheck: { kind: IntegrationCheckKind; ok: boolean; detail: string; checkedAt: string; currentKey: boolean } | null;
  /** What the console may do: a read-only connection check, and/or a test message to a company recipient. */
  actions: { connection: boolean; testMessage: boolean };
  /** True when a remote check exists that can make this integration VERIFIED. */
  remoteCheck: boolean;
};

export type IntegrationsOverview = {
  environment: string;
  deployment: 'development' | 'staging' | 'production' | null;
  items: IntegrationReadiness[];
  /** Company-controlled recipients allowed for test messages (masked). */
  testRecipients: { email: { id: string; masked: string }[]; sms: { id: string; masked: string }[] };
};

export type IntegrationCheckResult = { code: IntegrationCode; kind: IntegrationCheckKind; ok: boolean; detail: string; state: ReadinessState };

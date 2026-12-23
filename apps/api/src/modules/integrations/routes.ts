import { randomBytes, randomUUID } from 'node:crypto';
import { INTEGRATION_CODES, type IntegrationCheckKind, type IntegrationCheckResult, type IntegrationCode, type IntegrationReadiness, type IntegrationsOverview } from '@ghayarly/shared';
import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { GoogleAuth } from 'google-auth-library';
import { z } from 'zod';
import type { Env } from '../../config/env';
import { withContext, type Tx } from '../../db/client';
import { providerKeyFingerprints, type AiProviderCode } from '../../integrations/ai';
import { createAppleStore } from '../../integrations/billing';
import { audit } from '../../lib/audit';
import { AppError, conflict, unprocessable } from '../../lib/errors';
import { inContext, requirePermission } from '../../lib/principal';
import { parse } from '../../lib/validate';
import { createSmtpProvider, createTwilioProvider, createVonageProvider, testRecipients, type EmailProvider, type SmsProvider } from '../../notifications/providers';
import { INTEGRATIONS, integrationDef, integrationFingerprint, maskRecipient, readinessState, varsSet, type IntegrationDef, type LastCheck } from './readiness';

const SYSTEM = { userId: null, demoMode: false };
const AI_CODES = new Set<IntegrationCode>(['ANTHROPIC', 'OPENAI', 'GEMINI', 'QWEN', 'KIMI', 'GROK', 'MEDGEMMA']);
const TEST_TEXT = {
  subject: 'Dress My Wound — integration test / رسالة اختبار',
  text: 'Integration test from the Dress My Wound Owner Setup Center. No action is needed.\n\nرسالة اختبار من مركز إعداد غير لي. لا يلزم أي إجراء.',
  sms: 'Dress My Wound test message. No action needed. رسالة اختبار من غير لي.',
};

type Services = FastifyInstance['services'];

/** Configuration facts per integration (no network call). */
function configFacts(def: IntegrationDef, s: Services, aiControls: Map<string, boolean>): { configured: boolean; disabled: boolean; configError: boolean; reason: string | null; mode: 'TEST' | 'LIVE' | null; connection: boolean } {
  const { env } = s;
  if (AI_CODES.has(def.code)) {
    const configured = s.ai[def.code as AiProviderCode].status === 'CONFIGURED';
    const enabled = aiControls.get(def.code) ?? true;
    return { configured, disabled: configured && !enabled, configError: false, reason: !configured ? 'MISSING_CREDENTIALS' : !enabled ? 'DISABLED_BY_ADMIN' : null, mode: null, connection: configured };
  }
  switch (def.code) {
    case 'PAYMOB': {
      const r = s.payments.reason;
      if (r === 'MISSING_CREDENTIALS') return { configured: false, disabled: false, configError: false, reason: r, mode: null, connection: false };
      if (r === 'KEY_MODE_MISMATCH') return { configured: true, disabled: false, configError: true, reason: r, mode: null, connection: false };
      if (r === 'LIVE_NOT_APPROVED') return { configured: true, disabled: true, configError: false, reason: r, mode: 'LIVE', connection: false };
      return { configured: true, disabled: false, configError: false, reason: s.payments.canInquire ? null : 'NO_API_KEY', mode: s.payments.mode, connection: s.payments.canInquire };
    }
    case 'EMAIL': {
      const configured = Boolean(env.EMAIL_SMTP_URL && env.EMAIL_FROM);
      // A mail catcher is not a mail provider: never testable, never VERIFIED.
      if (env.EMAIL_TRAP) return { configured: false, disabled: false, configError: false, reason: 'MAIL_TRAP', mode: null, connection: false };
      return { configured, disabled: false, configError: false, reason: configured ? null : s.notifier.status.email === 'DEV_ADAPTER' ? 'DEV_ADAPTER_ONLY' : 'MISSING_CREDENTIALS', mode: null, connection: configured };
    }
    case 'SMS_TWILIO': {
      const configured = Boolean(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && (env.TWILIO_FROM || env.TWILIO_MESSAGING_SERVICE_SID));
      const listed = env.SMS_PROVIDERS.split(',').includes('twilio');
      return { configured, disabled: configured && !listed, configError: false, reason: !configured ? 'MISSING_CREDENTIALS' : !listed ? 'NOT_IN_SMS_PROVIDERS' : null, mode: null, connection: configured };
    }
    case 'SMS_VONAGE': {
      const configured = Boolean(env.VONAGE_API_KEY && env.VONAGE_API_SECRET && env.VONAGE_FROM);
      const listed = env.SMS_PROVIDERS.split(',').includes('vonage');
      return { configured, disabled: configured && !listed, configError: false, reason: !configured ? 'MISSING_CREDENTIALS' : !listed ? 'NOT_IN_SMS_PROVIDERS' : null, mode: null, connection: configured };
    }
    case 'OBJECT_STORAGE': {
      const st = s.objects.status;
      if (st === 'CONFIGURED') return { configured: true, disabled: false, configError: false, reason: null, mode: null, connection: true };
      const why = (s.objects as { reason?: string }).reason ?? '';
      // Credentials present but the processing approval reference is missing: switched off on purpose.
      if (/^Awaiting approval/.test(why)) return { configured: true, disabled: true, configError: false, reason: 'AWAITING_STORAGE_APPROVAL', mode: null, connection: false };
      return { configured: false, disabled: false, configError: false, reason: st === 'DEV_ADAPTER' ? 'DEV_ADAPTER_ONLY' : 'MISSING_CREDENTIALS', mode: null, connection: false };
    }
    case 'APPLE_STOREKIT': {
      const configured = s.stores.apple.status === 'CONFIGURED';
      return { configured, disabled: false, configError: false, reason: configured ? null : 'MISSING_CREDENTIALS', mode: null, connection: configured };
    }
    case 'GOOGLE_PLAY': {
      const configured = s.stores.google.status === 'CONFIGURED';
      return { configured, disabled: false, configError: false, reason: configured ? null : 'MISSING_CREDENTIALS', mode: null, connection: configured };
    }
    case 'PUSH':
    default:
      return { configured: false, disabled: false, configError: false, reason: 'NOT_IMPLEMENTED', mode: null, connection: false };
  }
}

const SMTP_OPTS = (env: Env) => ({ requireTls: env.NODE_ENV === 'production', timeoutMs: 10_000 });
function smtpProviders(env: Env): EmailProvider[] {
  if (!env.EMAIL_SMTP_URL || !env.EMAIL_FROM) return [];
  const list = [createSmtpProvider('smtp', env.EMAIL_SMTP_URL, env.EMAIL_FROM, SMTP_OPTS(env))];
  if (env.EMAIL_SMTP_FALLBACK_URL) list.push(createSmtpProvider('smtp-fallback', env.EMAIL_SMTP_FALLBACK_URL, env.EMAIL_FROM, SMTP_OPTS(env)));
  return list;
}
function smsProvider(env: Env, code: 'SMS_TWILIO' | 'SMS_VONAGE'): SmsProvider {
  return code === 'SMS_TWILIO'
    ? createTwilioProvider({ accountSid: env.TWILIO_ACCOUNT_SID!, authToken: env.TWILIO_AUTH_TOKEN!, from: env.TWILIO_FROM, messagingServiceSid: env.TWILIO_MESSAGING_SERVICE_SID, baseUrl: env.TWILIO_BASE_URL })
    : createVonageProvider({ apiKey: env.VONAGE_API_KEY!, apiSecret: env.VONAGE_API_SECRET!, from: env.VONAGE_FROM!, baseUrl: env.VONAGE_BASE_URL });
}

const short = (e: unknown) => String((e as { code?: string }).code ?? (e as Error).message ?? 'ERROR').replace(/\s+/g, ' ').slice(0, 160);

/** One read-only check. Never sends a message, creates a payment or keeps an object. */
async function runConnectionCheck(code: IntegrationCode, s: Services, tx: Tx): Promise<{ kind: IntegrationCheckKind; ok: boolean; detail: string; model?: string }> {
  const { env } = s;
  try {
    switch (code) {
      case 'PAYMOB':
        await s.payments.verifyCredentials();
        return { kind: 'CONNECTION', ok: true, detail: `Paymob issued an auth token for the API key (${s.payments.mode} mode); no payment was created` };
      case 'EMAIL': {
        const list = smtpProviders(env);
        for (const p of list) await p.verify!();
        return { kind: 'CONNECTION', ok: true, detail: `SMTP login accepted (${list.map((p) => p.name).join(', ')}); no message was sent` };
      }
      case 'SMS_TWILIO':
      case 'SMS_VONAGE':
        await smsProvider(env, code).verify!();
        return { kind: 'CONNECTION', ok: true, detail: `${code === 'SMS_TWILIO' ? 'Twilio account' : 'Vonage balance'} read with these credentials; no message was sent` };
      case 'OBJECT_STORAGE': {
        const key = `healthchecks/${randomUUID()}.bin`;
        const bytes = randomBytes(64);
        await s.objects.put(key, bytes);
        try {
          const back = await s.objects.get(key);
          if (!back.equals(bytes)) return { kind: 'CONNECTION', ok: false, detail: 'Read-back did not match the synthetic object' };
        } finally {
          await s.objects.delete(key);
        }
        return { kind: 'CONNECTION', ok: true, detail: 'Encrypted synthetic object written, read back and deleted' };
      }
      case 'APPLE_STOREKIT': {
        const apple = createAppleStore(env);
        return { kind: 'LOCAL', ok: apple.status === 'CONFIGURED', detail: apple.status === 'CONFIGURED' ? 'Apple root certificates load; a sandbox purchase on a device is still required to verify' : 'Not configured' };
      }
      case 'GOOGLE_PLAY': {
        const credentials = JSON.parse(Buffer.from(env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON_BASE64!, 'base64').toString('utf8')) as Record<string, string>;
        const auth = new GoogleAuth({ credentials, scopes: ['https://www.googleapis.com/auth/androidpublisher'] });
        const client = await auth.getClient();
        await client.request({ url: `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(env.GOOGLE_PLAY_PACKAGE_NAME!)}/subscriptions?pageSize=1` });
        return { kind: 'CONNECTION', ok: true, detail: 'Service account authorised; the app’s subscription list is readable (read-only)' };
      }
      default: {
        if (!AI_CODES.has(code)) throw new AppError(409, 'NO_CHECK_AVAILABLE', 'This integration has no connection check');
        const model = (await tx.execute<{ model_id: string }>(sql`select model_id from app.ai_models where provider = ${code}::app.ai_provider and active order by model_id limit 1`)).rows[0]?.model_id;
        if (!model) return { kind: 'CONNECTION', ok: false, detail: 'No active model is registered for this provider in the AI control centre' };
        // A synthetic, non-patient question with the production policy (ADR 0019).
        const r = await s.ai[code as AiProviderCode].healthCheck(model);
        return { kind: 'CONNECTION', ok: r.ok, detail: r.detail.slice(0, 200), model };
      }
    }
  } catch (e) {
    if (e instanceof AppError) throw e;
    return { kind: code === 'APPLE_STOREKIT' ? 'LOCAL' : 'CONNECTION', ok: false, detail: short(e) };
  }
}

export async function integrationRoutes(app: FastifyInstance) {
  const s = app.services;
  const { env } = s;
  const aiFingerprints = providerKeyFingerprints(env);
  const recipients = testRecipients(env);
  const recipientList = (channel: 'EMAIL' | 'SMS') => (channel === 'EMAIL' ? recipients.email : recipients.sms).map((value, i) => ({ id: `${channel === 'EMAIL' ? 'e' : 's'}${i + 1}`, value, masked: maskRecipient(value) }));
  const fingerprint = (def: IntegrationDef) => (AI_CODES.has(def.code) ? aiFingerprints[def.code as AiProviderCode] : integrationFingerprint(env, def));

  async function overview(tx: Tx): Promise<IntegrationsOverview> {
    const controls = new Map((await tx.execute<{ provider: string; enabled: boolean }>(sql`select provider::text as provider, enabled from app.ai_provider_controls`)).rows.map((r) => [r.provider, r.enabled]));
    const checks = (await tx.execute<{ integration: string; kind: IntegrationCheckKind; ok: boolean; detail: string; key_fingerprint: string | null; checked_at: string }>(sql`
      select distinct on (integration) integration, kind, ok, detail, key_fingerprint, checked_at::text from app.integration_checks order by integration, checked_at desc`)).rows;
    const aiChecks = (await tx.execute<{ provider: string; ok: boolean; detail: string; key_fingerprint: string | null; checked_at: string; model_id: string }>(sql`
      select distinct on (provider) provider::text as provider, ok, detail, key_fingerprint, checked_at::text, model_id from app.ai_provider_checks order by provider, checked_at desc`)).rows;
    const items = INTEGRATIONS.map((def): IntegrationReadiness => {
      const facts = configFacts(def, s, controls);
      const fp = fingerprint(def);
      const c = AI_CODES.has(def.code)
        ? (() => {
            const r = aiChecks.find((x) => x.provider === def.code);
            return r ? { kind: 'CONNECTION' as const, ok: r.ok, detail: `${r.model_id}: ${r.detail}`.slice(0, 200), checked_at: r.checked_at, key_fingerprint: r.key_fingerprint } : undefined;
          })()
        : checks.find((x) => x.integration === def.code);
      const lastCheck: LastCheck = c ? { kind: c.kind, ok: c.ok, detail: c.detail, checkedAt: new Date(c.checked_at).toISOString(), currentKey: Boolean(fp) && c.key_fingerprint === fp } : null;
      return {
        code: def.code,
        group: def.group,
        state: readinessState({ ...facts, lastCheck }),
        reason: facts.reason,
        mode: facts.mode,
        envVars: def.vars.map((v) => ({ name: v.name, set: varsSet(env, { ...def, vars: [v] }).length > 0, required: v.required })),
        lastCheck,
        actions: { connection: facts.connection, testMessage: Boolean(def.testMessage) && facts.configured && !facts.configError && (def.testMessage === 'EMAIL' ? recipients.email.length > 0 : recipients.sms.length > 0) },
        remoteCheck: def.remoteCheck,
      };
    });
    return {
      environment: env.NODE_ENV,
      deployment: env.DEPLOYMENT_ENVIRONMENT ?? (env.NODE_ENV === 'production' ? null : 'development'),
      items,
      testRecipients: { email: recipientList('EMAIL').map(({ id, masked }) => ({ id, masked })), sms: recipientList('SMS').map(({ id, masked }) => ({ id, masked })) },
    };
  }

  const codeParam = z.object({ code: z.enum(INTEGRATION_CODES) });
  const writeLimit = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } };

  app.get('/admin/integrations', async (request): Promise<IntegrationsOverview> => {
    const principal = await requirePermission(request, 'integrations.manage');
    return inContext(request, principal, overview);
  });

  /** Read-only connection check with the current credentials; recorded (fingerprint, never the value) and audited. */
  app.post('/admin/integrations/:code/check', writeLimit, async (request): Promise<IntegrationCheckResult> => {
    const principal = await requirePermission(request, 'integrations.manage');
    const { code } = parse(codeParam, request.params);
    const def = integrationDef(code);
    return inContext(request, principal, async (tx) => {
      const controls = new Map((await tx.execute<{ provider: string; enabled: boolean }>(sql`select provider::text as provider, enabled from app.ai_provider_controls`)).rows.map((r) => [r.provider, r.enabled]));
      const facts = configFacts(def, s, controls);
      if (!facts.connection) throw conflict('CHECK_NOT_AVAILABLE', facts.reason ?? 'Nothing to check');
      const r = await runConnectionCheck(code, s, tx);
      if (AI_CODES.has(code)) {
        // Same record as the AI control centre's health check (ADR 0019), so both views agree.
        if (r.model) {
          await tx.execute(sql`insert into app.ai_provider_checks (provider, model_id, ok, detail, key_fingerprint, environment, checked_by_user_id)
            values (${code}::app.ai_provider, ${r.model}, ${r.ok}, ${r.detail.slice(0, 200)}, ${aiFingerprints[code as AiProviderCode]}, ${env.NODE_ENV}, ${principal.userId})`);
        }
      } else {
        await tx.execute(sql`insert into app.integration_checks (integration, kind, ok, detail, key_fingerprint, environment, checked_by_user_id)
          values (${code}, ${r.kind}, ${r.ok}, ${r.detail.slice(0, 200)}, ${fingerprint(def)}, ${env.NODE_ENV}, ${principal.userId})`);
      }
      const detail = (r.model ? `${r.model}: ${r.detail}` : r.detail).slice(0, 200);
      await audit(tx, { actorUserId: principal.userId, action: 'integration.checked', entityType: 'integration', entityId: code, requestId: request.id, metadata: { kind: r.kind, ok: r.ok, detail } });
      const item = (await overview(tx)).items.find((i) => i.code === code)!;
      return { code, kind: r.kind, ok: r.ok, detail, state: item.state };
    });
  });

  /**
   * A synthetic test message to a company-controlled recipient (OWNER_TEST_EMAILS / OWNER_TEST_PHONES),
   * chosen by id — the console never sends to an address typed in. Recorded and audited.
   */
  app.post('/admin/integrations/:code/test-message', writeLimit, async (request): Promise<IntegrationCheckResult> => {
    const principal = await requirePermission(request, 'integrations.manage');
    const { code } = parse(codeParam, request.params);
    const { recipientId } = parse(z.object({ recipientId: z.string().regex(/^[es][0-9]{1,2}$/) }).strict(), request.body);
    const def = integrationDef(code);
    if (!def.testMessage) throw unprocessable('NO_TEST_MESSAGE', 'This integration does not send messages');
    const to = recipientList(def.testMessage).find((r) => r.id === recipientId);
    if (!to) throw unprocessable('RECIPIENT_NOT_ALLOWED', 'Choose one of the configured company test recipients');
    return inContext(request, principal, async (tx) => {
      const facts = configFacts(def, s, new Map());
      if (!facts.configured || facts.configError) throw conflict('CHECK_NOT_AVAILABLE', facts.reason ?? 'Not configured');
      let r: { ok: boolean; detail: string };
      try {
        const sent =
          def.testMessage === 'EMAIL'
            ? await smtpProviders(env)[0]!.send({ to: to.value, subject: TEST_TEXT.subject, text: TEST_TEXT.text, html: `<p>${TEST_TEXT.text.replace(/\n/g, '<br>')}</p>`, purpose: 'integration.test' })
            : await smsProvider(env, code as 'SMS_TWILIO' | 'SMS_VONAGE').send({ to: to.value, body: TEST_TEXT.sms, purpose: 'integration.test' });
        r = { ok: true, detail: `Accepted by the provider for ${to.masked}${sent.providerMessageId ? ` (id ${sent.providerMessageId.slice(0, 24)})` : ''}` };
      } catch (e) {
        r = { ok: false, detail: `Not accepted for ${to.masked}: ${short(e)}` };
      }
      await tx.execute(sql`insert into app.integration_checks (integration, kind, ok, detail, key_fingerprint, environment, checked_by_user_id)
        values (${code}, 'TEST_MESSAGE', ${r.ok}, ${r.detail.slice(0, 200)}, ${fingerprint(def)}, ${env.NODE_ENV}, ${principal.userId})`);
      await audit(tx, { actorUserId: principal.userId, action: 'integration.test_message', entityType: 'integration', entityId: code, requestId: request.id, metadata: { ok: r.ok, recipient: to.masked, detail: r.detail.slice(0, 200) } });
      const item = (await overview(tx)).items.find((i) => i.code === code)!;
      return { code, kind: 'TEST_MESSAGE', ok: r.ok, detail: r.detail.slice(0, 200), state: item.state };
    });
  });
}

/**
 * Start-up: record which integration variables are set and a fingerprint of their values; the
 * database writes an `integration.config_changed` audit entry (actor: system) for each change.
 */
export async function observeIntegrationConfig(app: FastifyInstance): Promise<number> {
  const { env, db } = app.services;
  const aiFingerprints = providerKeyFingerprints(env);
  const items = INTEGRATIONS.filter((d) => d.vars.length).map((def) => ({
    integration: def.code,
    fingerprint: AI_CODES.has(def.code) ? aiFingerprints[def.code as AiProviderCode] : integrationFingerprint(env, def),
    varsSet: varsSet(env, def),
  }));
  return withContext(db, SYSTEM, async (tx) => (await tx.execute<{ n: number }>(sql`select app.integration_config_observe(${JSON.stringify(items)}::jsonb, ${env.NODE_ENV}) as n`)).rows[0]!.n);
}

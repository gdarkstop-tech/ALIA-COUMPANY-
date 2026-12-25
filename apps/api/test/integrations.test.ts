import { mkdtempSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { SMTPServer } from 'smtp-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env';
import { withContext } from '../src/db/client';
import { seed } from '../src/db/seed';
import { alertUnexpected } from '../src/lib/error-alert';
import { readinessState } from '../src/modules/integrations/readiness';
import { createDeliveryProviders, DeliveryError, restrictRecipients } from '../src/notifications/providers';
import { buildServer } from '../src/server';
import { grantRole, ownerPool, signUp, type Client } from './helpers';

/**
 * ADR 0024 — Owner Setup Center. Every provider here is a LOCAL MOCK (in-process HTTP / SMTP
 * servers): these tests prove our checks are read-only, recorded, audited and never leak a secret —
 * not that a real Paymob, Twilio, Vonage or mail account accepts the credentials.
 */
const owner = ownerPool();
const SECRETS = {
  PAYMOB_SECRET_KEY: 'sk_test_ownerSetupSecret01',
  PAYMOB_PUBLIC_KEY: 'pk_test_ownerSetupPublic01',
  PAYMOB_HMAC_SECRET: 'owner-setup-hmac-0123456789abcdef',
  PAYMOB_API_KEY: 'owner-setup-api-key-0123456789',
  TWILIO_AUTH_TOKEN: 'twilio-token-0123456789abcdef',
  VONAGE_API_SECRET: 'vonage-secret-0123',
};
const SID = `AC${'c'.repeat(32)}`;
const seen: { method: string; url: string; auth?: string; body: string }[] = [];
const mail: { to: string[]; raw: string }[] = [];
let mock: Server;
let mockUrl: string;
let smtp: SMTPServer;
let smtpPort: number;
let app: FastifyInstance;
let admin: Client;
let commerce: Client;
let patient: Client;

const envFor = (extra: Record<string, string> = {}) =>
  loadEnv({
    ...process.env,
    LOG_LEVEL: 'silent',
    API_PUBLIC_URL: 'https://api.example.test',
    ...SECRETS,
    PAYMOB_INTEGRATION_IDS: '4097558',
    PAYMOB_BASE_URL: mockUrl,
    EMAIL_SMTP_URL: `smtp://127.0.0.1:${smtpPort}`,
    EMAIL_FROM: 'Dress My Wound <no-reply@example.test>',
    SMS_PROVIDERS: 'twilio',
    TWILIO_ACCOUNT_SID: SID,
    TWILIO_FROM: '+15005550006',
    TWILIO_BASE_URL: mockUrl,
    // Vonage credentials present but not listed in SMS_PROVIDERS → DISABLED.
    VONAGE_API_KEY: 'vonagekey1',
    VONAGE_FROM: 'DressMyWnd',
    VONAGE_BASE_URL: mockUrl,
    OWNER_TEST_EMAILS: 'owner.test@example.test,qa@example.test',
    OWNER_TEST_PHONES: '+201000000111',
    ...extra,
  });

beforeAll(async () => {
  mock = createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    seen.push({ method: req.method!, url: req.url!, auth: req.headers.authorization, body });
    const send = (status: number, json: unknown) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(json));
    const basic = (u: string, p: string) => req.headers.authorization === `Basic ${Buffer.from(`${u}:${p}`).toString('base64')}`;
    if (req.url === '/api/auth/tokens' && req.method === 'POST') return JSON.parse(body).api_key === SECRETS.PAYMOB_API_KEY ? send(201, { token: 'paymob-token' }) : send(403, { detail: 'Incorrect credentials' });
    if (req.url === `/2010-04-01/Accounts/${SID}.json` && req.method === 'GET') return basic(SID, SECRETS.TWILIO_AUTH_TOKEN) ? send(200, { sid: SID, status: 'active' }) : send(401, { code: 20003 });
    if (req.url === `/2010-04-01/Accounts/${SID}/Messages.json` && req.method === 'POST') return send(201, { sid: `SM${'d'.repeat(32)}`, status: 'queued' });
    if (req.url === '/account/get-balance' && req.method === 'GET') return basic('vonagekey1', 'correct-vonage-secret') ? send(200, { value: 12.5 }) : send(401, { 'error-code': '401' });
    send(404, {});
  });
  mock.listen(0, '127.0.0.1');
  await once(mock, 'listening');
  mockUrl = `http://127.0.0.1:${(mock.address() as AddressInfo).port}`;
  smtp = new SMTPServer({
    authOptional: true,
    disabledCommands: ['STARTTLS'],
    logger: false,
    onData(stream, session, cb) {
      let raw = '';
      stream.on('data', (c: Buffer) => (raw += c.toString('utf8')));
      stream.on('end', () => {
        mail.push({ to: session.envelope.rcptTo.map((r) => r.address), raw });
        cb();
      });
    },
  });
  smtp.listen(0, '127.0.0.1');
  await once(smtp.server, 'listening');
  smtpPort = (smtp.server.address() as AddressInfo).port;

  app = await buildServer(envFor());
  await app.ready();
  admin = await signUp(app, { name: 'Setup Owner' });
  await grantRole(admin.userId, 'ADMIN');
  commerce = await signUp(app, { name: 'Setup Commerce' });
  await grantRole(commerce.userId, 'COMMERCE_MANAGER');
  patient = await signUp(app, { role: 'PATIENT', name: 'Setup Patient' });
});

afterAll(async () => {
  await app?.close();
  await new Promise<void>((r) => mock.close(() => r()));
  await new Promise<void>((r) => smtp.close(() => r()));
  await owner.end();
});

const item = (json: { items: { code: string }[] }, code: string) => json.items.find((i) => i.code === code) as Record<string, any>;
const noSecrets = (text: string) => {
  for (const v of Object.values(SECRETS)) expect(text).not.toContain(v);
  expect(text).not.toContain(SID);
};

describe('Owner Setup Center: who can see it, and what it shows', () => {
  it('administrators only; commerce staff and patients are refused', async () => {
    expect((await commerce.req({ method: 'GET', url: '/v1/admin/integrations' })).status).toBe(403);
    expect((await patient.req({ method: 'GET', url: '/v1/admin/integrations' })).status).toBe(403);
    expect((await admin.req({ method: 'GET', url: '/v1/admin/integrations' })).status).toBe(200);
  });

  it('lists every integration with honest states and variable names — never a value', async () => {
    const r = await admin.req({ method: 'GET', url: '/v1/admin/integrations' });
    noSecrets(JSON.stringify(r.json));
    expect(r.json.items.map((i: { code: string }) => i.code)).toEqual(['ANTHROPIC', 'OPENAI', 'GEMINI', 'QWEN', 'KIMI', 'GROK', 'MEDGEMMA', 'PAYMOB', 'EMAIL', 'SMS_TWILIO', 'SMS_VONAGE', 'OBJECT_STORAGE', 'APPLE_STOREKIT', 'GOOGLE_PLAY', 'PUSH']);
    expect(item(r.json, 'ANTHROPIC')).toMatchObject({ state: 'NOT_CONFIGURED', reason: 'MISSING_CREDENTIALS', actions: { connection: false } });
    expect(item(r.json, 'PAYMOB')).toMatchObject({ state: 'CONFIGURED', mode: 'TEST', actions: { connection: true, testMessage: false } });
    expect(item(r.json, 'PAYMOB').envVars).toContainEqual({ name: 'PAYMOB_API_KEY', set: true, required: true });
    expect(item(r.json, 'SMS_VONAGE')).toMatchObject({ state: 'DISABLED', reason: 'NOT_IN_SMS_PROVIDERS' });
    expect(item(r.json, 'SMS_VONAGE').envVars).toContainEqual({ name: 'VONAGE_API_SECRET', set: true, required: true });
    expect(item(r.json, 'OBJECT_STORAGE')).toMatchObject({ state: 'NOT_CONFIGURED' });
    expect(item(r.json, 'PUSH')).toMatchObject({ state: 'NOT_CONFIGURED', reason: 'NOT_IMPLEMENTED', actions: { connection: false, testMessage: false } });
    expect(item(r.json, 'APPLE_STOREKIT')).toMatchObject({ state: 'NOT_CONFIGURED', remoteCheck: false });
    expect(r.json.testRecipients).toEqual({ email: [{ id: 'e1', masked: 'ow***@example.test' }, { id: 'e2', masked: 'qa***@example.test' }], sms: [{ id: 's1', masked: '+2010******11' }] });
  });
});

describe('connection checks: read-only, recorded and audited', () => {
  it('Paymob: an auth token, nothing else — VERIFIED with the current key', async () => {
    const before = seen.length;
    const r = await admin.req({ method: 'POST', url: '/v1/admin/integrations/PAYMOB/check' });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json).toMatchObject({ code: 'PAYMOB', kind: 'CONNECTION', ok: true, state: 'VERIFIED' });
    expect(seen.slice(before).map((x) => x.url)).toEqual(['/api/auth/tokens']);
    const row = (await owner.query("select key_fingerprint, checked_by_user_id from app.integration_checks where integration = 'PAYMOB' order by checked_at desc limit 1")).rows[0];
    expect(row.key_fingerprint).toMatch(/^[0-9a-f]{12}$/);
    expect(row.checked_by_user_id).toBe(admin.userId);
    const a = (await owner.query("select metadata from app.audit_log where action = 'integration.checked' and entity_id = 'PAYMOB' and actor_user_id = $1", [admin.userId])).rows;
    expect(a.length).toBe(1);
    noSecrets(JSON.stringify(a));
  });

  it('SMTP and Twilio: credentials verified without sending; Vonage with a wrong secret is an error but stays DISABLED', async () => {
    const mailsBefore = mail.length;
    const e = await admin.req({ method: 'POST', url: '/v1/admin/integrations/EMAIL/check' });
    expect(e.json).toMatchObject({ ok: true, state: 'VERIFIED' });
    expect(mail.length).toBe(mailsBefore);
    const t = await admin.req({ method: 'POST', url: '/v1/admin/integrations/SMS_TWILIO/check' });
    expect(t.json).toMatchObject({ ok: true, state: 'VERIFIED' });
    expect(seen.some((x) => x.url.endsWith('/Messages.json'))).toBe(false);
    const v = await admin.req({ method: 'POST', url: '/v1/admin/integrations/SMS_VONAGE/check' });
    expect(v.json).toMatchObject({ ok: false, state: 'DISABLED' });
    expect(v.json.detail).toMatch(/VONAGE_AUTH_401/);
  });

  it('refuses a check where there is nothing to check, and non-administrators', async () => {
    expect((await admin.req({ method: 'POST', url: '/v1/admin/integrations/PUSH/check' })).status).toBe(409);
    expect((await admin.req({ method: 'POST', url: '/v1/admin/integrations/APPLE_STOREKIT/check' })).status).toBe(409);
    expect((await admin.req({ method: 'POST', url: '/v1/admin/integrations/NOT_A_PROVIDER/check' })).status).toBe(400);
    expect((await commerce.req({ method: 'POST', url: '/v1/admin/integrations/PAYMOB/check' })).status).toBe(403);
  });

  it('a rotated key is no longer VERIFIED, and the change is in the audit log (names only)', async () => {
    const rotated = await buildServer(envFor({ PAYMOB_API_KEY: 'owner-setup-api-key-ROTATED-99' }));
    await rotated.ready();
    try {
      const res = await rotated.inject({ method: 'GET', url: '/v1/admin/integrations', headers: { origin: 'http://localhost:8081', cookie: admin.cookie } });
      expect(item(JSON.parse(res.body), 'PAYMOB').state).toBe('CONFIGURED');
      expect(item(JSON.parse(res.body), 'PAYMOB').lastCheck).toMatchObject({ ok: true, currentKey: false });
      const changed = (await owner.query("select actor_user_id, metadata from app.audit_log where action = 'integration.config_changed' and entity_id = 'PAYMOB' order by occurred_at desc limit 1")).rows[0];
      expect(changed.actor_user_id).toBeNull();
      expect(changed.metadata).toMatchObject({ credentialsChanged: true, varsAdded: [], varsRemoved: [] });
      expect(JSON.stringify(changed.metadata)).not.toContain('ROTATED');
    } finally {
      await rotated.close();
    }
  });

  it('the configuration recorder cannot be called on behalf of a signed-in user', async () => {
    await expect(withContext(app.services.db, { userId: admin.userId, demoMode: false }, (tx) => tx.execute("select app.integration_config_observe('[]'::jsonb, 'test')" as never))).rejects.toThrow();
  });
});

describe('test messages: company recipients only', () => {
  it('e-mail to an allow-listed recipient, chosen by id', async () => {
    const r = await admin.req({ method: 'POST', url: '/v1/admin/integrations/EMAIL/test-message', body: { recipientId: 'e2' } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json).toMatchObject({ kind: 'TEST_MESSAGE', ok: true, state: 'VERIFIED' });
    expect(mail.at(-1)!.to).toEqual(['qa@example.test']);
    // Quoted-printable wraps long lines with a soft break ("=\r\n").
    expect(mail.at(-1)!.raw.replace(/=\r?\n/g, '')).toMatch(/No action is needed/);
    expect((await owner.query("select count(*)::int as n from app.audit_log where action = 'integration.test_message' and entity_id = 'EMAIL'")).rows[0].n).toBe(1);
  });

  it('SMS through Twilio to the company test phone', async () => {
    const r = await admin.req({ method: 'POST', url: '/v1/admin/integrations/SMS_TWILIO/test-message', body: { recipientId: 's1' } });
    expect(r.json).toMatchObject({ ok: true });
    const sent = seen.filter((x) => x.url.endsWith('/Messages.json')).at(-1)!;
    expect(new URLSearchParams(sent.body).get('To')).toBe('+201000000111');
  });

  it('never to an address typed in, an unknown id, or a provider that sends nothing', async () => {
    expect((await admin.req({ method: 'POST', url: '/v1/admin/integrations/EMAIL/test-message', body: { recipientId: 'e9' } })).status).toBe(422);
    expect((await admin.req({ method: 'POST', url: '/v1/admin/integrations/EMAIL/test-message', body: { recipientId: 'e1', to: 'someone@else.test' } })).status).toBe(400);
    expect((await admin.req({ method: 'POST', url: '/v1/admin/integrations/PAYMOB/test-message', body: { recipientId: 'e1' } })).status).toBe(422);
    expect((await commerce.req({ method: 'POST', url: '/v1/admin/integrations/EMAIL/test-message', body: { recipientId: 'e1' } })).status).toBe(403);
  });
});

describe('staging isolation and secret files', () => {
  it('staging providers reach company test recipients only', async () => {
    const sent: string[] = [];
    const p = restrictRecipients({ name: 'smtp', send: async (m: { to: string }) => (sent.push(m.to), { providerMessageId: 'x' }) } as never, ['owner.test@example.test']);
    await expect((p as { send: (m: { to: string }) => Promise<unknown> }).send({ to: 'Owner.Test@example.test' })).resolves.toBeTruthy();
    await expect((p as { send: (m: { to: string }) => Promise<unknown> }).send({ to: 'real.customer@example.com' })).rejects.toMatchObject({ kind: 'PERMANENT', code: 'STAGING_RECIPIENT_NOT_ALLOWED' });
    expect(sent).toEqual(['Owner.Test@example.test']);
    const staging = createDeliveryProviders(envFor({ DEPLOYMENT_ENVIRONMENT: 'staging' }), null, () => undefined);
    await expect(staging.email[0]!.send({ to: 'real.customer@example.com', subject: 's', text: 't', html: 't' })).rejects.toBeInstanceOf(DeliveryError);
  });

  it('a staging server refuses live payment keys, and production names its deployment', () => {
    const prod = { ...process.env, NODE_ENV: 'production', DEMO_MODE: 'false', DEV_TOOLS_ENABLED: 'false', MFA_ENFORCEMENT: 'required', AUTH_REQUIRE_EMAIL_VERIFICATION: 'true', DATABASE_URL_OWNER: '', BETTER_AUTH_SECRET: 'prod-like-secret-0123456789abcdefghijklmnopqrstuvwxyz', REDIS_URL: 'redis://redis.internal:6379', MEDIA_LINK_SECRET: 'prod-like-media-secret-0123456789abcdef' };
    expect(() => loadEnv(prod)).toThrow(/DEPLOYMENT_ENVIRONMENT must be set/);
    expect(loadEnv({ ...prod, DEPLOYMENT_ENVIRONMENT: 'staging' }).DEPLOYMENT_ENVIRONMENT).toBe('staging');
    expect(() => loadEnv({ ...prod, DEPLOYMENT_ENVIRONMENT: 'staging', PAYMOB_SECRET_KEY: 'egy_sk_live_abc123', PAYMOB_PUBLIC_KEY: 'egy_pk_live_abc123' })).toThrow(/Staging must use Paymob test keys only/);
    expect(() => loadEnv({ ...prod, DEPLOYMENT_ENVIRONMENT: 'staging', PAYMOB_LIVE_APPROVED: 'true' })).toThrow(/PAYMOB_LIVE_APPROVED must be false on staging/);
    expect(() => loadEnv({ ...prod, DEPLOYMENT_ENVIRONMENT: 'staging', EMAIL_SMTP_URL: 'smtps://mail.example.test', EMAIL_FROM: 'a@example.test' })).toThrow(/OWNER_TEST_EMAILS/);
  });

  it('only staging may accept unverified e-mail addresses', () => {
    const prod = { ...process.env, NODE_ENV: 'production', DEMO_MODE: 'false', DEV_TOOLS_ENABLED: 'false', MFA_ENFORCEMENT: 'required', AUTH_REQUIRE_EMAIL_VERIFICATION: 'false', DATABASE_URL_OWNER: '', BETTER_AUTH_SECRET: 'prod-like-secret-0123456789abcdefghijklmnopqrstuvwxyz', REDIS_URL: 'redis://redis.internal:6379', MEDIA_LINK_SECRET: 'prod-like-media-secret-0123456789abcdef' };
    expect(() => loadEnv({ ...prod, DEPLOYMENT_ENVIRONMENT: 'production' })).toThrow(/AUTH_REQUIRE_EMAIL_VERIFICATION must be true/);
    expect(loadEnv({ ...prod, DEPLOYMENT_ENVIRONMENT: 'staging' }).AUTH_REQUIRE_EMAIL_VERIFICATION).toBe(false);
  });

  it('staging may show synthetic data and catch mail; production may do neither', async () => {
    const prod = { ...process.env, NODE_ENV: 'production', DEMO_MODE: 'true', DEV_TOOLS_ENABLED: 'false', MFA_ENFORCEMENT: 'required', AUTH_REQUIRE_EMAIL_VERIFICATION: 'true', DATABASE_URL_OWNER: '', BETTER_AUTH_SECRET: 'prod-like-secret-0123456789abcdefghijklmnopqrstuvwxyz', REDIS_URL: 'redis://redis.internal:6379', MEDIA_LINK_SECRET: 'prod-like-media-secret-0123456789abcdef', EMAIL_TRAP: 'true', EMAIL_SMTP_URL: `smtp://127.0.0.1:${smtpPort}`, EMAIL_FROM: 'a@example.test' };
    expect(() => loadEnv({ ...prod, DEPLOYMENT_ENVIRONMENT: 'production' })).toThrow(/DEMO_MODE must be false[\s\S]*EMAIL_TRAP is for staging only/);
    const staging = loadEnv({ ...prod, DEPLOYMENT_ENVIRONMENT: 'staging' });
    expect(loadEnv({ ...prod, DEPLOYMENT_ENVIRONMENT: 'staging', EMAIL_SMTP_URL: 'smtp://mailbox:1025' }).EMAIL_TRAP).toBe(true);
    // A real mail service in trap mode would reach anybody: refuse to start.
    expect(() => loadEnv({ ...prod, DEPLOYMENT_ENVIRONMENT: 'staging', EMAIL_SMTP_URL: 'smtps://u:p@smtp.example.test:465' })).toThrow(/EMAIL_TRAP must be false with a real mail service/);
    // The catcher is inside the stack: any synthetic address works and plain SMTP is accepted.
    await createDeliveryProviders(staging, null, () => undefined).email[0]!.send({ to: 'new.tester@company-test.invalid', subject: 's', text: 't', html: 't' });
    expect(mail.at(-1)!.to).toEqual(['new.tester@company-test.invalid']);
  });

  it('the staging seed refuses the public development password', async () => {
    const before = { ...process.env };
    Object.assign(process.env, { NODE_ENV: 'production', DEPLOYMENT_ENVIRONMENT: 'staging', DEMO_MODE: 'true', DEV_TOOLS_ENABLED: 'false', MFA_ENFORCEMENT: 'required', AUTH_REQUIRE_EMAIL_VERIFICATION: 'true', BETTER_AUTH_SECRET: 'prod-like-secret-0123456789abcdefghijklmnopqrstuvwxyz', REDIS_URL: 'redis://redis.internal:6379', MEDIA_LINK_SECRET: 'prod-like-media-secret-0123456789abcdef' });
    try {
      await expect(seed(() => undefined)).rejects.toThrow(/set DEMO_ACCOUNT_PASSWORD/);
      process.env.DEPLOYMENT_ENVIRONMENT = 'production';
      process.env.DEMO_MODE = 'false';
      await expect(seed(() => undefined)).rejects.toThrow(/Refusing to seed synthetic data in production/);
    } finally {
      for (const k of Object.keys(process.env)) if (!(k in before)) delete process.env[k];
      Object.assign(process.env, before);
    }
  });

  it('error alerts carry a code and a route pattern only, once per five minutes', async () => {
    const env = { ERROR_ALERT_WEBHOOK_URL: `${mockUrl}/alert`, DEPLOYMENT_ENVIRONMENT: 'staging' as const, NODE_ENV: 'production' as const };
    const before = seen.length;
    const e = { code: 'TypeError', route: '/v1/patients/:id', requestId: 'req-1' };
    alertUnexpected(env, e, { warn: () => undefined });
    alertUnexpected(env, e, { warn: () => undefined });
    await expect.poll(() => seen.slice(before).filter((x) => x.url === '/alert').length).toBe(1);
    expect(JSON.parse(seen.slice(before).find((x) => x.url === '/alert')!.body)).toEqual({ text: '[staging] API error TypeError at /v1/patients/:id (request req-1)', service: 'api', environment: 'staging', code: 'TypeError', route: '/v1/patients/:id', requestId: 'req-1' });
  });

  it('secrets can be read from mounted files (NAME_FILE), never both ways', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dmw-secret-'));
    writeFileSync(join(dir, 'paymob_api_key'), 'file-mounted-api-key-0123\n');
    const env = loadEnv({ ...process.env, PAYMOB_API_KEY: '', PAYMOB_API_KEY_FILE: join(dir, 'paymob_api_key') });
    expect(env.PAYMOB_API_KEY).toBe('file-mounted-api-key-0123');
    expect(() => loadEnv({ ...process.env, PAYMOB_API_KEY: 'x'.repeat(20), PAYMOB_API_KEY_FILE: join(dir, 'paymob_api_key') })).toThrow(/both set/);
  });

  it('state rules: local checks never verify; stale or rotated checks fall back to CONFIGURED', () => {
    const now = new Date().toISOString();
    const old = new Date(Date.now() - 31 * 86_400_000).toISOString();
    const base = { configured: true, disabled: false, configError: false };
    expect(readinessState({ ...base, lastCheck: { kind: 'LOCAL', ok: true, detail: '', checkedAt: now, currentKey: true } })).toBe('CONFIGURED');
    expect(readinessState({ ...base, lastCheck: { kind: 'LOCAL', ok: false, detail: '', checkedAt: now, currentKey: true } })).toBe('ERROR');
    expect(readinessState({ ...base, lastCheck: { kind: 'CONNECTION', ok: true, detail: '', checkedAt: old, currentKey: true } })).toBe('CONFIGURED');
    expect(readinessState({ ...base, lastCheck: { kind: 'TEST_MESSAGE', ok: true, detail: '', checkedAt: now, currentKey: true } })).toBe('VERIFIED');
    expect(readinessState({ ...base, configError: true, lastCheck: null })).toBe('ERROR');
    expect(readinessState({ ...base, configured: false, lastCheck: null })).toBe('NOT_CONFIGURED');
  });
});

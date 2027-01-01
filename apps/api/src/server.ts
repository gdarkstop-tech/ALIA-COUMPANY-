import { randomUUID } from 'node:crypto';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import websocket from '@fastify/websocket';
import Fastify, { type FastifyInstance } from 'fastify';
import { Redis } from 'ioredis';
import { REQUIRED_ACCOUNT_CONSENTS } from '@ghayarly/shared';
import { sql } from 'drizzle-orm';
import { ZodError } from 'zod';
import { createAuth, type Auth } from './auth/auth';
import { registerAuthRoutes } from './auth/routes';
import { webOrigins, type Env } from './config/env';
import { assertRlsEffective, createDb, createPools, type Db, type Pools } from './db/client';
import { createMessaging, type Messaging } from './integrations/messaging';
import { createDeliveryProviders, type DeliveryProviders } from './notifications/providers';
import { Notifier } from './notifications/service';
import { createPaymentGateway, type PaymentGateway } from './integrations/payments';
import { AppError, fromPgError } from './lib/errors';
import { serializeRequest } from './lib/logging';
import { createWindowCounter, globalLimiterOptions, rateLimitPolicy, registerIpCeiling, type RateLimitPolicy, type WindowCounter } from './lib/rate-limits';
import { getPrincipal, inContext, registerPrincipal } from './lib/principal';
import { adminRoutes } from './modules/admin/routes';
import { admissionRoutes, startPaperPurge } from './modules/admission/routes';
import { adminCatalogRoutes } from './modules/catalog/admin';
import { accountRoutes } from './modules/accounts/routes';
import { aiRoutes } from './modules/ai/routes';
import { knowledgeRoutes } from './modules/knowledge/routes';
import { documentRoutes } from './modules/documents/routes';
import { analyticsRoutes } from './modules/analytics/routes';
import { careRoutes } from './modules/care/routes';
import { clinicianRoutes } from './modules/clinician/routes';
import { productKnowledgeRoutes } from './modules/products/routes';
import { adminAiRoutes } from './modules/ai/admin';
import { adminAssistantReplyRoutes } from './modules/ai/replies';
import { complianceRoutes } from './modules/compliance/routes';
import { billingRoutes } from './modules/billing/routes';
import { createStores, type Stores } from './integrations/billing';
import { createAiProviders, type AiProviders } from './integrations/ai';
import { createRealtimeProviders, type RealtimeProviders } from './integrations/ai/realtime';
import { voiceRoutes, type VoiceTiming } from './modules/ai/voice';
import { AI_VOICE_PROTOCOL } from '@ghayarly/shared';
import { dashboardRoutes } from './modules/dashboard/routes';
import { createObjectStore, ObjectStoreError, ObjectStoreUnavailable, type ObjectStore } from './integrations/storage';
import { mediaLinkKey } from './lib/media-links';
import { startWoundMaintenance, woundRoutes } from './modules/wounds/routes';
import { woundStaffRoutes } from './modules/wounds/staff';
import { financeRoutes } from './modules/finance/routes';
import { notificationRoutes, startNotificationWorker } from './notifications/routes';
import { appointmentRoutes, startAppointmentWorker } from './modules/appointments/routes';
import { alertUnexpected } from './lib/error-alert';
import { integrationRoutes, observeIntegrationConfig } from './modules/integrations/routes';
import { orderRoutes, startOrderWorker } from './modules/orders/routes';
import { paymentRoutes } from './modules/payments/routes';
import { devRoutes } from './modules/dev/routes';
import { meRoutes } from './modules/me/routes';
import { patientRoutes } from './modules/patients/routes';
import { providerRoutes } from './modules/providers/routes';
import { promotionRoutes } from './modules/promotions/routes';
import { reviewRoutes } from './modules/reviews/routes';
import { rewardRoutes, startRewards } from './modules/rewards/routes';
import { serviceRoutes } from './modules/services/routes';
import { storeRoutes } from './modules/store/routes';
import { systemRoutes } from './modules/system/routes';

export type Services = {
  env: Env;
  db: Db;
  pools: Pools;
  auth: Auth;
  messaging: Messaging;
  /** E-mail / SMS delivery (ADR 0020). */
  notifier: Notifier;
  payments: PaymentGateway;
  stores: Stores;
  ai: AiProviders;
  /** Realtime voice adapters (only providers with a realtime adapter can be CONFIGURED). */
  realtime: RealtimeProviders;
  /** Encrypted object storage for medical images (ADR 0015). */
  objects: ObjectStore;
  /** Signs short-lived media links. */
  mediaKey: Buffer;
  /** Tests only: shorter voice timers. */
  voiceTiming?: Partial<VoiceTiming>;
  /** Shared fixed-window counters (Redis when configured) for allowances such as daily uploads. */
  counters: WindowCounter;
  rateLimits: RateLimitPolicy;
};

declare module 'fastify' {
  interface FastifyInstance {
    services: Services;
    /** True while background jobs should leave the database alone (BACKGROUND_IDLE_MINUTES, staging only). */
    backgroundResting: () => boolean;
  }
}

/** `overrides` exists for tests only (e.g. a store adapter fed with fixture payloads). */
export async function buildServer(
  env: Env,
  overrides: { stores?: Stores; ai?: Partial<AiProviders>; realtime?: Partial<RealtimeProviders>; voiceTiming?: Partial<VoiceTiming>; objects?: ObjectStore; delivery?: DeliveryProviders } = {},
): Promise<FastifyInstance> {
  const app = Fastify({
    logger:
      env.LOG_LEVEL === 'silent'
        ? false
        : {
            level: env.LOG_LEVEL,
            // Never log credentials, cookies or authorization material.
            // The voice stream ticket travels as a WebSocket subprotocol: never logged either.
            redact: { paths: ['req.headers.authorization', 'req.headers.cookie', 'req.headers["sec-websocket-protocol"]', 'res.headers["set-cookie"]'], remove: true },
            // Single-use document links carry their ticket in the query string: never logged.
            serializers: { req: serializeRequest },
            ...(env.NODE_ENV === 'development' ? { transport: { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname' } } } : {}),
          },
    // Trust exactly TRUST_PROXY_HOPS proxies (counted from the server), never the whole header.
    trustProxy: env.NODE_ENV === 'production' ? (_address: string, hop: number) => hop < env.TRUST_PROXY_HOPS : false,
    genReqId: () => randomUUID(),
    bodyLimit: 1024 * 1024,
  });

  const pools = createPools(env);
  // An idle connection closed by the database (restart, failover, a sleeping free database) is replaced on the
  // next query. Without a listener the 'error' event would end the whole process.
  for (const pool of [pools.appPool, pools.authPool]) pool.on('error', (err) => app.log.warn({ err: err.message }, 'idle database connection lost'));
  await assertRlsEffective(pools.appPool);
  const db = createDb(pools.appPool);
  const messaging = createMessaging(env);
  const notifier = new Notifier(db, overrides.delivery ?? createDeliveryProviders(env, messaging.outbox, (line) => app.log.info(line)), app.log);
  const payments = createPaymentGateway(env);
  const auth = createAuth(env, pools.authPool, notifier);
  const stores = overrides.stores ?? createStores(env);
  const ai: AiProviders = { ...createAiProviders(env), ...overrides.ai };
  const realtime: RealtimeProviders = { ...createRealtimeProviders(env), ...overrides.realtime };
  const objects = overrides.objects ?? createObjectStore(env);
  const redis = env.REDIS_URL && env.NODE_ENV !== 'test' ? new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1, enableOfflineQueue: false, lazyConnect: false }) : null;
  redis?.on('error', (err) => app.log.warn({ err: err.message }, 'redis unavailable — rate-limit counters fall back to this instance'));
  const counters = createWindowCounter(redis);
  const rateLimits = rateLimitPolicy(env);
  app.decorate('services', { env, db, pools, auth, messaging, notifier, payments, stores, ai, realtime, objects, mediaKey: mediaLinkKey(env), voiceTiming: overrides.voiceTiming, counters, rateLimits });

  // Background jobs ask first: on the test link they rest while nobody is using it.
  const idleMs = (env.BACKGROUND_IDLE_MINUTES ?? 0) * 60_000;
  let lastRequestAt = Date.now();
  if (idleMs) app.addHook('onRequest', async () => void (lastRequestAt = Date.now()));
  app.decorate('backgroundResting', () => idleMs > 0 && Date.now() - lastRequestAt > idleMs);

  app.addHook('onClose', async () => {
    await Promise.allSettled([pools.appPool.end(), pools.authPool.end(), redis?.quit()]);
  });

  await app.register(helmet, { contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'same-site' } });
  const origins = webOrigins(env);
  await app.register(cors, {
    origin: (origin, cb) => cb(null, !origin || origins.includes(origin)),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['content-type', 'authorization', 'x-request-id', 'expo-origin', 'cookie'],
    // Browser clients read Retry-After to wait exactly as long as the server asks.
    exposedHeaders: ['retry-after', 'x-retry-after', 'x-ratelimit-limit', 'x-ratelimit-remaining', 'x-ratelimit-reset'],
    maxAge: 600,
  });
  // Rate limits (ADR 0016): the per-IP ceiling runs first, before any session lookup; then the
  // global limiter counts signed-in traffic per account and anonymous traffic per IP.
  registerIpCeiling(app, counters, rateLimits.ipCeilingPerMinute);
  await app.register(rateLimit, {
    global: true,
    ...globalLimiterOptions(rateLimits),
    timeWindow: '1 minute',
    ...(redis ? { redis, nameSpace: 'ghayarly-rl:', skipOnError: true } : {}),
    // Thrown and rendered by the error handler below, which reads `statusCode` and `code`.
    errorResponseBuilder: () => Object.assign(new Error('Too many requests'), { statusCode: 429, code: 'RATE_LIMITED' }),
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError) {
      return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid request', details: error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) } });
    }
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({ error: { code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) } });
    }
    // Photo storage: the cause is logged for operators, never sent to the client.
    if (error instanceof ObjectStoreUnavailable) {
      return reply.status(409).send({ error: { code: 'NOT_CONFIGURED', message: 'Photo storage is not configured' } });
    }
    if (error instanceof ObjectStoreError) {
      request.log.error({ kind: error.kind, cause: (error.cause as Error | undefined)?.name }, 'object storage failure');
      return reply.status(503).send({ error: { code: 'STORAGE_UNAVAILABLE', message: 'Photos are temporarily unavailable. Please try again shortly.' } });
    }
    const mapped = fromPgError(error);
    if (mapped) {
      request.log.info({ code: mapped.code }, 'database rule rejected request');
      return reply.status(mapped.statusCode).send({ error: { code: mapped.code, message: mapped.message, ...(mapped.details ? { details: mapped.details } : {}) } });
    }
    const status = (error as { statusCode?: number }).statusCode;
    if (status && status >= 400 && status < 500) {
      return reply.status(status).send({ error: { code: (error as { code?: string }).code ?? 'BAD_REQUEST', message: (error as Error).message } });
    }
    request.log.error({ err: error }, 'unhandled error');
    alertUnexpected(env, { code: (error as { code?: string }).code ?? (error as Error).name, route: request.routeOptions?.url ?? 'unknown', requestId: request.id }, app.log);
    return reply.status(500).send({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' } });
  });
  app.setNotFoundHandler((_request, reply) => reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Route not found' } }));

  // CSRF defence in depth for cookie-authenticated, state-changing domain requests (on top of
  // SameSite=Lax cookies and CORS). Native clients send no Origin header and are unaffected.
  app.addHook('onRequest', async (request, reply) => {
    if (!request.url.startsWith('/v1/') || ['GET', 'HEAD', 'OPTIONS'].includes(request.method) || !request.headers.cookie) return;
    const origin = request.headers.origin;
    const site = request.headers['sec-fetch-site'];
    if ((origin && !origins.includes(origin)) || site === 'cross-site') {
      return reply.status(403).send({ error: { code: 'INVALID_ORIGIN', message: 'Request origin is not allowed' } });
    }
  });

  registerPrincipal(app);

  // Suspended / blocked accounts: everything is refused except seeing why, appealing, deleting the
  // account and anonymous crash reports. The database removes their roles and permissions too.
  const RESTRICTED_ALLOWED: { method: string; path: RegExp }[] = [
    { method: 'GET', path: /^\/v1\/me$/ },
    { method: 'GET', path: /^\/v1\/me\/account-status$/ },
    { method: 'GET', path: /^\/v1\/me\/appeals$/ },
    { method: 'POST', path: /^\/v1\/me\/appeals$/ },
    { method: 'POST', path: /^\/v1\/me\/account-deletion$/ },
    { method: 'GET', path: /^\/v1\/me\/consents$/ },
    { method: 'GET', path: /^\/v1\/system\// },
    { method: 'POST', path: /^\/v1\/telemetry\// },
  ];
  app.addHook('preHandler', async (request) => {
    if (!request.url.startsWith('/v1/') || request.method === 'OPTIONS') return;
    const principal = await getPrincipal(request);
    if (!principal || principal.account.status === 'ACTIVE') return;
    const path = request.url.split('?')[0]!;
    const method = request.method === 'HEAD' ? 'GET' : request.method;
    if (RESTRICTED_ALLOWED.some((r) => r.method === method && r.path.test(path))) return;
    throw new AppError(403, principal.account.status === 'BLOCKED' ? 'ACCOUNT_BLOCKED' : 'ACCOUNT_SUSPENDED', 'This account is restricted');
  });

  // Terms of Use + Privacy Policy acceptance is enforced here for every state-changing /v1 request,
  // not only by the app's consent screen (deep links, old app builds and other clients). Exempt:
  // answering the consents themselves, account deletion (declining the terms means deleting the
  // account), anonymous crash reports, appeals, and the staff console (staff work under employment
  // terms, not the consumer documents).
  const CONSENT_FREE_WRITES = [/^\/v1\/me\/consents$/, /^\/v1\/me\/account-deletion$/, /^\/v1\/me\/appeals(\/|$)/, /^\/v1\/telemetry\//, /^\/v1\/admin\//];
  app.addHook('preHandler', async (request) => {
    if (!request.url.startsWith('/v1/') || ['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return;
    const path = request.url.split('?')[0]!;
    if (CONSENT_FREE_WRITES.some((r) => r.test(path))) return;
    const principal = await getPrincipal(request);
    if (!principal) return; // the route answers 401 itself
    const checks = sql.join(REQUIRED_ACCOUNT_CONSENTS.map((type) => sql`app.has_current_consent(${type}::app.consent_type)`), sql` and `);
    const res = await inContext(request, principal, (tx) => tx.execute<{ ok: boolean | null }>(sql`select ${checks} as ok`));
    if (!res.rows[0]?.ok) throw new AppError(403, 'CONSENT_REQUIRED', 'Accept the current Terms of Use and Privacy Policy to continue');
  });

  // WebSocket upgrades (voice relay only). Small frames; the ticket subprotocol is never echoed.
  await app.register(websocket, {
    options: { maxPayload: 96 * 1024, handleProtocols: (protocols) => (protocols.has(AI_VOICE_PROTOCOL) ? AI_VOICE_PROTOCOL : false) },
  });

  await registerAuthRoutes(app);
  await app.register(systemRoutes);
  await app.register(meRoutes, { prefix: '/v1' });
  await app.register(accountRoutes, { prefix: '/v1' });
  await app.register(aiRoutes, { prefix: '/v1' });
  await app.register(voiceRoutes, { prefix: '/v1' });
  await app.register(documentRoutes, { prefix: '/v1' });
  await app.register(analyticsRoutes, { prefix: '/v1' });
  await app.register(careRoutes, { prefix: '/v1' });
  await app.register(rewardRoutes, { prefix: '/v1' });
  await app.register(clinicianRoutes, { prefix: '/v1' });
  await app.register(knowledgeRoutes, { prefix: '/v1' });
  await app.register(productKnowledgeRoutes, { prefix: '/v1' });
  await app.register(adminAiRoutes, { prefix: '/v1/admin/ai' });
  await app.register(adminAssistantReplyRoutes, { prefix: '/v1/admin/ai/replies' });
  await app.register(complianceRoutes, { prefix: '/v1' });
  await app.register(billingRoutes);
  await app.register(patientRoutes, { prefix: '/v1' });
  await app.register(providerRoutes, { prefix: '/v1' });
  await app.register(admissionRoutes, { prefix: '/v1' });
  await app.register(serviceRoutes, { prefix: '/v1' });
  await app.register(storeRoutes, { prefix: '/v1' });
  await app.register(dashboardRoutes, { prefix: '/v1' });
  await app.register(woundRoutes, { prefix: '/v1' });
  await app.register(woundStaffRoutes, { prefix: '/v1/admin/wounds' });
  await app.register(financeRoutes, { prefix: '/v1/admin/finance' });
  await app.register(notificationRoutes, { prefix: '/v1' });
  await app.register(appointmentRoutes, { prefix: '/v1' });
  await app.register(reviewRoutes, { prefix: '/v1' });
  await app.register(promotionRoutes, { prefix: '/v1' });
  await app.register(orderRoutes, { prefix: '/v1' });
  await app.register(paymentRoutes, { prefix: '/v1' });
  await app.register(integrationRoutes, { prefix: '/v1' });
  if (env.NODE_ENV !== 'test') startWoundMaintenance(app);
  if (env.NODE_ENV !== 'test') startNotificationWorker(app);
  if (env.NODE_ENV !== 'test') startAppointmentWorker(app);
  if (env.NODE_ENV !== 'test') startOrderWorker(app);
  if (env.NODE_ENV !== 'test') startPaperPurge(app);
  if (env.NODE_ENV !== 'test') startRewards(app);
  // Configuration-change audit (ADR 0024): names and fingerprints only, recorded once the server is ready.
  app.addHook('onReady', async () => {
    try {
      const changed = await observeIntegrationConfig(app);
      if (changed) app.log.info({ changed }, 'integration configuration changes recorded in the audit log');
    } catch (err) {
      app.log.warn({ err }, 'could not record integration configuration state');
    }
  });
  await app.register(adminRoutes, { prefix: '/v1/admin' });
  await app.register(adminCatalogRoutes, { prefix: '/v1/admin/catalog' });
  if (env.DEV_TOOLS_ENABLED && env.NODE_ENV !== 'production') await app.register(devRoutes, { prefix: '/dev' });

  return app;
}

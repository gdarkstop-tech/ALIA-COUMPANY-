import { BRAND_NAME_AR, BRAND_NAME_EN, type SystemStatus } from '@ghayarly/shared';
import type { FastifyInstance } from 'fastify';
import { integrationStatus } from '../../integrations/status';

/** Where e-mail confirmation links land (auth.ts). Static text only: nothing from the request is printed. */
function emailConfirmedPage(ok: boolean): string {
  const [ar, en] = ok
    ? [`تم تأكيد بريدك الإلكتروني. ارجع إلى ${BRAND_NAME_AR} وأكمل.`, `Your e-mail address is confirmed. Go back to ${BRAND_NAME_EN} to continue.`]
    : [`هذا الرابط غير صالح أو انتهت صلاحيته. ارجع إلى ${BRAND_NAME_AR} وسجّل الدخول لإكمال التأكيد.`, `This link is not valid or has expired. Go back to ${BRAND_NAME_EN} and sign in to finish.`];
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${BRAND_NAME_AR}</title></head>
<body style="margin:0;background:#FAF7F2;color:#0F2747;font:18px/1.6 system-ui,sans-serif"><main style="max-width:30rem;margin:18vh auto;padding:0 1.5rem;text-align:center"><h1 style="font-size:1.5rem;font-weight:600">${ar}</h1><p lang="en" dir="ltr">${en}</p></main></body></html>`;
}

export async function systemRoutes(app: FastifyInstance) {
  const { env, pools, notifier, payments, ai, objects } = app.services;

  app.get('/health', { config: { rateLimit: false } }, async () => ({ status: 'ok' }));

  app.get('/ready', { config: { rateLimit: false } }, async (_request, reply) => {
    try {
      await pools.appPool.query('select 1');
      await pools.authPool.query('select 1');
      return { status: 'ready' };
    } catch {
      return reply.status(503).send({ status: 'unavailable' });
    }
  });

  app.get<{ Querystring: { error?: string } }>('/email-confirmed', async (request, reply) =>
    reply.type('text/html; charset=utf-8').header('cache-control', 'no-store').send(emailConfirmedPage(request.query.error === undefined)));

  app.get('/v1/system/status', async (): Promise<SystemStatus> => ({
    environment: env.NODE_ENV,
    demoMode: env.DEMO_MODE,
    integrations: integrationStatus(env, notifier.status, payments, ai, objects),
  }));
}

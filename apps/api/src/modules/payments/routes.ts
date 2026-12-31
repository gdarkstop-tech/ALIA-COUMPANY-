import { randomUUID } from 'node:crypto';
import { testCardBody } from '@ghayarly/shared';
import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { withContext } from '../../db/client';
import { AppError, notFound } from '../../lib/errors';
import { inContext, requirePrincipal } from '../../lib/principal';
import { parse } from '../../lib/validate';
import { applyTransaction, SYSTEM, testCardOn, type PaymentRef } from './service';

/** The test card of the demo (ADR 0036). Not there at all outside DEMO_MODE, or once Paymob is configured. */
export async function paymentRoutes(app: FastifyInstance) {
  app.post('/payments/test-card/:id', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (request) => {
    const principal = await requirePrincipal(request);
    if (!testCardOn(app.services)) throw notFound('Endpoint');
    const { id } = parse(z.object({ id: z.string().uuid() }), request.params);
    const { outcome } = parse(testCardBody, request.body);
    // Row security: people see the payments of their own orders and visits only (staff see all, so ask for the owner too).
    const ref = await inContext(request, principal, async (tx) =>
      (
        await tx.execute<PaymentRef>(sql`select p.id as payment_id, p.order_id, p.appointment_id, p.amount_piasters, p.mode, p.status, p.provider_order_id, p.transaction_id
          from app.payments p left join app.orders o on o.id = p.order_id left join app.appointments a on a.id = p.appointment_id
          where p.id = ${id}::uuid and p.provider = 'DEMO' and coalesce(o.user_id, a.booked_by_user_id) = ${principal.userId}`)
      ).rows[0],
    );
    if (!ref) throw notFound('Payment');
    if (ref.status !== 'PENDING') throw new AppError(409, 'ALREADY_PAID', 'This payment is already closed');
    const approved = outcome === 'APPROVED';
    await withContext(app.services.db, SYSTEM, (tx) =>
      applyTransaction(tx, app.services.notifier, app.services.env, ref, {
        id: `demo-${randomUUID().slice(0, 18)}`,
        providerOrderId: ref.provider_order_id,
        merchantOrderId: null,
        amountPiasters: ref.amount_piasters,
        currency: 'EGP',
        success: approved,
        pending: false,
        isAuth: false,
        isVoided: false,
        isRefunded: false,
        refundedPiasters: 0,
        isSettled: false,
        isLive: false,
        message: approved ? null : 'Test card refused',
      }),
    );
    return { ok: true };
  });
}

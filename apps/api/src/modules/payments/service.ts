import { randomUUID } from 'node:crypto';
import { PAID_STATUSES, type PaymentProvider, type PaymentStatus, type ReconcileResult, type StartPaymentResponse } from '@ghayarly/shared';
import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Env } from '../../config/env';
import { withContext, type Tx } from '../../db/client';
import { IntegrationNotConfiguredError } from '../../integrations/errors';
import { PaymentProviderError, type PaymentGateway, type PaymentMode, type ProviderTransaction } from '../../integrations/payments';
import { AppError } from '../../lib/errors';
import type { Notifier } from '../../notifications/service';
import { notifyBooking } from '../appointments/notify';
import { notifyOrder } from '../orders/notify';

/**
 * Card payments of store orders (ADR 0022) and of visits (ADR 0036). There is no cash anywhere.
 *
 * Paymob takes the money once its keys are in the server's settings. Until then the demo (DEMO_MODE, never production)
 * offers its own test card: one fixed card, no card number is ever typed, every payment is marked TEST, and only demo
 * products or demo visits can be "paid" with it. It goes through the same database functions as a real payment.
 */
export const SYSTEM = { userId: null, demoMode: false };

type Services = Pick<FastifyInstance['services'], 'payments' | 'env'>;

export const testCardOn = ({ payments, env }: Services) => env.DEMO_MODE && payments.status !== 'CONFIGURED';
export const canTakeCards = (s: Services) => s.payments.status === 'CONFIGURED' || testCardOn(s);
export function cardReady(s: Services) {
  if (!canTakeCards(s)) throw new AppError(503, 'PAYMENT_NOT_CONFIGURED', 'Card payment is not available yet');
}

type Opened = { provider: PaymentProvider; mode: PaymentMode; intentionId: string | null; providerOrderId: string };
type Charge = {
  reference: string;
  /** The one line on the payment page. Never says what was bought or what the visit is about. */
  label: string;
  amountPiasters: number;
  payer: { name: string; phone: string; city: string };
  expiresAt: Date;
  /** Records the attempt in the database, which decides whether it may be paid at all. */
  open: (how: Opened) => Promise<string>;
};

/** Raw card data never reaches us: the person pays on Paymob's own page. */
export async function startCardPayment(services: Services, email: string, c: Charge): Promise<StartPaymentResponse> {
  const { payments, env } = services;
  if (testCardOn(services)) {
    const paymentId = await c.open({ provider: 'DEMO', mode: 'TEST', intentionId: null, providerOrderId: `demo-${randomUUID().slice(0, 18)}` });
    return { paymentId, checkoutUrl: null, mode: 'TEST', testCard: true, amountPiasters: c.amountPiasters };
  }
  const [first, ...rest] = c.payer.name.split(/\s+/);
  const base = env.API_PUBLIC_URL.replace(/\/$/, '');
  let intention;
  try {
    intention = await payments.createIntention({
      reference: c.reference,
      amountPiasters: c.amountPiasters,
      items: [{ name: c.label, amountPiasters: c.amountPiasters, quantity: 1 }],
      billing: { firstName: first || 'Customer', lastName: rest.join(' ') || 'NA', phone: c.payer.phone, email: email.endsWith('.invalid') ? 'NA' : email, city: c.payer.city, street: 'NA', country: 'EG' },
      notificationUrl: `${base}/v1/webhooks/paymob`,
      redirectionUrl: `${base}/v1/payments/paymob/return`,
      expirationSeconds: Math.max(60, Math.floor((c.expiresAt.getTime() - Date.now()) / 1000)),
    });
  } catch (e) {
    if (e instanceof IntegrationNotConfiguredError) throw new AppError(503, 'PAYMENT_NOT_CONFIGURED', 'Card payment is not available yet');
    if (e instanceof PaymentProviderError) throw new AppError(502, 'PAYMENT_PROVIDER_UNAVAILABLE', 'The payment provider did not answer. Try again shortly.');
    throw e;
  }
  const paymentId = await c.open({ provider: 'PAYMOB', mode: payments.mode!, intentionId: intention.intentionId, providerOrderId: intention.providerOrderId });
  return { paymentId, checkoutUrl: intention.checkoutUrl, mode: payments.mode!, testCard: false, amountPiasters: c.amountPiasters };
}

// ---------------------------------------------------------------- verified transaction → state
export type PaymentRef = { payment_id: string; order_id: string | null; appointment_id: string | null; amount_piasters: number; mode: PaymentMode; status: PaymentStatus; provider_order_id: string; transaction_id: string | null };

/**
 * Applies a verified transaction. Refuses (and opens an incident) when it does not match what we
 * charged: amount, currency, Paymob order, or test/live mode.
 */
export async function applyTransaction(tx: Tx, notifier: Notifier, env: Env, ref: PaymentRef, t: ProviderTransaction): Promise<'APPLIED' | 'NO_CHANGE' | 'MISMATCH'> {
  const modeMismatch = t.isLive !== null && (t.isLive ? 'LIVE' : 'TEST') !== ref.mode;
  if (t.amountPiasters !== ref.amount_piasters || t.currency !== 'EGP' || t.providerOrderId !== ref.provider_order_id || modeMismatch) {
    await tx.execute(sql`select app.payment_flag_mismatch(${ref.payment_id}::uuid,
      ${`amount ${t.amountPiasters} vs ${ref.amount_piasters}; currency ${t.currency}; mode ${t.isLive === null ? '?' : t.isLive ? 'LIVE' : 'TEST'} vs ${ref.mode}`})`);
    return 'MISMATCH';
  }
  // The payment status before and after comes back from the definer function: the worker
  // (system context) has no read access to orders or visits.
  const { outcome, before, after } = (
    await tx.execute<{ r: { outcome: 'APPLIED' | 'NO_CHANGE'; before: PaymentStatus; after: PaymentStatus } }>(sql`select app.payment_apply(${ref.payment_id}::uuid, ${t.id || null}, ${t.success}, ${t.pending}, ${t.isAuth}, ${t.isVoided},
      ${t.refundedPiasters}, ${t.isSettled}, ${t.message}) as r`)
  ).rows[0]!.r;
  if (after !== before) {
    const paid = (after === 'PAID' || after === 'SETTLED') && !PAID_STATUSES.includes(before);
    if (ref.order_id) {
      if (paid) await notifyOrder(tx, notifier, env, ref.order_id, 'PAID');
      if (after === 'FAILED') await notifyOrder(tx, notifier, env, ref.order_id, 'PAYMENT_FAILED');
    } else if (ref.appointment_id && paid) await notifyBooking(tx, notifier, env, ref.appointment_id, 'PAID');
  }
  return outcome;
}

/** Re-checks open payments with Paymob's transaction inquiry (worker and operations button). */
export async function reconcilePayments(app: FastifyInstance, limit = 50): Promise<ReconcileResult> {
  const { db: database, env, notifier, payments } = app.services;
  const result: ReconcileResult = { checked: 0, applied: 0, unchanged: 0, mismatches: 0, errors: 0, inquiry: payments.canInquire ? 'AVAILABLE' : 'NOT_CONFIGURED' };
  if (!payments.canInquire) return result;
  const refs = await withContext(database, SYSTEM, async (tx) => (await tx.execute<PaymentRef>(sql`select * from app.payments_to_reconcile(${limit})`)).rows);
  for (const ref of refs) {
    result.checked++;
    try {
      const t = ref.transaction_id ? await payments.getTransaction(ref.transaction_id) : await payments.getTransactionByOrder(ref.provider_order_id);
      if (!t) {
        result.unchanged++;
        continue;
      }
      const outcome = await withContext(database, SYSTEM, (tx) => applyTransaction(tx, notifier, env, ref, t));
      if (outcome === 'APPLIED') result.applied++;
      else if (outcome === 'MISMATCH') result.mismatches++;
      else result.unchanged++;
    } catch (e) {
      result.errors++;
      app.log.warn({ err: (e as Error).message, payment: ref.payment_id }, 'payment reconciliation failed');
    }
  }
  return result;
}

// ---------------------------------------------------------------- money back
type RefundOutcome = { success: boolean; reference: string | null; message: string | null };

/** Asks whoever took the money to give it back. The test card never took any. */
export async function refundCard({ payments }: { payments: PaymentGateway }, provider: PaymentProvider, transactionId: string, amountPiasters: number): Promise<RefundOutcome> {
  if (provider === 'DEMO') return { success: true, reference: `demo-refund-${transactionId.slice(-8)}`, message: null };
  try {
    return await payments.refund(transactionId, amountPiasters);
  } catch (e) {
    return { success: false, reference: null, message: e instanceof PaymentProviderError ? e.code : e instanceof IntegrationNotConfiguredError ? 'NOT_CONFIGURED' : 'ERROR' };
  }
}

/** Refunds of paid visits that will not happen. Claimed first, so two servers never send the same one. */
export async function refundVisits(app: FastifyInstance, limit = 20): Promise<number> {
  const { db: database, env, notifier } = app.services;
  const due = await withContext(database, SYSTEM, async (tx) =>
    (await tx.execute<{ refund_id: string; appointment_id: string; provider: PaymentProvider; transaction_id: string; amount_piasters: number }>(sql`select * from app.visit_refunds_claim(${limit})`)).rows);
  for (const f of due) {
    const r = await refundCard(app.services, f.provider, f.transaction_id, f.amount_piasters);
    await withContext(database, SYSTEM, async (tx) => {
      await tx.execute(sql`select app.visit_refund_settle(${f.refund_id}::uuid, ${r.success}, ${r.reference}, ${r.message})`);
      if (r.success) await notifyBooking(tx, notifier, env, f.appointment_id, 'REFUNDED');
    });
  }
  return due.length;
}

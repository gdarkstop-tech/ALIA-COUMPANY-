import { formatEgp } from '@ghayarly/shared';
import { sql } from 'drizzle-orm';
import type { Env } from '../../config/env';
import type { Tx } from '../../db/client';
import { normalizePhone } from '../../notifications/phone';
import type { Notifier } from '../../notifications/service';
import type { Locale } from '../../notifications/templates';

const STATUS_WORD: Record<string, Record<Locale, string>> = {
  SHIPPED: { ar: 'تم الشحن', en: 'shipped' },
  DELIVERED: { ar: 'تم التسليم', en: 'delivered' },
  CANCELLED: { ar: 'أُلغي', en: 'cancelled' },
  PROCESSING: { ar: 'جارٍ التجهيز', en: 'being prepared' },
};

type OrderEventKind = 'PAID' | 'PAYMENT_FAILED' | 'STATUS' | 'REFUNDED';
export async function notifyOrder(tx: Tx, notifier: Notifier, env: Env, orderId: string, kind: OrderEventKind, extra: { status?: string; amountPiasters?: number } = {}) {
  const ctx = (await tx.execute<{ c: { reference: string; total: number; userId: string; email: string | null; phone: string; locale: string } | null }>(sql`select app.order_message_context(${orderId}::uuid) as c`)).rows[0]?.c;
  if (!ctx) return;
  const locale: Locale = ctx.locale === 'en' ? 'en' : 'ar';
  const base = { reference: ctx.reference, total: formatEgp(ctx.total, locale), amount: formatEgp(extra.amountPiasters ?? ctx.total, locale) };
  const purpose = kind === 'PAID' ? 'order.confirmed' : kind === 'PAYMENT_FAILED' ? 'payment.failed' : kind === 'REFUNDED' ? 'payment.refunded' : 'order.status';
  const vars = {
    ...base,
    payment: locale === 'ar' ? 'تم تأكيد الدفع.' : 'Your payment is confirmed.',
    status: extra.status ? (STATUS_WORD[extra.status]?.[locale] ?? extra.status) : '',
  };
  const related = { type: 'order', id: orderId };
  const phone = normalizePhone(ctx.phone, { allowedCountries: env.SMS_ALLOWED_COUNTRIES.split(',') });
  if (phone.ok) await notifier.queue(tx, { channel: 'SMS', to: phone.e164, userId: ctx.userId, purpose, locale, vars, related });
  if (ctx.email) await notifier.queue(tx, { channel: 'EMAIL', to: ctx.email, userId: ctx.userId, purpose, locale, vars, related });
}

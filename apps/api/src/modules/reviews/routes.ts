import {
  moderateReviewBody,
  POSITIVE_RATING_FROM,
  REVIEW_PAGE_SIZE,
  reportReviewBody,
  reviewsQuery,
  submitReviewBody,
  type AdminReview,
  type MyProviderReview,
  type OwnReview,
  type ProviderReview,
  type RatingSummary,
  type ReviewFilter,
  type ReviewPage,
  type ReviewReportReason,
  type ReviewStatus,
} from '@ghayarly/shared';
import { sql, type SQL } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Tx } from '../../db/client';
import { AppError, fromPgError, notFound } from '../../lib/errors';
import { inContext, requirePermission, requirePrincipal, requireApprovedClinician } from '../../lib/principal';
import { sessionKey } from '../../lib/rateLimitKey';
import { parse } from '../../lib/validate';

/**
 * Reviews of clinicians (ADR 0028). The database decides who may write, change, report or hide one
 * (migration 0036); every write is a function there and lands in the audit log.
 */
type ReviewRow = {
  id: string;
  provider_user_id: string;
  author_label: string;
  rating: number;
  comment: string | null;
  status: ReviewStatus;
  report_reason: ReviewReportReason | null;
  reported_at: string | null;
  moderated_at: string | null;
  moderation_note: string | null;
  is_demo: boolean;
  created_at: string;
};
const COLUMNS = sql`r.id, r.provider_user_id, r.author_label, r.rating, r.comment, r.status, r.report_reason, r.reported_at::text, r.moderated_at::text, r.moderation_note, r.is_demo, r.created_at::text`;

const iso = (v: string) => new Date(v).toISOString();
const base = (r: ReviewRow): ProviderReview => ({ id: r.id, authorName: r.author_label, rating: r.rating, comment: r.comment, createdAt: iso(r.created_at), isDemo: r.is_demo });

/** The database refuses with a stable code; a report on a review staff already checked is a conflict. */
async function db<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    const mapped = fromPgError(e);
    if (mapped?.code === 'REVIEW_ALREADY_CHECKED') throw new AppError(409, mapped.code, 'Staff already checked this review');
    throw mapped ?? e;
  }
}

export async function ratingSummary(tx: Tx, providerUserId: string): Promise<RatingSummary> {
  const rows = (await tx.execute<{ rating: number; n: number }>(sql`select rating, count(*)::int as n from app.provider_reviews where provider_user_id = ${providerUserId} and status = 'PUBLISHED' group by rating`)).rows;
  const stars: RatingSummary['stars'] = [0, 0, 0, 0, 0];
  for (const r of rows) stars[r.rating - 1] = r.n;
  const count = stars.reduce((a, b) => a + b, 0);
  const total = stars.reduce((a, n, i) => a + n * (i + 1), 0);
  const positive = stars.reduce((a, n, i) => a + (i + 1 >= POSITIVE_RATING_FROM ? n : 0), 0);
  return { average: count ? Math.round((total / count) * 10) / 10 : null, count, stars, positive, negative: count - positive };
}

async function page<T extends ProviderReview>(tx: Tx, providerUserId: string, filter: ReviewFilter, pageNo: number, map: (r: ReviewRow) => T): Promise<ReviewPage<T>> {
  const only: SQL = filter === 'positive' ? sql`and r.rating >= ${POSITIVE_RATING_FROM}` : filter === 'negative' ? sql`and r.rating < ${POSITIVE_RATING_FROM}` : sql``;
  const rows = (
    await tx.execute<ReviewRow>(sql`
      select ${COLUMNS} from app.provider_reviews r where r.provider_user_id = ${providerUserId} and r.status = 'PUBLISHED' ${only}
      order by r.created_at desc, r.id limit ${REVIEW_PAGE_SIZE + 1} offset ${(pageNo - 1) * REVIEW_PAGE_SIZE}`)
  ).rows;
  return { summary: await ratingSummary(tx, providerUserId), reviews: rows.slice(0, REVIEW_PAGE_SIZE).map(map), page: pageNo, hasMore: rows.length > REVIEW_PAGE_SIZE };
}

export async function reviewRoutes(app: FastifyInstance) {
  const writeLimit = { config: { rateLimit: { max: 20, timeWindow: '1 minute', keyGenerator: sessionKey } } };
  const idParam = z.object({ id: z.string().uuid() });

  /** Reviews on a clinician's public page (approved clinicians only, enforced by RLS too). */
  app.get('/providers/:userId/reviews', async (request): Promise<ReviewPage> => {
    const principal = await requirePrincipal(request);
    const { userId } = parse(z.object({ userId: z.string().min(1).max(64) }), request.params);
    const q = parse(reviewsQuery, request.query);
    return inContext(request, principal, async (tx) => {
      const seen = await tx.execute(sql`select 1 from app.provider_profiles where user_id = ${userId} and verification_status = 'APPROVED'`);
      if (!seen.rows.length) throw notFound('Provider');
      return page(tx, userId, q.filter, q.page, base);
    });
  });

  // ------------------------------------------------------------ the clinician's own reviews
  app.get('/provider/me/reviews', async (request): Promise<ReviewPage<MyProviderReview>> => {
    const principal = await requireApprovedClinician(request);
    const q = parse(reviewsQuery, request.query);
    return inContext(request, principal, (tx) =>
      page(tx, principal.userId, q.filter, q.page, (r) => ({
        ...base(r),
        report: r.report_reason && r.reported_at ? { reason: r.report_reason, at: iso(r.reported_at), state: r.moderated_at ? ('KEPT' as const) : ('WAITING' as const) } : null,
        canReport: !r.report_reason && !r.moderated_at,
      })),
    );
  });

  app.post('/provider/me/reviews/:id/report', writeLimit, async (request) => {
    const principal = await requireApprovedClinician(request);
    const { id } = parse(idParam, request.params);
    const { reason } = parse(reportReviewBody, request.body);
    await db(() => inContext(request, principal, (tx) => tx.execute(sql`select app.review_report(${id}::uuid, ${reason}::app.review_report_reason)`)));
    return { ok: true as const };
  });

  // ------------------------------------------------------------ the patient's review of a visit
  app.put('/appointments/:id/review', writeLimit, async (request): Promise<OwnReview> => {
    const principal = await requirePrincipal(request);
    const { id } = parse(idParam, request.params);
    const body = parse(submitReviewBody, request.body);
    return db(() =>
      inContext(request, principal, async (tx) => {
        await tx.execute(sql`select app.review_submit(${id}::uuid, ${body.rating}, ${body.comment ?? null})`);
        const r = (await tx.execute<{ rating: number; comment: string | null; status: ReviewStatus; created_at: string }>(sql`select rating, comment, status, created_at::text from app.my_review(${id}::uuid)`)).rows[0]!;
        return { rating: r.rating, comment: r.comment, status: r.status, createdAt: iso(r.created_at) };
      }),
    );
  });

  app.delete('/appointments/:id/review', writeLimit, async (request) => {
    const principal = await requirePrincipal(request);
    const { id } = parse(idParam, request.params);
    const removed = await db(() => inContext(request, principal, async (tx) => (await tx.execute<{ ok: boolean }>(sql`select app.review_delete(${id}::uuid) as ok`)).rows[0]!.ok));
    if (!removed) throw notFound('Review');
    return { ok: true as const };
  });

  // ------------------------------------------------------------ operations staff
  app.get('/admin/ops/reviews', async (request): Promise<{ waiting: number; reviews: AdminReview[] }> => {
    const principal = await requirePermission(request, 'ops.read');
    const { show } = parse(z.object({ show: z.enum(['reported', 'hidden', 'all']).default('reported') }), request.query);
    return inContext(request, principal, async (tx) => {
      const where = show === 'reported' ? sql`r.reported_at is not null and r.moderated_at is null` : show === 'hidden' ? sql`r.status = 'HIDDEN'` : sql`true`;
      const rows = (
        await tx.execute<ReviewRow & { display_name_ar: string; display_name_en: string }>(sql`
          select ${COLUMNS}, p.display_name_ar, p.display_name_en from app.provider_reviews r join app.provider_profiles p on p.user_id = r.provider_user_id
          where ${where} order by coalesce(r.reported_at, r.created_at) desc, r.id limit 100`)
      ).rows;
      const waiting = (await tx.execute<{ n: number }>(sql`select count(*)::int as n from app.provider_reviews where reported_at is not null and moderated_at is null`)).rows[0]!.n;
      return {
        waiting,
        reviews: rows.map((r) => ({
          ...base(r),
          providerUserId: r.provider_user_id,
          providerNameAr: r.display_name_ar,
          providerNameEn: r.display_name_en,
          status: r.status,
          report: r.report_reason && r.reported_at ? { reason: r.report_reason, at: iso(r.reported_at) } : null,
          moderatedAt: r.moderated_at ? iso(r.moderated_at) : null,
          moderationNote: r.moderation_note,
        })),
      };
    });
  });

  /** Hides an unacceptable review, or keeps it. A low rating is not a reason to hide one. */
  app.post('/admin/ops/reviews/:id/moderate', writeLimit, async (request) => {
    const principal = await requirePermission(request, 'ops.manage');
    const { id } = parse(idParam, request.params);
    const body = parse(moderateReviewBody, request.body);
    await db(() => inContext(request, principal, (tx) => tx.execute(sql`select app.review_moderate(${id}::uuid, ${body.hide}, ${body.note ?? null})`)));
    return { ok: true as const };
  });
}

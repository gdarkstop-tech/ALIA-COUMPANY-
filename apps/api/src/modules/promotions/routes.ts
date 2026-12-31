import {
  promotionBody,
  promotionPatchBody,
  PROMOTIONS_SHOWN,
  promotionsQuery,
  type AdminPromotion,
  type Promotion,
  type PromotionKind,
  type PromotionPage,
  type PromotionPlacement,
  type PromotionState,
  type PromotionTargets,
} from '@ghayarly/shared';
import { sql, type SQL } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Tx } from '../../db/client';
import { audit } from '../../lib/audit';
import { fromPgError, notFound } from '../../lib/errors';
import { inContext, requireAnyPermission, requirePermission, requirePrincipal } from '../../lib/principal';
import { parse } from '../../lib/validate';

/**
 * Ads (ADR 0030, migration 0037). The database decides which ads are live, for whom they are readable and when an
 * approval is lost. The viewer is never looked at to choose one.
 */
type Row = {
  id: string;
  placement: PromotionPlacement;
  kind: PromotionKind;
  page: PromotionPage | null;
  title_ar: string | null;
  title_en: string | null;
  body_ar: string;
  body_en: string;
  priority: number;
  starts_at: string;
  ends_at: string | null;
  active: boolean;
  approved_at: string | null;
  is_demo: boolean;
  provider_user_id: string | null;
  product_id: string | null;
  provider_type: 'DOCTOR' | 'NURSE' | null;
  provider_ar: string | null;
  provider_en: string | null;
  photo_id: string | null;
  slug: string | null;
  product_ar: string | null;
  product_en: string | null;
  image_id: string | null; product_price: number | null;
  target_ok: boolean;
};

const ACCEPTING = sql`('ACCEPTING_NEW_PATIENTS', 'AVAILABLE_NOW', 'AVAILABLE_TODAY', 'LIMITED_AVAILABILITY', 'SCHEDULED_ONLY')`;
/** Same rule as the policy promotions_live, so staff can see why an ad is not shown. */
const TARGET_OK = sql`(m.kind = 'PAGE'
  or (m.kind = 'PROVIDER' and p.verification_status = 'APPROVED' and not p.temporarily_unavailable and p.availability_status in ${ACCEPTING})
  or (m.kind = 'PRODUCT' and app.product_visible(m.product_id)))`;

async function load(tx: Tx, where: SQL, order: SQL, limit: number): Promise<Row[]> {
  return (
    await tx.execute<Row>(sql`
      select m.id, m.placement, m.kind, m.page, m.title_ar, m.title_en, m.body_ar, m.body_en, m.priority, m.starts_at::text, m.ends_at::text, m.active, m.approved_at::text, m.is_demo,
             m.provider_user_id, m.product_id, p.provider_type, p.display_name_ar as provider_ar, p.display_name_en as provider_en, ph.id as photo_id,
             g.slug, g.name_ar as product_ar, g.name_en as product_en, i.id as image_id, v.price as product_price, coalesce(${TARGET_OK}, false) as target_ok
      from app.promotions m
      left join app.provider_profiles p on p.user_id = m.provider_user_id
      left join app.profile_photos ph on ph.user_id = p.user_id
      left join app.products g on g.id = m.product_id
      left join lateral (select x.id from app.product_images x where x.product_id = g.id order by x.sort_order, x.created_at limit 1) i on true
      left join lateral (select min(y.price_piasters) as price from app.product_variants y where y.product_id = g.id and y.active and y.stock_status <> 'OUT_OF_STOCK') v on true
      where ${where} order by ${order} limit ${limit}`)
  ).rows;
}

const toPromotion = (r: Row): Promotion => ({
  id: r.id,
  kind: r.kind,
  titleAr: r.title_ar ?? r.provider_ar ?? r.product_ar ?? '',
  titleEn: r.title_en ?? r.provider_en ?? r.product_en ?? '',
  bodyAr: r.body_ar,
  bodyEn: r.body_en,
  provider: r.provider_user_id && r.provider_ar ? { userId: r.provider_user_id, displayNameAr: r.provider_ar, displayNameEn: r.provider_en!, photoId: r.photo_id, providerType: r.provider_type! } : null,
  product: r.slug ? { slug: r.slug, nameAr: r.product_ar!, nameEn: r.product_en!, imageId: r.image_id, fromPricePiasters: r.product_price } : null,
  page: r.page,
  isDemo: r.is_demo,
});

const iso = (v: string | null) => (v ? new Date(v).toISOString() : null);

function state(r: Row): PromotionState {
  const now = Date.now();
  if (r.ends_at && Date.parse(r.ends_at) <= now) return 'ENDED';
  if (!r.approved_at) return 'WAITING_APPROVAL';
  if (!r.active) return 'PAUSED';
  if (Date.parse(r.starts_at) > now) return 'SCHEDULED';
  return r.target_ok ? 'LIVE' : 'TARGET_UNAVAILABLE';
}

const toAdmin = (r: Row): AdminPromotion => ({
  ...toPromotion(r),
  placement: r.placement,
  target: r.provider_user_id ?? r.product_id ?? r.page ?? '',
  ownTitle: r.title_ar !== null,
  priority: r.priority,
  startsAt: iso(r.starts_at)!,
  endsAt: iso(r.ends_at),
  active: r.active,
  approvedAt: iso(r.approved_at),
  state: state(r),
});

const idParam = z.object({ id: z.string().uuid() });
const target = (kind: PromotionKind, value: string) => ({
  kind: sql`${kind}::app.promotion_kind`,
  provider_user_id: kind === 'PROVIDER' ? sql`${value}` : sql`null`,
  product_id: kind === 'PRODUCT' ? sql`${value}::uuid` : sql`null`,
  page: kind === 'PAGE' ? sql`${value}::app.promotion_page` : sql`null`,
});

async function db<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    throw fromPgError(e) ?? e;
  }
}

export async function promotionRoutes(app: FastifyInstance) {
  /** Ads of one place. Equal priorities take turns from day to day, the same for every viewer. */
  app.get('/promotions', async (request): Promise<Promotion[]> => {
    const principal = await requirePrincipal(request);
    const { placement } = parse(promotionsQuery, request.query);
    return inContext(request, principal, async (tx) => {
      // Staff may read every ad, so what is live is asked for here as well as in the policy.
      const live = sql`m.placement = ${placement}::app.promotion_placement and m.active and m.approved_at is not null and m.starts_at <= now() and (m.ends_at is null or m.ends_at > now())
        and app.catalog_visible(m.is_demo) and coalesce(${TARGET_OK}, false)`;
      const rows = await load(tx, live, sql`m.priority desc, md5(m.id::text || (now() at time zone 'Africa/Cairo')::date::text)`, PROMOTIONS_SHOWN);
      return rows.map(toPromotion);
    });
  });

  // ------------------------------------------------------------ staff
  app.get('/admin/promotions', async (request): Promise<AdminPromotion[]> => {
    const principal = await requireAnyPermission(request, 'ads.manage', 'catalog.content.approve');
    return inContext(request, principal, async (tx) => (await load(tx, sql`true`, sql`m.created_at desc, m.id`, 200)).map(toAdmin));
  });

  /** Verified clinicians and products on sale, to choose from. */
  app.get('/admin/promotions/targets', async (request): Promise<PromotionTargets> => {
    const principal = await requirePermission(request, 'ads.manage');
    return inContext(request, principal, async (tx) => {
      const providers = (
        await tx.execute<{ user_id: string; provider_type: 'DOCTOR' | 'NURSE'; ar: string; en: string }>(sql`
          select user_id, provider_type, display_name_ar as ar, display_name_en as en from app.provider_profiles
          where verification_status = 'APPROVED' and app.provider_bookable(user_id) order by display_name_ar limit 500`)
      ).rows;
      const products = (await tx.execute<{ id: string; slug: string; ar: string; en: string }>(sql`select id, slug, name_ar as ar, name_en as en from app.products where app.product_visible(id) order by sort_order, slug limit 500`)).rows;
      return {
        providers: providers.map((p) => ({ userId: p.user_id, displayNameAr: p.ar, displayNameEn: p.en, photoId: null, providerType: p.provider_type })),
        products: products.map((p) => ({ id: p.id, slug: p.slug, nameAr: p.ar, nameEn: p.en, imageId: null, fromPricePiasters: null })),
      };
    });
  });

  app.post('/admin/promotions', async (request, reply) => {
    const principal = await requirePermission(request, 'ads.manage');
    const b = parse(promotionBody, request.body);
    const to = target(b.kind, b.target);
    const row = await db(() =>
      inContext(request, principal, async (tx) => {
        const { id } = (
          await tx.execute<{ id: string }>(sql`
            insert into app.promotions (placement, kind, provider_user_id, product_id, page, title_ar, title_en, body_ar, body_en, priority, starts_at, ends_at, active, created_by_user_id)
            values (${b.placement}::app.promotion_placement, ${to.kind}, ${to.provider_user_id}, ${to.product_id}, ${to.page}, ${b.titleAr}, ${b.titleEn}, ${b.bodyAr}, ${b.bodyEn}, ${b.priority},
                    coalesce(${b.startsAt ?? null}::timestamptz, now()), ${b.endsAt}::timestamptz, ${b.active}, ${principal.userId}) returning id`)
        ).rows[0]!;
        await audit(tx, { actorUserId: principal.userId, action: 'promotion.created', entityType: 'promotion', entityId: id, requestId: request.id, metadata: { placement: b.placement, kind: b.kind, target: b.target, active: b.active } });
        return (await load(tx, sql`m.id = ${id}::uuid`, sql`1`, 1))[0]!;
      }),
    );
    return reply.status(201).send(toAdmin(row));
  });

  app.patch('/admin/promotions/:id', async (request): Promise<AdminPromotion> => {
    const principal = await requirePermission(request, 'ads.manage');
    const { id } = parse(idParam, request.params);
    const b = parse(promotionPatchBody, request.body);
    const set: SQL[] = [];
    if (b.placement) set.push(sql`placement = ${b.placement}::app.promotion_placement`);
    if (b.kind && b.target) {
      const to = target(b.kind, b.target);
      set.push(sql`kind = ${to.kind}`, sql`provider_user_id = ${to.provider_user_id}`, sql`product_id = ${to.product_id}`, sql`page = ${to.page}`);
    }
    if (b.titleAr !== undefined) set.push(sql`title_ar = ${b.titleAr}`, sql`title_en = ${b.titleEn ?? null}`);
    if (b.bodyAr !== undefined) set.push(sql`body_ar = ${b.bodyAr}`);
    if (b.bodyEn !== undefined) set.push(sql`body_en = ${b.bodyEn}`);
    if (b.priority !== undefined) set.push(sql`priority = ${b.priority}`);
    if (b.startsAt !== undefined) set.push(sql`starts_at = ${b.startsAt}::timestamptz`);
    if (b.endsAt !== undefined) set.push(sql`ends_at = ${b.endsAt}::timestamptz`);
    if (b.active !== undefined) set.push(sql`active = ${b.active}`);
    const row = await db(() =>
      inContext(request, principal, async (tx) => {
        if (set.length) {
          const changed = await tx.execute(sql`update app.promotions set ${sql.join(set, sql`, `)} where id = ${id}::uuid returning id`);
          if (!changed.rows.length) return undefined;
          await audit(tx, { actorUserId: principal.userId, action: 'promotion.updated', entityType: 'promotion', entityId: id, requestId: request.id, metadata: b });
        }
        return (await load(tx, sql`m.id = ${id}::uuid`, sql`1`, 1))[0];
      }),
    );
    if (!row) throw notFound('Ad');
    return toAdmin(row);
  });

  app.post('/admin/promotions/:id/approve', async (request): Promise<AdminPromotion> => {
    const principal = await requirePermission(request, 'catalog.content.approve');
    const { id } = parse(idParam, request.params);
    return db(() =>
      inContext(request, principal, async (tx) => {
        await tx.execute(sql`select app.promotion_approve(${id}::uuid)`);
        return toAdmin((await load(tx, sql`m.id = ${id}::uuid`, sql`1`, 1))[0]!);
      }),
    );
  });

  app.delete('/admin/promotions/:id', async (request) => {
    const principal = await requirePermission(request, 'ads.manage');
    const { id } = parse(idParam, request.params);
    const gone = await inContext(request, principal, async (tx) => {
      const r = await tx.execute(sql`delete from app.promotions where id = ${id}::uuid returning id`);
      if (r.rows.length) await audit(tx, { actorUserId: principal.userId, action: 'promotion.deleted', entityType: 'promotion', entityId: id, requestId: request.id, metadata: {} });
      return r.rows.length > 0;
    });
    if (!gone) throw notFound('Ad');
    return { ok: true as const };
  });
}

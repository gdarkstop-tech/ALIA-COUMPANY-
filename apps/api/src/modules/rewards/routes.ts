import {
  achievementPatchBody,
  REWARD_LADDERS,
  rewardSettingsBody,
  rewardStepsBody,
  withdrawTitleBody,
  type AchievementAdmin,
  type ClinicianBadge,
  type MemberKind,
  type MonthTitle,
  type RewardMetric,
  type Rewards,
  type RewardsAdmin,
} from '@ghayarly/shared';
import { sql, type SQL } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { withContext, type Tx } from '../../db/client';
import { fromPgError } from '../../lib/errors';
import { inContext, requirePermission, requirePrincipal } from '../../lib/principal';
import { parse } from '../../lib/validate';

/**
 * Achievements, gifts, the nurse's bonus and the titles of the month (ADR 0042). Everything is counted and given by functions
 * in the database (migration 0051): this module reads them out, and passes the owner's figures on.
 */
const iso = (v: string) => new Date(v).toISOString();
const num = (v: string | number | null) => (v === null ? null : Number(v));
const rows = async <T extends Record<string, unknown>>(tx: Tx, q: SQL): Promise<T[]> => (await tx.execute<T>(q)).rows as T[];
type BadgeRow = { code: string; metric: RewardMetric; threshold: number; name_ar: string; name_en: string };
const badge = (b: BadgeRow): ClinicianBadge => ({ code: b.code, metric: b.metric, threshold: b.threshold, nameAr: b.name_ar, nameEn: b.name_en });

export const clinicianBadges = async (tx: Tx, userId: string): Promise<ClinicianBadge[]> => (await rows<BadgeRow>(tx, sql`select * from app.clinician_badges(${userId})`)).map(badge);

async function myRewards(tx: Tx): Promise<Rewards> {
  const kind = (await rows<{ kind: MemberKind }>(tx, sql`select kind::text from app.membership()`))[0]!.kind;
  // First: it writes down what was reached since the last look, gifts included.
  const achievements = await rows<BadgeRow & { gift_percent: number | null; value: number; earned_at: string | null; seen: boolean }>(tx, sql`select code, metric, threshold, name_ar, name_en, gift_percent, value, earned_at::text, seen from app.my_achievements()`);
  const gifts = await rows<{ id: string; name_ar: string; name_en: string; percent: number; ends_at: string }>(tx, sql`select id, name_ar, name_en, percent, ends_at::text from app.my_gifts()`);
  const together = await rows<{ user_id: string; name_ar: string; name_en: string; photo_id: string | null; kind: 'DOCTOR' | 'NURSE'; visits: number; off_now: number; next_after: number | null; next_off: number | null }>(tx, sql`select * from app.my_together()`);
  const steps = await rows<{ month: string; done: number; visits: number; bonus_piasters: number; given: boolean }>(tx, sql`select month::text, done, visits, bonus_piasters, given from app.my_nurse_bonus()`);
  const month = (await rows<{ month: string; reviews: number; average: string | null; need_reviews: number; need_average: string }>(tx, sql`select month::text, reviews, round(average, 1)::text as average, need_reviews, need_average::text from app.my_month()`))[0];
  return {
    kind,
    achievements: achievements.map((a) => ({ ...badge(a), giftPercent: a.gift_percent, value: a.value, earnedAt: a.earned_at && iso(a.earned_at), isNew: a.earned_at !== null && !a.seen })),
    gifts: gifts.map((g) => ({ id: g.id, nameAr: g.name_ar, nameEn: g.name_en, percent: g.percent, endsAt: iso(g.ends_at) })),
    together: together.map((c) => ({ userId: c.user_id, nameAr: c.name_ar, nameEn: c.name_en, photoId: c.photo_id, type: c.kind, visits: c.visits, feeOffPercent: c.off_now, next: c.next_after === null ? null : { afterVisits: c.next_after, feeOffPercent: c.next_off! } })),
    bonus: steps[0] ? { month: steps[0].month, done: steps[0].done, steps: steps.map((s) => ({ visits: s.visits, bonusPiasters: s.bonus_piasters, given: s.given })) } : null,
    month: month ? { month: month.month, reviews: month.reviews, average: num(month.average), needReviews: month.need_reviews, needAverage: Number(month.need_average) } : null,
  };
}

async function adminView(tx: Tx): Promise<RewardsAdmin> {
  const flags = (await rows<{ program: boolean; bonus: boolean; titles: boolean }>(tx, sql`select app.flag_on('rewards.program') as program, app.flag_on('rewards.nurse_bonus') as bonus, app.flag_on('rewards.month_titles') as titles`))[0]!;
  const s = (await rows<{ gift_days: number; title_min_reviews: number; title_min_average: string }>(tx, sql`select gift_days, title_min_reviews, title_min_average::text from app.reward_settings`))[0]!;
  const list = await rows<BadgeRow & { audience: MemberKind; gift_percent: number | null; active: boolean; earned: number }>(tx, sql`
    select a.code, a.audience::text, a.metric, a.threshold, a.name_ar, a.name_en, a.gift_percent, a.active, (select count(*)::int from app.achievements_earned e where e.code = a.code) as earned from app.achievements a order by a.audience, a.sort`);
  const together = await rows<{ visits: number; value: number }>(tx, sql`select after_visits as visits, fee_off_percent as value from app.together_steps order by 1`);
  const bonus = await rows<{ visits: number; value: number }>(tx, sql`select visits, bonus_piasters as value from app.nurse_bonus_steps order by 1`);
  const money = await rows<{ month: string; visits: number; fees_piasters: string; fee_off_piasters: string; bonus_piasters: string; gifts_piasters: string }>(tx, sql`
    select month::text, visits, fees_piasters::text, fee_off_piasters::text, bonus_piasters::text, gifts_piasters::text from app.rewards_money(3)`);
  const titles = await rows<{ month: string; kind: 'DOCTOR' | 'NURSE'; name_ar: string | null; name_en: string | null; reviews: number; average: string | null; withdrawn_reason: string | null }>(tx, sql`
    select distinct on (t.month, t.kind) t.month::text, t.kind::text, p.display_name_ar as name_ar, p.display_name_en as name_en, t.reviews, t.average::text, t.withdrawn_reason
    from app.month_titles t left join app.provider_profiles p on p.user_id = t.provider_user_id where not t.test_data or app.demo_visible()
    order by t.month desc, t.kind, (p.user_id is null), t.test_data desc limit 24`);
  return {
    flags: { program: flags.program, nurseBonus: flags.bonus, monthTitles: flags.titles },
    settings: { giftDays: s.gift_days, titleMinReviews: s.title_min_reviews, titleMinAverage: Number(s.title_min_average) },
    achievements: list.map((a): AchievementAdmin => ({ ...badge(a), audience: a.audience, giftPercent: a.gift_percent, active: a.active, earned: a.earned })),
    together,
    nurseBonus: bonus,
    money: money.map((m) => ({ month: m.month, visits: m.visits, feesPiasters: Number(m.fees_piasters), feeOffPiasters: Number(m.fee_off_piasters), bonusPiasters: Number(m.bonus_piasters), giftsPiasters: Number(m.gifts_piasters) })),
    titles: titles.map((t) => ({ month: t.month, kind: t.kind, nameAr: t.name_ar, nameEn: t.name_en, reviews: t.reviews, average: num(t.average), withdrawnReason: t.withdrawn_reason })),
  };
}

export async function rewardRoutes(app: FastifyInstance) {
  app.get('/me/rewards', async (request): Promise<Rewards> => inContext(request, await requirePrincipal(request), myRewards));

  app.post('/me/rewards/seen', async (request) => {
    await inContext(request, await requirePrincipal(request), (tx) => tx.execute(sql`select app.achievements_seen()`));
    return { ok: true as const };
  });

  /** Doctor and nurse of the month that has just ended; empty while the titles are off or nobody reached them. */
  app.get('/rewards/month-titles', async (request): Promise<MonthTitle[]> => {
    const list = await inContext(request, await requirePrincipal(request), (tx) =>
      rows<{ month: string; kind: 'DOCTOR' | 'NURSE'; user_id: string; name_ar: string; name_en: string; photo_id: string | null; specialty: string | null; gender: 'FEMALE' | 'MALE'; reviews: number; average: string }>(tx, sql`
        select m.month::text, m.kind::text, m.user_id, m.name_ar, m.name_en, m.photo_id, m.specialty, p.gender::text, m.reviews, round(m.average, 1)::text as average
        from app.month_titles_now() m join app.provider_profiles p on p.user_id = m.user_id`),
    );
    return list.map((t) => ({ month: t.month, type: t.kind, userId: t.user_id, nameAr: t.name_ar, nameEn: t.name_en, photoId: t.photo_id, specialty: t.specialty, gender: t.gender, reviews: t.reviews, average: Number(t.average) }));
  });

  // ------------------------------------------------------------ the owner's figures (finance staff)
  app.get('/admin/rewards', async (request): Promise<RewardsAdmin> => inContext(request, await requirePermission(request, 'finance.read'), adminView));

  /** Every change is a function in the database that checks the permission again and writes the audit log. */
  const change = async (request: Parameters<typeof requirePermission>[0], q: SQL): Promise<RewardsAdmin> => {
    const principal = await requirePermission(request, 'finance.manage');
    try {
      return await inContext(request, principal, async (tx) => {
        await tx.execute(q);
        return adminView(tx);
      });
    } catch (e) {
      throw fromPgError(e) ?? e;
    }
  };
  app.put('/admin/rewards/achievements/:code', async (request) => {
    const { code } = parse(z.object({ code: z.string().regex(/^[A-Z][A-Z0-9_]{2,39}$/) }), request.params);
    const b = parse(achievementPatchBody, request.body);
    return change(request, sql`select app.achievement_set(${code}, ${b.threshold}, ${b.giftPercent}::int, ${b.active})`);
  });
  app.put('/admin/rewards/steps/:ladder', async (request) => {
    const { ladder } = parse(z.object({ ladder: z.enum(REWARD_LADDERS) }), request.params);
    const { steps } = parse(rewardStepsBody, request.body);
    return change(request, sql`select app.reward_steps_set(${ladder}, ${JSON.stringify(steps.map((s) => [s.visits, s.value]))}::jsonb)`);
  });
  app.put('/admin/rewards/settings', async (request) => {
    const b = parse(rewardSettingsBody, request.body);
    return change(request, sql`select app.reward_settings_set(${b.giftDays}, ${b.titleMinReviews}, ${b.titleMinAverage}::numeric)`);
  });
  app.post('/admin/rewards/titles/withdraw', async (request) => {
    const b = parse(withdrawTitleBody, request.body);
    return change(request, sql`select app.month_title_withdraw(${b.month}::date, ${b.kind}::app.provider_type, ${b.reason})`);
  });
}

/** Titles, bonuses and badges for those who have not opened the app since. */
export const runRewards = (app: FastifyInstance) => withContext(app.services.db, { userId: null, demoMode: app.services.env.DEMO_MODE }, (tx) => tx.execute(sql`select app.rewards_round()`));

export function startRewards(app: FastifyInstance) {
  let last = 0;
  const timer = setInterval(() => {
    if (app.backgroundResting() || Date.now() - last < 3_600_000) return;
    last = Date.now();
    runRewards(app).catch((err) => app.log.warn({ err: (err as Error).message }, 'rewards round failed'));
  }, 2 * 60_000);
  timer.unref();
  app.addHook('onClose', async () => clearInterval(timer));
}

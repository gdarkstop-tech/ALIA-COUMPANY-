import { z } from 'zod';
import type { MemberKind } from './care';
import type { PROVIDER_TYPES } from './enums';

// Staying inside the app is worth something (ADR 0042). The database counts and gives; nothing here decides.
export type RewardMetric =
  | 'visits' | 'same_clinician' | 'orders' | 'family' | 'reviews_written' | 'photo_days' | 'reading_days' | 'reminders' | 'healed' | 'visit_months'
  | 'returning' | 'on_time' | 'fast_answers' | 'same_day' | 'reviews' | 'good_reviews' | 'month_titles' | 'busy_months' | 'months';
/** Health records and reviews earn a badge, never a gift. The database refuses it too. */
export const METRICS_WITHOUT_GIFT: readonly RewardMetric[] = ['photo_days', 'reading_days', 'reminders', 'healed', 'reviews_written', 'reviews', 'good_reviews'];

type BadgeBase = { code: string; metric: RewardMetric; threshold: number; nameAr: string; nameEn: string };
/** On a clinician's page: only what was earned. */
export type ClinicianBadge = BadgeBase;
export type Achievement = BadgeBase & {
  /** What the owner chose to give: today that can only be a store discount, used once. Null, as it starts: a badge. */
  giftPercent: number | null;
  value: number;
  earnedAt: string | null;
  /** Earned and not looked at yet. */
  isNew: boolean;
};
export type RewardGift = { id: string; nameAr: string; nameEn: string; percent: number; endsAt: string };
type Person = { userId: string; nameAr: string; nameEn: string; photoId: string | null; type: (typeof PROVIDER_TYPES)[number] };
/** Visits done with one clinician in the last year, and what they take off the app's fee. */
export type Together = Person & { visits: number; feeOffPercent: number; next: { afterVisits: number; feeOffPercent: number } | null };
export type NurseBonus = { month: string; done: number; steps: { visits: number; bonusPiasters: number; given: boolean }[] };
export type MonthProgress = { month: string; reviews: number; average: number | null; needReviews: number; needAverage: number };
export type Rewards = {
  kind: MemberKind;
  achievements: Achievement[];
  gifts: RewardGift[];
  together: Together[];
  /** Nurses only, while the bonus is on. */
  bonus: NurseBonus | null;
  /** Clinicians only, while the titles are on. */
  month: MonthProgress | null;
};
/** Doctor or nurse of the month that has just ended. `month` is its first day. */
export type MonthTitle = Person & { month: string; gender: 'FEMALE' | 'MALE'; specialty: string | null; reviews: number; average: number };

// ---------------------------------------------------------------- the owner's figures
export type AchievementAdmin = BadgeBase & { audience: MemberKind; giftPercent: number | null; active: boolean; earned: number };
export type RewardsAdmin = {
  flags: { program: boolean; nurseBonus: boolean; monthTitles: boolean };
  settings: { giftDays: number; titleMinReviews: number; titleMinAverage: number };
  achievements: AchievementAdmin[];
  together: { visits: number; value: number }[];
  nurseBonus: { visits: number; value: number }[];
  money: { month: string; visits: number; feesPiasters: number; feeOffPiasters: number; bonusPiasters: number; giftsPiasters: number }[];
  titles: { month: string; kind: (typeof PROVIDER_TYPES)[number]; nameAr: string | null; nameEn: string | null; reviews: number; average: number | null; withdrawnReason: string | null }[];
};
export const achievementPatchBody = z.object({ threshold: z.number().int().min(1).max(10_000), giftPercent: z.number().int().min(1).max(50).nullable(), active: z.boolean() }).strict();
export const REWARD_LADDERS = ['together', 'nurse_bonus'] as const;
/** `value`: percent off the fee, or piasters. */
export const rewardStepsBody = z.object({ steps: z.array(z.object({ visits: z.number().int().min(1).max(500), value: z.number().int().min(1).max(1_000_000) }).strict()).max(6) }).strict();
export const rewardSettingsBody = z.object({ giftDays: z.number().int().min(7).max(365), titleMinReviews: z.number().int().min(3).max(200), titleMinAverage: z.number().min(3).max(5) }).strict();
export const withdrawTitleBody = z.object({ month: z.string().regex(/^\d{4}-\d{2}-01$/), kind: z.enum(['DOCTOR', 'NURSE']), reason: z.string().trim().min(3).max(300) }).strict();
export type AchievementPatchBody = z.input<typeof achievementPatchBody>;
export type RewardStepsBody = z.input<typeof rewardStepsBody>;
export type RewardSettingsBody = z.input<typeof rewardSettingsBody>;
export type WithdrawTitleBody = z.input<typeof withdrawTitleBody>;

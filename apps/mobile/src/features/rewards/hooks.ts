import type { TranslationKey } from '@ghayarly/i18n';
import type { Achievement, ClinicianBadge, MonthTitle, RewardMetric } from '@ghayarly/shared';
import { useQuery } from '@tanstack/react-query';
import type { Href } from 'expo-router';
import { useFeatures } from '@/features/compliance/hooks';
import { api } from '@/lib/api';
import { monthOnly } from '@/lib/day';
import { useI18n } from '@/providers/i18n';
import type { IconName } from '@/ui';

export const REWARDS_KEY = ['rewards'];
/** Whether the program runs at all; without it no screen speaks of it. */
export const useRewardsOn = () => useFeatures()['rewards.program'];
/** `ask` for the page itself: the server says whether there is anything, also when the program is off. */
export function useRewards(ask = false) {
  const on = useRewardsOn() || ask;
  return useQuery({ queryKey: REWARDS_KEY, queryFn: () => api.rewards.mine(), enabled: on, staleTime: 5 * 60_000 });
}
export function useMonthTitles() {
  const on = useRewardsOn();
  return useQuery({ queryKey: ['month-titles'], queryFn: () => api.rewards.monthTitles(), enabled: on, staleTime: 60 * 60_000 });
}

const ICONS: Record<RewardMetric, IconName> = {
  visits: 'house-heart', same_clinician: 'heart-handshake', orders: 'shopping-bag', family: 'users', reviews_written: 'message-circle', photo_days: 'camera', reading_days: 'heart-pulse', reminders: 'clock', healed: 'bandage',
  returning: 'repeat', on_time: 'clock', fast_answers: 'send', same_day: 'calendar', reviews: 'message-circle', good_reviews: 'star', month_titles: 'crown',
  months: 'heart', visit_months: 'calendar-days', busy_months: 'calendar-days',
};
/** Steps of the same ladder each have a picture of their own. */
const OWN: Record<string, IconName> = { P_VISITS_10: 'route', N_VISITS_25: 'bandage', N_VISITS_100: 'house', D_FIRST_VISIT: 'stethoscope', D_VISITS_50: 'hospital', D_VISITS_250: 'award' };
export const badgeIcon = (b: ClinicianBadge): IconName => OWN[b.code] ?? ICONS[b.metric];

/** Where somebody goes to get closer to it. Only where there is something to do. */
const PLACES: Partial<Record<RewardMetric, { to: Href; label: TranslationKey }>> = {
  visits: { to: '/patient/care', label: 'rewards.go_care' },
  same_clinician: { to: '/patient/appointments', label: 'rewards.go_visits' },
  visit_months: { to: '/patient/care', label: 'rewards.go_care' },
  orders: { to: '/patient/store', label: 'rewards.go_store' },
  family: { to: '/patient/family-add', label: 'rewards.go_family' },
  reviews_written: { to: '/patient/appointments', label: 'rewards.go_visits' },
  photo_days: { to: '/patient/wounds', label: 'rewards.go_wounds' },
  reading_days: { to: '/patient/readings', label: 'rewards.go_readings' },
  reminders: { to: '/patient/reminders', label: 'rewards.go_reminders' },
};
export const badgePlace = (b: ClinicianBadge) => (b.code.startsWith('P_') ? PLACES[b.metric] : b.metric === 'visits' || b.metric === 'same_day' || b.metric === 'busy_months' ? { to: '/clinician/availability' as Href, label: 'rewards.go_hours' as TranslationKey } : undefined);

export const share = (a: Achievement) => (a.earnedAt ? 1 : Math.min(1, a.value / a.threshold));
/** The one that needs the least more. A title is not worked towards, and time passes by itself. */
export const nextUp = (list: Achievement[]) => list.filter((a) => !a.earnedAt && a.metric !== 'month_titles' && a.metric !== 'months').sort((a, b) => share(b) - share(a) || a.threshold - b.threshold)[0];

/** "Doctor of December": the title in the words that fit the person. */
export function useTitleText() {
  const { t, locale } = useI18n();
  return (m: MonthTitle, short?: boolean) => {
    const who = `${m.type}_${m.gender}` as const;
    return short ? t(`rewards.of_${who}`, { month: monthOnly(m.month.slice(0, 7), locale) }) : t(`rewards.title_${who}`);
  };
}

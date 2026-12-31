import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { addDays, todayInCairo } from '@/lib/day';

export const useMembership = () => useQuery({ queryKey: ['membership'], queryFn: () => api.me.membership(), staleTime: 60 * 60_000 });

/** How long after the anniversary the home page speaks of it. */
export const YEAR_NEWS_DAYS = 45;

const utc = (day: string) => Date.parse(`${day}T00:00:00Z`);
export const daysBetween = (from: string, to: string) => Math.round((utc(to) - utc(from)) / 864e5);

/** Days of the year that is running now, and how many of them have passed. */
export function runningYear(nextOn: string): { left: number; share: number } {
  const start = `${Number(nextOn.slice(0, 4)) - 1}${nextOn.slice(4)}`;
  const today = todayInCairo();
  const whole = daysBetween(start, nextOn);
  const left = Math.max(0, daysBetween(today, nextOn));
  return { left, share: Math.min(1, Math.max(0, (whole - left) / whole)) };
}
export const isYearNews = (m: { years: number; nextOn: string }) => m.years > 0 && addDays(m.nextOn, -365 + YEAR_NEWS_DAYS) >= todayInCairo();

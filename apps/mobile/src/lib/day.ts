import type { Locale } from '@ghayarly/i18n';

/** Calendar days as plain text ("2027-01-04"), without a time or a time zone. "Today" is always today in Cairo. */
export type Day = string;

const tag = (locale: Locale) => (locale === 'ar' ? 'ar-EG' : 'en-GB');
const utc = (day: Day) => new Date(`${day}T00:00:00Z`);
const text = (d: Date): Day => d.toISOString().slice(0, 10);
const format = (day: Day, locale: Locale, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(tag(locale), { ...options, timeZone: 'UTC' }).format(utc(day));

export const todayInCairo = (): Day => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
export const addDays = (day: Day, n: number): Day => text(new Date(utc(day).getTime() + n * 864e5));
export const monthOf = (day: Day) => day.slice(0, 7);
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return text(new Date(Date.UTC(y, m - 1 + n, 1))).slice(0, 7);
}

/** The days of a month in weeks that begin on Saturday, as in Egypt; `null` before the first and after the last day. */
export function monthWeeks(month: string): (Day | null)[][] {
  const first = utc(`${month}-01`);
  const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const cells: (Day | null)[] = Array.from({ length: (first.getUTCDay() + 1) % 7 }, () => null);
  for (let d = 1; d <= count; d++) cells.push(`${month}-${String(d).padStart(2, '0')}`);
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

/** Saturday to Friday, short. 2027-01-02 was a Saturday. */
export const weekdayNames = (locale: Locale) => Array.from({ length: 7 }, (_, i) => format(addDays('2027-01-02', i), locale, { weekday: 'short' }));
export const monthName = (month: string, locale: Locale) => format(`${month}-01`, locale, { month: 'long', year: 'numeric' });
export const monthOnly = (month: string, locale: Locale) => format(`${month}-01`, locale, { month: 'long' });
export const dayNumber = (day: Day, locale: Locale) => format(day, locale, { day: 'numeric' }).replace(/[^\d٠-٩]/g, '');
export const dayLong = (day: Day, locale: Locale) => format(day, locale, { weekday: 'long', day: 'numeric', month: 'long' });
export const dayShort = (day: Day, locale: Locale) => format(day, locale, { day: 'numeric', month: 'short', year: 'numeric' });

/** Cairo wall time "YYYY-MM-DD HH:MM" → ISO instant (Egypt is UTC+2, or UTC+3 in summer time). */
export function cairoInputToIso(v: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number) as number[];
  const want = `${m[1]}-${m[2]}-${m[3]} ${m[4]!.padStart(2, '0')}:${m[5]}`;
  for (const offset of [2, 3]) {
    const guess = new Date(Date.UTC(y!, mo! - 1, d!, h! - offset, mi!));
    const back = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(guess).replace(',', '');
    if (back === want) return guess.toISOString();
  }
  return null;
}

/** "3 Nov" or "3 Nov – 17 Nov". */
export const dayRange = (r: { from: Day; to: Day }, locale: Locale) => (r.from === r.to ? dayShort(r.from, locale) : `${dayShort(r.from, locale)} – ${dayShort(r.to, locale)}`);
/** The minute of the day it is in Cairo, 0 to 1439. */
export function minutesInCairo(iso: string): number {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso)).split(':').map(Number);
  return h! * 60 + m!;
}

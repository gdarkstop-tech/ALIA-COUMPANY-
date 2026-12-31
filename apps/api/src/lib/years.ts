import { fullYears } from '@ghayarly/shared';

const cairo = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' });
/** The calendar date in Cairo, as YYYY-MM-DD. */
export const cairoDate = (d = new Date()) => cairo.format(d);
export const yearsSince = (d: Date) => fullYears(cairoDate(d), cairoDate());
/** Years of experience grow by themselves: what the clinician said, plus the full years since (ADR 0041). Same as `app.experience_now`. */
export const experienceNow = (p: { yearsExperience: number; experienceSetOn: string }) => Math.min(70, p.yearsExperience + fullYears(p.experienceSetOn, cairoDate()));

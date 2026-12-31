import type { CareReminder } from '@ghayarly/shared';
import { Platform } from 'react-native';

/** The browser version cannot ring when it is closed; the phone's own calendar can. Native builds get their own notifications with the store apps. */
export const canSaveCalendar = () => Platform.OS === 'web' && typeof document !== 'undefined';

const esc = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, ' ');
const pad = (n: number) => String(n).padStart(2, '0');

/** Times without a zone, so that they ring at that hour wherever the phone is. */
export function remindersCalendar(reminders: CareReminder[], today: string): string {
  const stamp = `${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;
  const first = (r: CareReminder) => {
    const [a, b] = [Date.parse(`${r.startsOn}T00:00:00Z`), Date.parse(`${today}T00:00:00Z`)];
    const step = r.everyDays * 864e5;
    return new Date(a + Math.max(0, Math.ceil((b - a) / step)) * step).toISOString().slice(0, 10).replace(/-/g, '');
  };
  const events = reminders.flatMap((r) =>
    r.times.map((m) =>
      ['BEGIN:VEVENT', `UID:${r.id}-${m}@dressmywound`, `DTSTAMP:${stamp}`, `DTSTART:${first(r)}T${pad(Math.floor(m / 60))}${pad(m % 60)}00`, 'DURATION:PT10M', `RRULE:FREQ=DAILY;INTERVAL=${r.everyDays}`, `SUMMARY:${esc(r.title)}`,
        'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(r.title)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT'].join('\r\n'),
    ),
  );
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Dress My Wound//Reminders//EN', 'CALSCALE:GREGORIAN', ...events, 'END:VCALENDAR', ''].join('\r\n');
}

export function saveCalendar(text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'dress-my-wound-reminders.ics';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

import type { TranslationKey } from '@ghayarly/i18n';
import type { CareDay, DayReminder, FamilyDay } from '@ghayarly/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, api, errorKey } from '@/lib/api';

export const CARE_KEY = ['care'] as const;
const dayKey = (patientId: string | undefined) => [...CARE_KEY, 'day', patientId];

/** The clock moves on while a page is open: what was next becomes late. */
const everyMinutes = { refetchInterval: 5 * 60_000 } as const;
export const useDay = (patientId: string | undefined) => useQuery({ queryKey: dayKey(patientId), queryFn: () => api.care.day(patientId!), enabled: Boolean(patientId), ...everyMinutes });
export const useReminders = (patientId: string | undefined) => useQuery({ queryKey: [...CARE_KEY, 'reminders', patientId], queryFn: () => api.care.reminders(patientId!), enabled: Boolean(patientId) });
export const useFamilyDay = (enabled: boolean) => useQuery({ queryKey: [...CARE_KEY, 'family'], queryFn: () => api.care.familyDay(), enabled, ...everyMinutes });
export const useWeek = (patientId: string | undefined, enabled: boolean) => useQuery({ queryKey: [...CARE_KEY, 'week', patientId], queryFn: () => api.care.week(patientId!), enabled: Boolean(patientId) && enabled });
export const useWoundReport = (woundId: string | undefined, enabled: boolean) => useQuery({ queryKey: [...CARE_KEY, 'report', woundId], queryFn: () => api.care.woundReport(woundId!), enabled: Boolean(woundId) && enabled });

export function useInvalidateCare() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: CARE_KEY });
}

/** Ticks at once on the screen; the server's answer settles it. */
export function useTick(patientId: string) {
  const qc = useQueryClient();
  const set = (r: DayReminder, done: boolean) =>
    qc.setQueryData<CareDay>(dayKey(patientId), (d) => d && { ...d, items: d.items.map((i) => (i.type === 'REMINDER' && i.reminderId === r.reminderId && i.day === r.day && i.minute === r.minute ? { ...i, done } : i)) });
  return useMutation({
    mutationFn: ({ r, done }: { r: DayReminder; done: boolean }) => api.care.tickReminder(r.reminderId, { day: r.day, minute: r.minute, done }),
    onMutate: ({ r, done }) => set(r, done),
    onError: (_e, { r, done }) => set(r, !done),
    onSettled: () => qc.invalidateQueries({ queryKey: CARE_KEY }),
  });
}

/** An hour after its time a reminder that was not ticked is late. */
export const isLate = (r: DayReminder) => !r.done && Date.parse(r.at) <= Date.now() - 3_600_000;
export const familyMemberOf = (f: FamilyDay | undefined, id: string) => f?.members.find((m) => m.patient.id === id);

export function careErrorKey(e: unknown): TranslationKey {
  if (e instanceof ApiError && e.code === 'REMINDER_NOT_DUE') return 'day.err_REMINDER_NOT_DUE';
  return errorKey(e);
}

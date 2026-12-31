import type { CareReminder } from '@ghayarly/shared';
import { listSeparator } from '@ghayarly/i18n';
import { spacing } from '@ghayarly/tokens';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { canSaveCalendar, remindersCalendar, saveCalendar } from '@/features/care/calendarFile';
import { DayList, REMINDER_ICON } from '@/features/care/DayList';
import { careErrorKey, useDay, useInvalidateCare, useReminders } from '@/features/care/hooks';
import { ReminderSheet } from '@/features/care/ReminderSheet';
import { useActivePatient } from '@/features/patient/hooks';
import { ProfileSwitcher } from '@/features/patient/ProfileSwitcher';
import { api, errorKey } from '@/lib/api';
import { todayInCairo } from '@/lib/day';
import { minutesToTime, own } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { Button, ErrorState, Header, Icon, LoadingScreen, Notice, PressableScale, Rows, Screen, Section, Text, useToast } from '@/ui';

function ReminderRow({ r, onStop }: { r: CareReminder; onStop?: () => void }) {
  const { t, locale } = useI18n();
  return (
    <View testID={`reminder-${r.title}`} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg, paddingVertical: spacing.md }}>
      <Icon name={REMINDER_ICON[r.kind]} size={24} color="primary" alive />
      <View style={{ flex: 1 }}>
        <Text variant="body" weight="medium">{r.title}</Text>
        <Text variant="footnote" color="textSecondary">{`${r.everyDays === 7 ? t('day.weekly') : t('day.every', { count: r.everyDays })} · ${r.times.map((m) => minutesToTime(m, locale)).join(listSeparator(locale))}`}</Text>
      </View>
      {onStop ? (
        <PressableScale testID={`reminder-stop-${r.title}`} accessibilityRole="button" accessibilityLabel={`${t('day.stop')}: ${r.title}`} onPress={onStop} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="x" size={20} color="textSecondary" />
        </PressableScale>
      ) : null}
    </View>
  );
}

/** The day with its ticks, and the reminders it is made of. */
export default function Reminders() {
  const { t } = useI18n();
  const toast = useToast();
  const { data: patients, active, setActive } = useActivePatient();
  const day = useDay(active?.id);
  const all = useReminders(active?.id);
  const invalidate = useInvalidateCare();
  const [adding, setAdding] = useState(false);
  const stop = useMutation({
    mutationFn: (id: string) => api.care.stopReminder(id),
    onSuccess: async () => {
      await invalidate();
      toast(t('day.stopped'));
    },
  });
  if (!active || all.isPending || day.isPending) return <Screen header={<Header back title={t('day.reminders')} subtitle={t('day.remindersBody')} />}><LoadingScreen shape="rows" /></Screen>;
  const error = all.error ?? day.error;
  const refetch = () => { void all.refetch(); void day.refetch(); };
  if (error || !all.data || !day.data) return <Screen header={<Header back title={t('day.reminders')} />}><ErrorState message={t(errorKey(error))} onRetry={refetch} /></Screen>;
  const { reminders, used, limit, canEdit } = all.data;
  return (
    <Screen
      testID="reminders-screen"
      header={<Header back title={t('day.reminders')} subtitle={t('day.remindersBody')} />}
      refreshing={day.isRefetching && !day.isPending}
      onRefresh={refetch}
      footer={canEdit ? <Button testID="reminder-add" label={t('day.add')} icon="plus" onPress={() => setAdding(true)} /> : undefined}
    >
      {patients ? <ProfileSwitcher patients={patients} activeId={active.id} onSelect={setActive} /> : null}
      <Section title={active.relationship === 'SELF' ? t('day.title') : t('day.titleOf', { name: own(active.displayName) })}>
        {day.data.items.length ? <DayList items={day.data.items} patientId={active.id} /> : <Text variant="callout" color="textTertiary">{t('day.empty')}</Text>}
      </Section>
      <Section title={t('day.all')}>
        {stop.error ? <Notice tone="danger" body={t(careErrorKey(stop.error))} /> : null}
        {reminders.length ? (
          <Rows>{reminders.map((r) => <ReminderRow key={r.id} r={r} onStop={canEdit ? () => stop.mutate(r.id) : undefined} />)}</Rows>
        ) : (
          <Text variant="callout" color="textTertiary">{t('day.none')}</Text>
        )}
        {limit !== null ? <Text variant="footnote" color="textTertiary" testID="reminders-used">{t('day.used', { used, limit })}</Text> : null}
        {reminders.length && canSaveCalendar() ? (
          <View style={{ gap: spacing.xs, alignItems: 'flex-start' }}>
            <Button testID="reminders-calendar" label={t('day.calendar')} variant="secondary" size="md" icon="calendar" fullWidth={false} onPress={() => saveCalendar(remindersCalendar(reminders, todayInCairo()))} />
            <Text variant="footnote" color="textTertiary">{t('day.calendarBody')}</Text>
          </View>
        ) : null}
      </Section>
      <ReminderSheet patientId={active.id} visible={adding} onClose={() => setAdding(false)} />
    </Screen>
  );
}

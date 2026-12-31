import { REMINDER_EVERY, REMINDER_KINDS, type ReminderKind } from '@ghayarly/shared';
import { spacing } from '@ghayarly/tokens';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { ApiError, api } from '@/lib/api';
import { minutesToTime } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { Button, Chip, Icon, Notice, PressableScale, Sheet, Stepper, Text, TextField, useToast } from '@/ui';
import { careErrorKey, useInvalidateCare } from './hooks';

const DEFAULT_TIME: Record<ReminderKind, number> = { MEDICATION: 9 * 60, DRESSING: 18 * 60, READING: 8 * 60, WOUND_PHOTO: 18 * 60, OTHER: 12 * 60 };

/** One reminder: what, at which hours, and every how many days. */
export function ReminderSheet({ patientId, visible, onClose }: { patientId: string; visible: boolean; onClose: () => void }) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const invalidate = useInvalidateCare();
  const [kind, setKind] = useState<ReminderKind>('MEDICATION');
  const [title, setTitle] = useState('');
  const [times, setTimes] = useState([DEFAULT_TIME.MEDICATION]);
  const [every, setEvery] = useState<number>(1);
  const medicines = useQuery({ queryKey: ['health-entries', patientId], queryFn: () => api.patients.healthEntries(patientId), enabled: visible });
  const save = useMutation({
    mutationFn: () => api.care.addReminder(patientId, { kind, title: title.trim(), times: [...new Set(times)], everyDays: every }),
    onSuccess: async () => {
      await invalidate();
      toast(t('day.saved'));
      onClose();
    },
  });
  const { reset } = save;
  const choose = (k: ReminderKind) => {
    setKind(k);
    setTitle(k === 'MEDICATION' || k === 'OTHER' ? '' : t(`day.preset_${k}`));
    setTimes([DEFAULT_TIME[k]]);
    setEvery(k === 'DRESSING' ? 2 : 1);
  };
  useEffect(() => {
    if (!visible) return;
    setKind('MEDICATION');
    setTitle('');
    setTimes([DEFAULT_TIME.MEDICATION]);
    setEvery(1);
    reset();
  }, [visible, reset]);
  const known = kind === 'MEDICATION' ? (medicines.data ?? []).filter((e) => e.kind === 'MEDICATION').slice(0, 6) : [];
  const full = save.error instanceof ApiError && save.error.code === 'REMINDER_LIMIT';
  return (
    <Sheet visible={visible} onClose={onClose} title={t('day.add')} testID="reminder-sheet">
      <View style={{ gap: spacing.sm }}>
        <Text variant="callout" color="textSecondary">{t('day.what')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {REMINDER_KINDS.map((k) => <Chip key={k} testID={`reminder-kind-${k}`} label={t(`day.kind_${k}`)} selected={kind === k} onPress={() => choose(k)} />)}
        </View>
      </View>
      <TextField testID="reminder-title" label={t('day.name')} value={title} onChangeText={setTitle} maxLength={80} hint={kind === 'MEDICATION' || kind === 'OTHER' ? t(`day.nameHint_${kind}`) : undefined} />
      {known.length ? (
        <View style={{ gap: spacing.sm }}>
          <Text variant="footnote" color="textSecondary">{t('day.fromRecord')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {known.map((e) => <Chip key={e.id} testID={`reminder-medicine-${e.title}`} label={e.title} selected={title === e.title} onPress={() => setTitle(e.title)} />)}
          </View>
        </View>
      ) : null}
      <View style={{ gap: spacing.sm }}>
        <Text variant="callout" color="textSecondary">{t('day.times')}</Text>
        {times.map((m, i) => (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <View style={{ flex: 1 }}>
              <Stepper testID={`reminder-time-${i}`} value={m} onChange={(v) => setTimes(times.map((x, j) => (j === i ? v : x)))} min={0} max={23 * 60 + 30} step={30} format={(v) => minutesToTime(v, locale)} />
            </View>
            {times.length > 1 ? (
              <PressableScale testID={`reminder-time-${i}-remove`} accessibilityRole="button" accessibilityLabel={t('day.removeTime')} onPress={() => setTimes(times.filter((_, j) => j !== i))} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="x" size={20} color="textSecondary" />
              </PressableScale>
            ) : null}
          </View>
        ))}
        {times.length < 6 ? <Button testID="reminder-time-add" label={t('day.addTime')} variant="ghost" size="sm" icon="plus" fullWidth={false} onPress={() => setTimes([...times, Math.min(23 * 60 + 30, times.at(-1)! + 6 * 60)])} /> : null}
      </View>
      <View style={{ gap: spacing.sm }}>
        <Text variant="callout" color="textSecondary">{t('day.repeat')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {REMINDER_EVERY.map((n) => <Chip key={n} testID={`reminder-every-${n}`} label={n === 7 ? t('day.weekly') : t('day.every', { count: n })} selected={every === n} onPress={() => setEvery(n)} />)}
        </View>
      </View>
      {full ? (
        <Notice tone="info" icon="crown" testID="reminder-limit" title={t('day.limitTitle')} body={t('day.limitBody')}>
          <Button label={t('plans.gateAction')} variant="ghost" size="sm" fullWidth={false} onPress={() => { onClose(); router.push({ pathname: '/settings/subscription', params: { plan: 'GOLD' } }); }} />
        </Notice>
      ) : save.error ? <Notice tone="danger" body={t(careErrorKey(save.error))} /> : null}
      <Button testID="reminder-save" label={t('day.save')} icon="check" loading={save.isPending} disabled={!title.trim()} onPress={() => save.mutate()} />
    </Sheet>
  );
}

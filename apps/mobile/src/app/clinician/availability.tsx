import { availabilityOptionsFor, type AvailabilityStatus } from '@ghayarly/shared';
import { spacing } from '@ghayarly/tokens';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useMyProvider, useSetMyProvider } from '@/features/provider/hooks';
import { api, errorKey } from '@/lib/api';
import { addDays, dayLong, todayInCairo } from '@/lib/day';
import { isValidIsoDate, minutesToTime } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { Button, Calendar, ErrorState, Header, HoursStrip, Icon, LoadingScreen, Pop, PressableScale, Rise, Rows, Screen, Section, Segmented, StepperRow, Switch, Text, useToast } from '@/ui';

const ORDER = [6, 0, 1, 2, 3, 4, 5];
type Slot = { weekday: number; startMinute: number; endMinute: number };

type Tab = 'WEEK' | 'STATUS';

/** One day: its name and hours, and a switch. Pressed, it opens below: the hours on the line of the day, and from and to. */
function DayRow({ day, slot, usual, open, onOpen, onToggle, onHours, onCopy }: { day: number; slot: Slot | undefined; usual: [number, number]; open: boolean; onOpen: () => void; onToggle: () => void; onHours: (start: number, end: number) => void; onCopy: () => void }) {
  const { t, locale } = useI18n();
  const name = t(`availability.weekday${day}` as 'availability.weekday0');
  const [start, end] = slot ? [slot.startMinute, slot.endMinute] : usual;
  const time = (v: number) => minutesToTime(v % 1440, locale);
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 80 }}>
        <PressableScale
          testID={`hours-${day}`}
          accessibilityRole="button"
          accessibilityLabel={slot ? `${name}, ${t('availability.fromTo', { from: time(start), to: time(end) })}` : `${name}, ${t('availability.dayOff')}`}
          aria-expanded={open}
          disabled={!slot}
          onPress={onOpen}
          scaleTo={0.99}
          style={{ flex: 1, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}
        >
          <View style={{ flex: 1, gap: 4 }}>
            <Text variant="body" weight="semibold">{name}</Text>
            <Text variant="callout" color={slot ? 'textSecondary' : 'textTertiary'} tabular>{slot ? t('availability.fromTo', { from: time(start), to: time(end) }) : t('availability.dayOff')}</Text>
          </View>
          {slot ? <Icon name={open ? 'chevron-up' : 'chevron-down'} size={20} color="textTertiary" /> : null}
        </PressableScale>
        <Switch testID={`day-${day}`} accessibilityLabel={name} value={Boolean(slot)} onValueChange={onToggle} />
      </View>
      {slot && open ? (
        <Rise style={{ gap: spacing.xl, paddingTop: spacing.sm, paddingBottom: spacing.xl }}>
          <HoursStrip on start={start} end={end} />
          <View style={{ gap: spacing.lg }}>
            <StepperRow testID={`from-${day}`} label={t('availability.from')} value={start} onChange={(v) => onHours(v, end)} min={0} max={end - 30} step={30} format={time} />
            <StepperRow testID={`to-${day}`} label={t('availability.to')} value={end} onChange={(v) => onHours(start, v)} min={start + 30} max={1440} step={30} format={time} />
          </View>
          <Button testID={`copy-${day}`} label={t('availability.sameEveryDay')} icon="repeat" variant="secondary" size="md" onPress={onCopy} />
        </Rise>
      ) : null}
    </View>
  );
}

export default function Availability() {
  const { t, locale } = useI18n();
  const { colors } = useTheme();
  const toast = useToast();
  const mine = useMyProvider();
  const setMine = useSetMyProvider();
  const p = mine.data?.profile;
  const [maxDaily, setMaxDaily] = useState(8);
  const [radius, setRadius] = useState(10);
  const [awayUntil, setAwayUntil] = useState('');
  const [slots, setSlots] = useState<Slot[]>([]);
  const [tab, setTab] = useState<Tab>('WEEK');
  const [openDay, setOpenDay] = useState<number | null>(null);
  useEffect(() => {
    if (!p) return;
    setMaxDaily(p.maxDailyAppointments);
    setRadius(p.serviceRadiusKm);
    setAwayUntil(p.awayUntil ?? '');
  }, [p]);
  useEffect(() => {
    if (mine.data) setSlots(mine.data.workingHours);
  }, [mine.data]);

  const update = useMutation({
    mutationFn: api.provider.updateAvailability,
    onSuccess: async (d) => {
      await setMine(d);
      toast(t('availability.updated'));
    },
  });
  const saveHours = useMutation({
    mutationFn: () => api.provider.setWorkingHours({ slots }),
    onSuccess: async (d) => {
      await setMine(d);
      toast(t('availability.updated'));
    },
  });

  if (mine.isPending) return <Screen header={<Header back title={t('availability.title')} />}><LoadingScreen shape="form" /></Screen>;
  if (mine.error || !p) return <Screen><ErrorState message={t(errorKey(mine.error))} onRetry={() => void mine.refetch()} /></Screen>;
  const options = availabilityOptionsFor(p.providerType);
  const isDoctor = p.providerType === 'DOCTOR';
  const stopped = p.availabilityStatus === 'EXISTING_PATIENTS_ONLY';

  const usual: [number, number] = isDoctor ? [17 * 60, 21 * 60] : [9 * 60, 17 * 60];
  const setHours = (d: number, startMinute: number, endMinute: number) => setSlots((s) => s.map((x) => (x.weekday === d ? { ...x, startMinute, endMinute } : x)));
  const toggleDay = (d: number) => {
    const on = slots.some((x) => x.weekday === d);
    setOpenDay(on ? null : d);
    setSlots((s) => (on ? s.filter((x) => x.weekday !== d) : [...s, { weekday: d, startMinute: usual[0], endMinute: usual[1] }]));
  };
  const written = (list: Slot[]) => JSON.stringify(list.map((s) => [s.weekday, s.startMinute, s.endMinute]).sort());
  const changed = written(slots) !== written(mine.data?.workingHours ?? []);
  const week = tab === 'WEEK';

  return (
    <Screen
      testID="availability-screen"
      error={update.error ? t(errorKey(update.error)) : saveHours.error ? t(errorKey(saveHours.error)) : null}
      header={<Header back title={t('availability.title')} subtitle={t('availability.subtitle')} />}
      footer={week ? <Button testID="save-hours" label={t('availability.saveHours')} disabled={!changed} loading={saveHours.isPending} onPress={() => saveHours.mutate()} /> : null}
    >
      <Segmented<Tab> testID="availability-tabs" value={tab} onChange={setTab} options={[{ value: 'WEEK', label: t('availability.weekTitle') }, { value: 'STATUS', label: t('availability.statusTitle') }]} />

      {week ? (
        <View style={{ gap: spacing.md }}>
          <Text variant="callout" color="textSecondary">{t('availability.weekHint')}</Text>
          <Rows>
            {ORDER.map((d) => (
              <DayRow
                key={d}
                day={d}
                slot={slots.find((s) => s.weekday === d)}
                usual={usual}
                open={openDay === d}
                onOpen={() => setOpenDay((o) => (o === d ? null : d))}
                onToggle={() => toggleDay(d)}
                onHours={(a, b) => setHours(d, a, b)}
                onCopy={() => {
                  const from = slots.find((s) => s.weekday === d)!;
                  setSlots((s) => s.map((x) => ({ ...x, startMinute: from.startMinute, endMinute: from.endMinute })));
                  setOpenDay(null);
                  toast(t('availability.copied'));
                }}
              />
            ))}
          </Rows>
        </View>
      ) : (
        <View style={{ gap: spacing['4xl'] }}>
          <Section title={t('availability.status')}>
            <Rows>
              {options.map((o: AvailabilityStatus) => {
                const selected = p.availabilityStatus === o;
                return (
                  <PressableScale
                    key={o}
                    testID={`status-${o}`}
                    accessibilityRole="radio"
                    aria-checked={selected}
                    onPress={() => update.mutate({ availabilityStatus: o, ...(o === 'AWAY' && isValidIsoDate(awayUntil) ? { awayUntil } : {}) })}
                    scaleTo={0.99}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg, minHeight: 60 }}
                  >
                    <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: selected ? colors.primary : colors.borderControl, alignItems: 'center', justifyContent: 'center' }}>
                      {selected ? <Pop><View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: colors.primary }} /></Pop> : null}
                    </View>
                    <Text variant="callout" weight={selected ? 'semibold' : 'regular'}>{t(`availability.${o}`)}</Text>
                  </PressableScale>
                );
              })}
            </Rows>
            {p.availabilityStatus === 'AWAY' ? (
              <View style={{ gap: spacing.md, paddingTop: spacing.md }}>
                <Text variant="callout" weight="semibold">{awayUntil ? t('availability.awayUntilDay', { day: dayLong(awayUntil, locale) }) : t('availability.awayUntil')}</Text>
                <Calendar testID="away-cal" value={awayUntil || null} onPick={setAwayUntil} min={addDays(todayInCairo(), 1)} />
                <Button testID="away-save" label={t('common.save')} size="md" disabled={!isValidIsoDate(awayUntil) || awayUntil === p.awayUntil} loading={update.isPending} onPress={() => update.mutate({ availabilityStatus: 'AWAY', awayUntil })} />
              </View>
            ) : null}
            {isDoctor ? (
              <Button
                testID={stopped ? 'resume-new-patients' : 'stop-new-patients'}
                label={stopped ? t('availability.resumeNew') : t('availability.stopNew')}
                icon={stopped ? 'user-check' : 'user-x'}
                variant={stopped ? 'soft' : 'secondary'}
                loading={update.isPending}
                onPress={() => update.mutate({ availabilityStatus: stopped ? 'ACCEPTING_NEW_PATIENTS' : 'EXISTING_PATIENTS_ONLY' })}
              />
            ) : null}
          </Section>

          <Section title={t('availability.limitsTitle')}>
            <View style={{ gap: spacing.xl }}>
              <StepperRow testID="max-daily" label={t('availability.maxDaily')} value={maxDaily} onChange={setMaxDaily} min={0} max={80} />
              {!isDoctor ? <StepperRow testID="radius" label={t('availability.serviceRadius')} value={radius} onChange={setRadius} min={1} max={100} format={(v) => t('availability.km', { count: v })} /> : null}
              <Button testID="save-capacity" label={t('common.save')} variant="soft" size="md" loading={update.isPending} disabled={maxDaily === p.maxDailyAppointments && radius === p.serviceRadiusKm} onPress={() => update.mutate({ maxDailyAppointments: maxDaily, ...(isDoctor ? {} : { serviceRadiusKm: radius }) })} />
            </View>
          </Section>

          <Section title={t('availability.temporarilyUnavailable')}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.lg }}>
              <Text variant="callout" color="textSecondary" style={{ flex: 1 }}>{t('availability.temporarilyUnavailableHint')}</Text>
              <Switch testID="pause-switch" accessibilityLabel={t('availability.temporarilyUnavailable')} value={p.temporarilyUnavailable} onValueChange={(v) => update.mutate({ temporarilyUnavailable: v })} />
            </View>
          </Section>
        </View>
      )}
    </Screen>
  );
}

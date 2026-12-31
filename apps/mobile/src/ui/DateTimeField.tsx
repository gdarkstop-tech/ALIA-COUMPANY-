import { spacing } from '@ghayarly/tokens';
import { useState } from 'react';
import { View } from 'react-native';
import { cairoInputToIso, dayLong, todayInCairo, type Day } from '@/lib/day';
import { minutesToTime } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { Button } from './Button';
import { Calendar } from './Calendar';
import { Icon } from './Icon';
import { PressableScale } from './Pressable';
import { Sheet } from './Sheet';
import { StepperRow } from './Stepper';
import { TextField } from './TextField';

const parts = (v: string) => {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})$/.exec(v.trim());
  return m && cairoInputToIso(v) ? { day: m[1]!, minutes: Number(m[2]) * 60 + Number(m[3]) } : null;
};
const join = (day: Day, minutes: number) => `${day} ${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** A day and an hour: typed ("2027-01-04 09:00"), or picked from a calendar with the hour under it. */
export function DateTimeField({ label, value, onChange, testID, min, startAt = 9 * 60, suggest }: { label: string; value: string; onChange: (v: string) => void; testID: string; min?: Day; startAt?: number; /** The day the calendar opens on. */ suggest?: Day | null }) {
  const { t, locale } = useI18n();
  const known = parts(value);
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState<Day | null>(null);
  const [minutes, setMinutes] = useState(startAt);
  const from = min ?? todayInCairo();
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <TextField
            testID={testID}
            label={label}
            value={value}
            onChangeText={onChange}
            ltr
            placeholder="2027-01-04 09:00"
            hint={known ? `${dayLong(known.day, locale)}، ${minutesToTime(known.minutes, locale)}`.replace('،', locale === 'ar' ? '،' : ',') : t('calendar.typeOrPick')}
          />
        </View>
        <PressableScale
          testID={`${testID}-calendar`}
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${t('calendar.openCalendar')}`}
          onPress={() => {
            setDay(known?.day ?? suggest ?? null);
            setMinutes(known?.minutes ?? startAt);
            setOpen(true);
          }}
          style={{ width: 52, height: 52, marginTop: 28, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="calendar-days" size={26} color="accentText" alive />
        </PressableScale>
      </View>
      <Sheet visible={open} onClose={() => setOpen(false)} title={label} testID={`${testID}-sheet`}>
        <Calendar testID={`${testID}-cal`} value={day} onPick={setDay} min={from} />
        <StepperRow testID={`${testID}-hour`} label={t('calendar.hour')} value={minutes} onChange={setMinutes} min={0} max={23 * 60 + 30} step={30} format={(v) => minutesToTime(v, locale)} />
        <Button
          testID={`${testID}-done`}
          label={t('common.done')}
          disabled={!day}
          onPress={() => {
            onChange(join(day!, minutes));
            setOpen(false);
          }}
        />
      </Sheet>
    </View>
  );
}

import type { CareDay, DayItem } from '@ghayarly/shared';
import { spacing } from '@ghayarly/tokens';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { DayList } from '@/features/care/DayList';
import { useArea, useChange } from '@/features/wounds/scan/ScanShapes';
import { useI18n } from '@/providers/i18n';
import { Icon, PressableScale, Text } from '@/ui';

const open = (i: DayItem) => (i.type === 'REMINDER' ? !i.done : i.type === 'WOUND_PHOTO' || Date.parse(i.at) > Date.now());
const SHOWN = 4;

/** How the person is and how the day goes, in two sentences made of what the record holds, then the day itself. */
export function Today({ day, patientId }: { day: CareDay; patientId: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const area = useArea();
  const change = useChange();
  const left = day.items.filter(open).length;
  const w = day.wound;
  const lead = [
    w && w.areaMm2 !== null ? t('home.woundSize', { area: area(w.areaMm2) }) : null,
    w?.change ? `${change(w.change)}.` : null,
    left ? t('home.dayLeft', { count: left }) : t(day.items.length ? 'home.dayDone' : 'home.dayNone'),
  ].filter(Boolean);
  // A long day shows from the first thing still open.
  const first = Math.max(0, Math.min(day.items.findIndex(open), day.items.length - SHOWN));
  return (
    <View testID="home-today" style={{ gap: spacing.md }}>
      <Text variant="title3" testID="home-summary">{lead.join(' ')}</Text>
      {day.items.length ? <DayList items={day.items.slice(first, first + SHOWN)} patientId={patientId} /> : null}
      <PressableScale testID="home-reminders" accessibilityRole="button" onPress={() => router.push('/patient/reminders')} scaleTo={0.99} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Text variant="callout" weight="semibold" color="accentText">{t(day.items.some((i) => i.type === 'REMINDER') ? 'home.dayAll' : 'home.dayAdd')}</Text>
        <Icon name="chevron-right" size={18} color="accentText" />
      </PressableScale>
    </View>
  );
}

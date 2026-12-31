import { radii, spacing } from '@ghayarly/tokens';
import { View } from 'react-native';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { Icon } from './Icon';
import { PressableScale } from './Pressable';
import { Text } from './Text';

type Props = { value: number; onChange: (v: number) => void; min: number; max: number; step?: number; format?: (v: number) => string; testID?: string };

/** Less, the value, more: two round buttons with room between them. */
export function Stepper({ value, onChange, min, max, step = 1, format, testID }: Props) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const shown = format ? format(value) : String(value);
  const side = (n: 1 | -1) => (
    <PressableScale
      testID={testID ? `${testID}-${n > 0 ? 'more' : 'less'}` : undefined}
      accessibilityRole="button"
      accessibilityLabel={t(n > 0 ? 'common.increase' : 'common.decrease')}
      accessibilityValue={{ text: shown }}
      disabled={n > 0 ? value >= max : value <= min}
      onPress={() => onChange(Math.min(max, Math.max(min, value + n * step)))}
      style={{ width: 44, height: 44, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}
    >
      <Icon name={n > 0 ? 'plus' : 'minus'} size={18} />
    </PressableScale>
  );
  return (
    <View testID={testID} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      {side(-1)}
      <Text variant="title3" tabular align="center" style={{ minWidth: 92 }}>{shown}</Text>
      {side(1)}
    </View>
  );
}

/** A label and its stepper on one line; on a narrow phone or with large text the stepper goes under the label. */
export function StepperRow({ label, ...stepper }: Props & { label: string }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: spacing.md, rowGap: spacing.sm }}>
      <Text variant="callout" color="textSecondary" style={{ flexGrow: 1, flexShrink: 1, flexBasis: 90 }}>{label}</Text>
      <Stepper {...stepper} />
    </View>
  );
}

import { spacing } from '@ghayarly/tokens';
import { View } from 'react-native';
import { formatNumber } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { Star } from './brand';
import { PressableScale } from './Pressable';
import { Text } from './Text';

/** Five stars, read out as "4 out of 5". */
export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  const { t } = useI18n();
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={t('reviews.outOfFive', { value })} style={{ flexDirection: 'row', gap: Math.round(size * 0.3) }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={size} filled={n <= Math.round(value)} />
      ))}
    </View>
  );
}

/** "4.6 · 18 reviews". Shows nothing when there is no review yet: an empty score is never invented. */
export function RatingLine({ average, count, large }: { average: number | null; count: number; large?: boolean }) {
  const { t, locale } = useI18n();
  if (average === null || !count) return null;
  return (
    <View accessible accessibilityLabel={`${t('reviews.outOfFive', { value: average })}, ${t('reviews.count', { count })}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Star size={large ? 18 : 14} />
      <Text variant={large ? 'title2' : 'footnote'} weight={large ? undefined : 'semibold'}>
        {formatNumber(average, locale)}
      </Text>
      <Text variant="footnote" color="textTertiary">
        {t('reviews.count', { count })}
      </Text>
    </View>
  );
}

/** Choosing 1 to 5 stars. */
export function StarPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const { t } = useI18n();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={t('reviews.yourRating')} style={{ flexDirection: 'row', justifyContent: 'center', gap: spacing.xs }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <PressableScale key={n} testID={`rate-${n}`} accessibilityRole="radio" accessibilityLabel={t('reviews.outOfFive', { value: n })} aria-checked={n === value} onPress={() => onChange(n)} style={{ width: 52, height: 52, alignItems: 'center', justifyContent: 'center' }}>
          <Star size={34} filled={n <= value} />
        </PressableScale>
      ))}
    </View>
  );
}

import { spacing } from '@ghayarly/tokens';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { formatNumber } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { Star } from './brand';
import { play, Pop, useMoment, useMotionOn, type Keyframes } from './motion';
import { PressableScale } from './Pressable';
import { Text } from './Text';

const LIGHT: Keyframes = { from: { opacity: 0, transform: [{ scale: 0.2 }, { rotate: '-70deg' }] }, to: { opacity: 1, transform: [{ scale: 1 }, { rotate: '0deg' }] } };

/** Five stars, read out as "4 out of 5". `alive`: they light up one after the other. */
export function Stars({ value, size = 14, alive }: { value: number; size?: number; alive?: boolean }) {
  const { t } = useI18n();
  const on = useMotionOn() && alive;
  const { delay, run } = useMoment();
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={t('reviews.outOfFive', { value })} style={{ flexDirection: 'row', gap: Math.round(size * 0.3) }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <View key={n}>
          {n <= Math.round(value) ? (
            <Animated.View style={on ? play(LIGHT, { ms: 420, delay: delay + 200 + n * 90, ease: 'pop', run }) : null}>
              <Star size={size} />
            </Animated.View>
          ) : (
            <Star size={size} filled={false} />
          )}
        </View>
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
          <Pop key={n <= value ? 'on' : 'off'} delay={n <= value ? n * 45 : 0}>
            <Star size={34} filled={n <= value} />
          </Pop>
        </PressableScale>
      ))}
    </View>
  );
}

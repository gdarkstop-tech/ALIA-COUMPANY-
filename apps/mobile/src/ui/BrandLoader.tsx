import { spacing } from '@ghayarly/tokens';
import { Image, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useI18n } from '@/providers/i18n';
import { play, useMotionOn, usePop, type Keyframes } from './motion';
import { Text } from './Text';

const TORNADO = require('../../assets/brand/loader-swirl.png');
const SPIN: Keyframes = { from: { transform: [{ rotate: '0deg' }] }, to: { transform: [{ rotate: '360deg' }] } };
const BREATHE: Keyframes = { '0%': { opacity: 1 }, '50%': { opacity: 0.5 }, '100%': { opacity: 1 } };

/**
 * TetraSol's orange tornado, the supplied artwork itself, turning while something is loading. Announced as a progress
 * indicator. With movement off it stays where it is and breathes, so it still says that work is going on.
 */
export function BrandLoader({ size = 52, label, showLabel = false, testID }: { size?: number; label?: string; showLabel?: boolean; testID?: string }) {
  const { t } = useI18n();
  const on = useMotionOn();
  const land = usePop(0, 520);
  const text = label ?? t('common.loading');
  return (
    <View testID={testID ?? 'brand-loader'} accessible accessibilityRole="progressbar" accessibilityLabel={text} style={{ alignItems: 'center', gap: spacing.md }}>
      <Animated.View style={[{ width: size, height: size }, land]}>
        <Animated.View style={on ? play(SPIN, { ms: 1300, ease: 'linear', times: Infinity }) : play(BREATHE, { ms: 1900, ease: 'inOut', times: Infinity })}>
          <Image source={TORNADO} resizeMode="contain" style={{ width: size, height: size }} />
        </Animated.View>
      </Animated.View>
      {showLabel ? <Text variant="footnote" color="textSecondary">{text}</Text> : null}
    </View>
  );
}

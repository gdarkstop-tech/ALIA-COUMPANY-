import { starPath, type ColorTokens } from '@ghayarly/tokens';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '@/providers/theme';

const HIDDEN = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants', 'aria-hidden': true } as const;

/** The eight-pointed star: marker of the open tab, divider, rating. Decorative; say what it means in text next to it. */
export function Star({ size = 12, color = 'brass', filled = true }: { size?: number; color?: keyof ColorTokens; filled?: boolean }) {
  const { colors } = useTheme();
  const c = colors[color];
  return (
    <View {...HIDDEN}>
      <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
        <Path d={starPath(12, 12, filled ? 11.4 : 10.6)} fill={filled ? c : 'none'} stroke={filled ? 'none' : c} strokeWidth={filled ? 0 : 1.8} strokeLinejoin="round" />
      </Svg>
    </View>
  );
}

/** Hairline with a small star in the middle: separates two parts of a screen. */
export function Rule({ style }: { style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const line = <View style={{ flex: 1, height: 1, backgroundColor: colors.borderStrong, opacity: 0.8 }} />;
  return (
    <View {...HIDDEN} style={[{ flexDirection: 'row', alignItems: 'center', gap: 10 }, style]}>
      {line}
      <Star size={10} />
      {line}
    </View>
  );
}

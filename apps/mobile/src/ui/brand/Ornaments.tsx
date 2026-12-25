import { nuqtaPath, starPath, type ColorTokens } from '@ghayarly/tokens';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '@/providers/theme';
import { DECORATIVE } from './svg';

/** Star of a rating. */
export function Star({ size = 14, filled = true }: { size?: number; filled?: boolean }) {
  const { colors } = useTheme();
  const c = filled ? colors.accent : colors.textTertiary;
  return (
    <View {...DECORATIVE}>
      <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
        <Path d={starPath(12, 12.9, 10.4)} fill={filled ? c : 'none'} stroke={c} strokeWidth={1.7} strokeLinejoin="round" />
      </Svg>
    </View>
  );
}

/** The dot of an Arabic letter: marks the open tab and the days with visits. */
export function Nuqta({ size = 9, color = 'accent' }: { size?: number; color?: keyof ColorTokens }) {
  const { colors } = useTheme();
  return (
    <View {...DECORATIVE}>
      <Svg width={size} height={size} viewBox="0 0 10 10" aria-hidden>
        <Path d={nuqtaPath(5, 5, 5)} fill={colors[color]} />
      </Svg>
    </View>
  );
}

/** Hairline with two dots in the middle, as under a ya: separates two parts of a screen. */
export function Rule({ style }: { style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const line = <View style={{ flex: 1, height: 1, backgroundColor: colors.borderStrong, opacity: 0.7 }} />;
  return (
    <View {...DECORATIVE} style={[{ flexDirection: 'row', alignItems: 'center', gap: 10 }, style]}>
      {line}
      <View style={{ flexDirection: 'row', gap: 2 }}>
        <Nuqta size={8} />
        <Nuqta size={8} />
      </View>
      {line}
    </View>
  );
}

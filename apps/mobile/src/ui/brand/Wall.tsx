import { latticePath, layout, ornament, spacing, walls } from '@ghayarly/tokens';
import { useMemo, useState, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useI18n } from '@/providers/i18n';
import { HeroTheme, useTheme } from '@/providers/theme';
import { useSvgId } from './Niche';

/** The light never reaches further than this from its corner, so a wide desktop wall stays calm. */
const REACH = { x: 380, y: 320 };

/**
 * The wall at the top of a home screen, in the role's own material, with soft light falling through a mashrabiya from
 * the corner where the text ends (left in Arabic, right in English). Text stays on the calm side; nothing else in the app carries a pattern.
 */
export function Wall({ children, style, cell = ornament.latticeCell, testID }: { children: ReactNode; style?: StyleProp<ViewStyle>; cell?: number; testID?: string }) {
  const { role, base } = useTheme();
  const { isRTL } = useI18n();
  const wall = walls[role][base];
  const id = useSvgId('w');
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [w, h] = [Math.min(size.width, REACH.x), Math.min(size.height, REACH.y)];
  const lattice = useMemo(() => (w && h ? latticePath(w, h, cell, ornament.lightAngle) : ''), [w, h, cell]);
  const content = <View style={{ width: '100%', maxWidth: layout.maxContentWidth, alignSelf: 'center', paddingHorizontal: layout.screenPadding, flexGrow: 1 }}>{children}</View>;
  return (
    <View testID={testID} onLayout={(e) => setSize({ width: Math.ceil(e.nativeEvent.layout.width), height: Math.ceil(e.nativeEvent.layout.height) })} style={[{ backgroundColor: wall.to, overflow: 'hidden', paddingTop: spacing.lg }, style]}>
      {size.width ? (
        <Svg width={size.width} height={size.height} style={{ position: 'absolute', top: 0, left: 0, transform: [{ scaleX: isRTL ? 1 : -1 }] }} pointerEvents="none" aria-hidden>
          <Defs>
            <LinearGradient id={`${id}g`} x1="0.2" y1="0" x2="0.6" y2="1">
              <Stop offset="0" stopColor={wall.from} />
              <Stop offset="0.9" stopColor={wall.to} />
            </LinearGradient>
            <RadialGradient id={`${id}l`} gradientUnits="userSpaceOnUse" cx="0" cy="0" r={w} fx="0" fy="0">
              <Stop offset="0" stopColor={wall.light} stopOpacity={wall.lightOpacity} />
              <Stop offset="0.5" stopColor={wall.light} stopOpacity={wall.lightOpacity * 0.6} />
              <Stop offset="0.96" stopColor={wall.light} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width={size.width} height={size.height} fill={`url(#${id}g)`} />
          <Path d={lattice} fill={`url(#${id}l)`} />
        </Svg>
      ) : null}
      {wall.ink === 'light' ? <HeroTheme>{content}</HeroTheme> : content}
    </View>
  );
}

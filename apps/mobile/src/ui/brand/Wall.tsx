import { layout, penPaths, spacing, sweeps, walls, type PenDrawing, type Wall as WallTokens } from '@ghayarly/tokens';
import { useMemo, useState, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import { useI18n } from '@/providers/i18n';
import { useTheme, WallTheme } from '@/providers/theme';
import { Wipe } from '../motion/Wipe';
import { Tape } from './Gauze';

/**
 * One sweep of gauze laid across a surface by the pen. The line is stretched to the surface while the cloth keeps its
 * width and its threads, so it looks the same on a phone and on a desktop. It is mirrored for English.
 */
export function GauzeSweep({ drawing, wall, width, height }: { drawing: PenDrawing; wall: Pick<WallTokens, 'thread' | 'cloth' | 'weave'>; width: number; height: number }) {
  const { isRTL } = useI18n();
  const parts = useMemo(() => {
    const [w, h] = drawing.box;
    const [sx, sy] = [width / w, height / h];
    return drawing.parts.map((p) =>
      penPaths({ ...p, width: p.width * Math.min(1.35, Math.sqrt(sx * sy)), angle: isRTL ? p.angle : 180 - p.angle, line: p.line.map((v, i) => (i % 2 ? v * sy : (isRTL ? v : w - v) * sx)) }),
    );
  }, [drawing, width, height, isRTL]);
  return (
    <Svg width={width} height={height} style={{ position: 'absolute', top: 0, left: 0 }} pointerEvents="none" aria-hidden>
      {parts.map((p) => (
        <G key={p.edges.slice(0, 24)}>
          <Path d={p.cloth} fill={wall.thread} fillOpacity={wall.cloth} />
          <Path d={p.threads} fill="none" stroke={wall.thread} strokeOpacity={wall.weave} strokeWidth={0.8} />
          <Path d={p.edges} fill="none" stroke={wall.thread} strokeOpacity={wall.weave * 1.5} strokeWidth={1.2} strokeLinejoin="round" />
        </G>
      ))}
    </Svg>
  );
}

/** The wall at the top of a home screen, in the role's colour with its sweep of gauze. Nothing else carries a pattern. */
export function Wall({ children, style, sweep, testID }: { children: ReactNode; style?: StyleProp<ViewStyle>; sweep?: 'corner'; testID?: string }) {
  const { role, base } = useTheme();
  const { isRTL } = useI18n();
  const side = isRTL ? 'right' : 'left';
  const wall = walls[role][base];
  const [size, setSize] = useState({ width: 0, height: 0 });
  return (
    <View testID={testID} onLayout={(e) => setSize({ width: Math.ceil(e.nativeEvent.layout.width), height: Math.ceil(e.nativeEvent.layout.height) })} style={[{ backgroundColor: wall.base, overflow: 'hidden', paddingTop: spacing.lg }, style]}>
      {size.width ? (
        <Wipe from={side} ms={1300} delay={80} style={{ position: 'absolute', top: 0, left: 0, ...size, pointerEvents: 'none' }}>
          <View style={size}>
            <GauzeSweep drawing={sweeps[sweep ?? role]} wall={wall} {...size} />
          </View>
        </Wipe>
      ) : null}
      {/* The strip of gauze that joins the brand's wall to the shelves. */}
      {role === 'store' ? (
        <Wipe from={side} ms={900} delay={200} style={{ position: 'absolute', bottom: 0, left: 0, right: 0 }}>
          <Tape height={18} />
        </Wipe>
      ) : null}
      <WallTheme>
        <View style={{ width: '100%', maxWidth: layout.maxContentWidth, alignSelf: 'center', paddingHorizontal: layout.screenPadding, flexGrow: 1 }}>{children}</View>
      </WallTheme>
    </View>
  );
}

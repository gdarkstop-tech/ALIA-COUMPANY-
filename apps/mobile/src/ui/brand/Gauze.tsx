import { gauze, ornament, padColors, spiralPath, stemPath, typography, wrapPaths } from '@ghayarly/tokens';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, Line, Path, Pattern, Rect } from 'react-native-svg';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { DrawnPath } from '../motion/Draw';
import { useHovered } from '../motion/Hover';
import { useMotionOn } from '../motion/motion';
import { Wipe } from '../motion/Wipe';
import { ProfilePhoto } from '../ProfilePhoto';
import { Text } from '../Text';
import { DECORATIVE, useSvgId } from './svg';

const SPIRAL = spiralPath(31, 31, 4.5, 25, 2.3);

/**
 * A roll of gauze seen from its end. `spin` unwinds it (something is loading); with Reduce Motion on it breathes
 * instead. `edge` is the colour of the gaps, normally the page behind it.
 */
export function Roll({ size = 60, spin, face = gauze.face, edge }: { size?: number; spin?: boolean; face?: string; edge?: string }) {
  const { colors } = useTheme();
  const reduced = !useMotionOn();
  const turn = useSharedValue(0);
  const fade = useSharedValue(1);
  useEffect(() => {
    if (!spin) return;
    if (reduced) fade.value = withRepeat(withTiming(0.5, { duration: 900, easing: Easing.inOut(Easing.quad) }), -1, true);
    else turn.value = withRepeat(withTiming(360, { duration: 1300, easing: Easing.linear }), -1, false);
    return () => {
      cancelAnimation(turn);
      cancelAnimation(fade);
      turn.value = 0;
      fade.value = 1;
    };
  }, [spin, reduced, turn, fade]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }], opacity: fade.value }));
  return (
    <Animated.View {...DECORATIVE} style={[{ width: size, height: size }, style]}>
      <Svg width={size} height={size} viewBox="0 0 62 62" aria-hidden>
        <Circle cx={31} cy={31} r={31} fill={face} />
        <Path d={SPIRAL} fill="none" stroke={edge ?? colors.background} strokeWidth={size < 30 ? 4.6 : 3.6} strokeLinecap="round" />
      </Svg>
    </Animated.View>
  );
}

/** The two rows of stitches along a strip. The parent gives the place, this gives the thread. */
export function Stitches({ style, color = gauze.stitch }: { style?: StyleProp<ViewStyle>; color?: string }) {
  return (
    <View pointerEvents="none" {...DECORATIVE} style={[{ position: 'absolute', height: 2 }, style]}>
      <Svg width="100%" height={2} aria-hidden>
        <Line x1="0" y1="1" x2="100%" y2="1" stroke={color} strokeWidth={1.2} strokeDasharray={[...ornament.stitch]} />
      </Svg>
    </View>
  );
}

/** A straight strip of gauze across everything it is laid on. */
export function Tape({ height = 18, style }: { height?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View pointerEvents="none" {...DECORATIVE} style={[{ height, backgroundColor: gauze.face }, style]}>
      <Stitches style={{ top: 3, left: 0, right: 0 }} />
      <Stitches style={{ bottom: 3, left: 0, right: 0 }} />
    </View>
  );
}

/**
 * Cuts its content to the stem of a letter. The browser clips with the path itself. A phone cannot clip a native view
 * by a path, so there the slanted top is the edge of a turned view and the content is turned back inside it.
 */
export function StemClip({ width, height, cut = width * 0.2, foot = 0, back, children }: { width: number; height: number; cut?: number; foot?: number; back?: string; children?: ReactNode }) {
  const content: ViewStyle = { width, height, backgroundColor: back, alignItems: 'center', justifyContent: 'center' };
  if (Platform.OS === 'web') return <View style={[content, { clipPath: `path('${stemPath(width, height, cut, foot)}')` } as object]}>{children}</View>;
  const angle = Math.atan2(cut, width);
  return (
    <View style={{ width, height, overflow: 'hidden', borderBottomRightRadius: foot, direction: 'ltr' }}>
      <View style={{ position: 'absolute', left: -height, top: cut, width: width * 2 + height, height: height * 2, overflow: 'hidden', transformOrigin: [height, 0, 0], transform: [{ rotate: `${-angle}rad` }] }}>
        <View style={[content, { position: 'absolute', left: height, top: -cut, transformOrigin: [0, cut, 0], transform: [{ rotate: `${angle}rad` }] }]}>{children}</View>
      </View>
    </View>
  );
}

/** One turn of gauze round a frame of this size, near its foot. It is wound on just after the frame appears. */
function Wrap({ width, height, thickness }: { width: number; height: number; thickness: number }) {
  const out = Math.max(3, width * 0.06);
  const p = useMemo(() => wrapPaths(width, height - thickness * 1.4 - width * 0.2, thickness, width * 0.2, out), [width, height, thickness, out]);
  return (
    <Wipe from="left" ms={760} delay={380} style={{ position: 'absolute', top: 0, left: -out, width: width + 2 * out, height, pointerEvents: 'none' }}>
      <Svg width={width + 2 * out} height={height} viewBox={`${-out} 0 ${width + 2 * out} ${height}`} pointerEvents="none" aria-hidden>
        <Path d={p.back} fill={gauze.fold} />
        <Path d={p.front} fill={gauze.face} />
        {width >= 56 ? <Path d={p.stitches} stroke={gauze.stitch} strokeWidth={1} strokeDasharray={[...ornament.stitch]} fill="none" /> : null}
      </Svg>
    </Wipe>
  );
}

/** The letter a person is known by: the first of their name, without the title. Without a name it is the question mark of the language. */
function nameLetter(name: string, unknown: string): string {
  const word = name
    .replace(/^\s*(أ\.د|د|أ|م|dr|prof|mr|mrs|ms)\.\s*/i, '')
    .replace(/[^\p{L}\s]/gu, ' ')
    .trim();
  return [...word][0]?.toUpperCase() ?? unknown;
}

/** Letters as wide as they are tall, or wider: set smaller so they stay inside the stem. */
const WIDE = new Set('سشصضبتثفكينىMWQ');
/** Alef with a hamza or madda on top: a little smaller, or the slanted edge takes the hamza off. */
const CROWNED = new Set('أآ');

/**
 * A person: their photo, or the first letter of their name standing as large as a photo would, in the stem of a letter
 * with one turn of gauze. Doctors and nurses wherever there is room; `Avatar` in small rows.
 */
export function Portrait({ name, photoId, width, height, foot = 0, wrap = true }: { name: string; photoId?: string | null; width: number; height: number; foot?: number; wrap?: boolean }) {
  const { base } = useTheme();
  const { locale } = useI18n();
  const { portrait: back, ink } = padColors[base];
  const letter = nameLetter(name, locale === 'ar' ? '؟' : '?');
  const size = width * (WIDE.has(letter) ? 0.6 : CROWNED.has(letter) ? 0.74 : 0.92);
  return (
    <View {...DECORATIVE} style={{ width, height, direction: 'ltr' }}>
      <StemClip width={width} height={height} foot={foot} back={back}>
        {photoId ? (
          <ProfilePhoto photoId={photoId} width={width} height={height} />
        ) : (
          <Text variant="hero" align="center" maxFontSizeMultiplier={1} style={{ fontFamily: typography.fontFamily.semibold, fontSize: size, lineHeight: width * 1.5, marginTop: width * -0.02, color: ink }}>
            {letter}
          </Text>
        )}
      </StemClip>
      {wrap ? <Wrap width={width} height={height} thickness={Math.max(9, width * 0.15)} /> : null}
    </View>
  );
}

/** The cloth of a gauze pad, drawn to size. `plain`: smooth paper, for a sheet that carries numbers. */
function PadCloth({ width, height, cut, foot, plain }: { width: number; height: number; cut: number; foot: number; plain?: boolean }) {
  const hovered = useHovered();
  const motion = useMotionOn();
  const { base } = useTheme();
  const c = padColors[base];
  const id = useSvgId('p');
  const d = stemPath(width - 1, height - 1, cut, foot);
  const n = ornament.padThread;
  return (
    <Svg width={width} height={height} style={{ position: 'absolute', top: 0, left: 0 }} pointerEvents="none" aria-hidden>
      <Defs>
        <Pattern id={id} width={n} height={n} patternUnits="userSpaceOnUse">
          <Path d={`M0 1H${n}M1 0V${n}`} stroke={c.thread} strokeWidth={0.8} fill="none" />
        </Pattern>
      </Defs>
      <Path d={d} fill={c.fill} x={0.5} y={0.5} />
      <Path d={d} fill={plain ? 'none' : `url(#${id})`} stroke={c.edge} strokeWidth={1} x={0.5} y={0.5} />
      {/* Under the mouse a thread runs once around the edge. */}
      {hovered && motion ? <DrawnPath key={hovered} d={d} x={0.5} y={0.5} fill="none" stroke={gauze.face} strokeWidth={2} strokeLinejoin="round" length={2.2 * (width + height)} ms={650} /> : null}
      {hovered && !motion ? <Path d={d} x={0.5} y={0.5} fill="none" stroke={gauze.face} strokeWidth={2} strokeLinejoin="round" /> : null}
    </Svg>
  );
}

/** A gauze pad of a fixed size: the doors of the patient's home, a product, the picture of an empty screen. */
export function Pad({ width, height, cut = width * 0.2, foot = width * 0.12, children }: { width: number; height: number; cut?: number; foot?: number; children?: ReactNode }) {
  return (
    <View style={{ width, height, alignItems: 'center', justifyContent: 'center' }}>
      <PadCloth width={width} height={height} cut={cut} foot={foot} />
      {/* In its own view: the browser paints a bare icon under the cloth. */}
      <View>{children}</View>
    </View>
  );
}

/** One large pad whose height follows its content: the visit a nurse is on, the file of a patient (`plain`). Once per screen at most. */
export function PadPanel({ children, style, plain, testID }: { children: ReactNode; style?: StyleProp<ViewStyle>; plain?: boolean; testID?: string }) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  return (
    <View testID={testID} onLayout={(e) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })} style={[{ paddingTop: 40, paddingBottom: 20, paddingHorizontal: 20 }, style]}>
      {size.width ? <PadCloth width={size.width} height={size.height} cut={26} foot={26} plain={plain} /> : null}
      {children}
    </View>
  );
}

/** The weave of a pad across whatever it is laid in: the back of a product picture. */
export function Weave() {
  const { base } = useTheme();
  const c = padColors[base];
  const id = useSvgId('w');
  const n = ornament.padThread;
  return (
    <Svg width="100%" height="100%" style={{ position: 'absolute', top: 0, left: 0 }} pointerEvents="none" aria-hidden>
      <Defs>
        <Pattern id={id} width={n} height={n} patternUnits="userSpaceOnUse">
          <Path d={`M0 1H${n}M1 0V${n}`} stroke={c.thread} strokeWidth={0.8} fill="none" />
        </Pattern>
      </Defs>
      <Rect width="100%" height="100%" fill={c.fill} />
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}

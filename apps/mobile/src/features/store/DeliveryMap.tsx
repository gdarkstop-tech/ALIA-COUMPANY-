import { radii, spacing } from '@ghayarly/tokens';
import { useMemo, useState } from 'react';
import { Image, View } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { DrawnPath, play, Scene, Text, useMotionOn, type Keyframes } from '@/ui';
import { fromLeft } from '@/ui/fromLeft';

const TORNADO = require('../../../assets/brand/loader-swirl.png');

export type Leg = 'READY' | 'MOVING' | 'ARRIVED';
type Point = readonly [number, number];

/** The drawing is 360 × 200. The way goes from the store at the start of the line to the door at its end. */
const W = 360;
const H = 200;
const WAY: Point[] = [[52, 150], [98, 150], [100, 92], [148, 96], [196, 100], [212, 152], [252, 128], [288, 106], [290, 70], [312, 62]];
/** How far the motorcycle is along the way. On the way it stops short of the door: where it really is, nobody told us. */
const REACH: Record<Leg, number> = { READY: 0, MOVING: 0.78, ARRIVED: 0.95 };
const RIDE_MS = 7000;

/** Points at equal distances along the way, so that the line and the motorcycle keep the same speed. */
const STEPS = 60;
const { TRACK, LENGTH } = (() => {
  const fine: Point[] = [];
  for (let s = 0; s + 3 < WAY.length; s += 3) {
    const [a, b, c, d] = [WAY[s]!, WAY[s + 1]!, WAY[s + 2]!, WAY[s + 3]!];
    for (let i = s ? 1 : 0; i <= 60; i++) {
      const t = i / 60;
      const u = 1 - t;
      const at = (k: 0 | 1) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k];
      fine.push([at(0), at(1)]);
    }
  }
  const sum = [0];
  for (let i = 1; i < fine.length; i++) sum.push(sum[i - 1]! + Math.hypot(fine[i]![0] - fine[i - 1]![0], fine[i]![1] - fine[i - 1]![1]));
  const length = sum[sum.length - 1]!;
  const track: Point[] = [];
  let j = 0;
  for (let n = 0; n <= STEPS; n++) {
    const want = (length * n) / STEPS;
    while (j < sum.length - 2 && sum[j + 1]! < want) j++;
    const part = (want - sum[j]!) / (sum[j + 1]! - sum[j]! || 1);
    track.push([fine[j]![0] + (fine[j + 1]![0] - fine[j]![0]) * part, fine[j]![1] + (fine[j + 1]![1] - fine[j]![1]) * part]);
  }
  return { TRACK: track, LENGTH: length };
})();

const line = (points: Point[]) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
const upTo = (reach: number) => TRACK.slice(0, Math.max(2, Math.round(STEPS * reach) + 1));
/** How much the road climbs there, in degrees, as the motorcycle leans. */
function lean(i: number) {
  const [a, b] = [TRACK[Math.max(0, i - 2)]!, TRACK[Math.min(STEPS, i + 2)]!];
  return Math.max(-26, Math.min(26, (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI));
}

const BOB: Keyframes = { '0%': { transform: [{ translateY: 0 }] }, '50%': { transform: [{ translateY: -1.6 }] }, '100%': { transform: [{ translateY: 0 }] } };
const SPIN: Keyframes = { from: { transform: [{ rotate: '0deg' }] }, to: { transform: [{ rotate: '360deg' }] } };
const WIND: Keyframes = { '0%': { opacity: 0, transform: [{ translateX: 6 }] }, '40%': { opacity: 0.9 }, '100%': { opacity: 0, transform: [{ translateX: -9 }] } };
const BIKE = { w: 56, h: 44 };

/**
 * The way from TetraSol to the door: a drawn map with the route in orange, the tornado turning at the store and on the
 * box, and a motorcycle that rides along the line. A picture of the stage the order is in, not a tracker: the streets are
 * not real ones, no address leaves the app, and the words beside it say the same. In Arabic it runs from right to left.
 */
export function DeliveryMap({ leg, to }: { leg: Leg; to: string }) {
  const { isRTL } = useI18n();
  const { colors, scheme } = useTheme();
  const isDark = scheme === 'dark';
  const [width, setWidth] = useState(0);
  const k = width / W;
  const land = isDark ? '#13233F' : '#EFE7DA';
  const street = isDark ? '#22385E' : '#FFFFFF';
  const block = isDark ? '#1A2D4E' : '#E4DACA';
  const water = isDark ? '#1D4470' : '#C5DAF0';
  const flip = isRTL ? `translate(${W} 0) scale(-1 1)` : undefined;
  const x = (v: number) => (isRTL ? W - v : v) * k;
  const shop = WAY[0]!;
  const door = WAY[WAY.length - 1]!;
  return (
    <View testID="order-map" onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))} style={{ width: '100%', maxWidth: 620, alignSelf: 'center', borderRadius: radii.lg, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, backgroundColor: land, minHeight: 180, direction: 'ltr' }}>
      {width ? (
        <Scene key={leg} height={Math.round(H * k)}>
          {({ run }) => (
            <>
              <Svg width={width} height={H * k} viewBox={`0 0 ${W} ${H}`}>
                <G transform={flip}>
                  <Path d="M206 -12C188 34 226 74 210 112S186 176 200 214" stroke={water} strokeWidth={30} fill="none" />
                  <G stroke={street} fill="none" strokeLinecap="round">
                    <Path d="M-10 60L372 22M-10 186L372 176M30 -10L62 210M112 -10L132 210M292 -10L274 210M340 -10L346 210M-10 108L118 104M238 82L372 96" strokeWidth={6} />
                    <Path d={line(TRACK)} strokeWidth={15} />
                  </G>
                  <G fill={block}>
                    {BLOCKS.map(([bx, by, bw, bh], i) => <Rect key={i} x={bx} y={by} width={bw} height={bh} rx={2.5} />)}
                  </G>
                  <Path d={line(TRACK)} stroke={colors.accent} strokeWidth={3} strokeDasharray="1 7" strokeLinecap="round" fill="none" opacity={0.75} />
                  {leg !== 'READY' ? <DrawnPath d={line(upTo(REACH[leg]))} length={LENGTH * REACH[leg]} ms={RIDE_MS} ease="linear" run={run} stroke={colors.accent} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" fill="none" /> : null}
                  <Path d={`M${door[0]} ${door[1] + 1}c-9 -11 -14 -17 -14 -25a14 14 0 0 1 28 0c0 8 -5 14 -14 25Z`} fill={colors.primary} />
                </G>
                <G transform={`translate(${isRTL ? W - door[0] : door[0]} ${door[1] - 24})`}>
                  <Path d="M-6.5 0L0 -5.800L6.5 0M-4.5 -1.200V5H4.500V-1.2" stroke={colors.textOnPrimary} strokeWidth={1.7} strokeLinejoin="round" strokeLinecap="round" fill="none" />
                </G>
              </Svg>
              <Shop left={x(shop[0])} top={(shop[1] - 34) * k} size={38 * Math.min(k, 1.35)} run={run} />
              <Label left={x(shop[0])} top={(shop[1] + 13) * k} text="TetraSol" />
              <Label left={x(door[0])} top={(door[1] - 41) * k - 21} text={to} />
              <Bike leg={leg} k={k} run={run} />
            </>
          )}
        </Scene>
      ) : null}
    </View>
  );
}

const BLOCKS = [[8, 72, 18, 24], [66, 66, 34, 26], [70, 114, 22, 18], [8, 118, 22, 16], [142, 116, 34, 26], [148, 156, 28, 14], [142, 60, 32, 24], [70, 16, 32, 22], [130, 12, 34, 24], [232, 44, 40, 22], [236, 146, 28, 20], [296, 116, 34, 34], [302, 156, 28, 14], [8, 14, 22, 28], [234, 8, 44, 18]] as const;

function Label({ left, top, text }: { left: number; top: number; text: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ position: 'absolute', ...fromLeft(left - 70), top, width: 140, alignItems: 'center' }}>
      <View style={{ backgroundColor: colors.surface, borderRadius: radii.sm, paddingHorizontal: spacing.sm, paddingVertical: 1, maxWidth: 96 }}>
        <Text variant="caption" weight="semibold" numberOfLines={1}>{text}</Text>
      </View>
    </View>
  );
}

/** Where the products are: TetraSol's own tornado, turning. */
function Shop({ left, top, size, run }: { left: number; top: number; size: number; run: boolean }) {
  const { colors } = useTheme();
  const on = useMotionOn();
  return (
    <View style={{ position: 'absolute', ...fromLeft(left - size / 2), top: top - size / 2, width: size, height: size, borderRadius: size / 2, backgroundColor: '#FFFFFF', borderWidth: 2, borderColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={on ? play(SPIN, { ms: 3200, ease: 'linear', times: Infinity, run }) : null}>
        <Image source={TORNADO} resizeMode="contain" style={{ width: size * 0.7, height: size * 0.7 }} />
      </Animated.View>
    </View>
  );
}

function Bike({ leg, k, run }: { leg: Leg; k: number; run: boolean }) {
  const { isRTL } = useI18n();
  const on = useMotionOn();
  const size = Math.min(k, 1.35);
  const [w, h] = [BIKE.w * size, BIKE.h * size];
  const { ride, rest } = useMemo(() => {
    const last = leg === 'READY' ? 0 : Math.round(STEPS * REACH[leg]);
    // Waiting, it stands in front of the store and not on it.
    const place = (i: number) => {
      const [px, py] = leg === 'READY' ? [TRACK[0]![0] + 40, TRACK[0]![1]] : TRACK[i]!;
      const turn = leg === 'READY' ? 0 : lean(i);
      return { transform: [{ translateX: (isRTL ? W - px : px) * k - w / 2 }, { translateY: py * k - h * 0.94 }, { rotate: `${(isRTL ? -turn : turn).toFixed(1)}deg` }] };
    };
    const frames: Record<string, object> = {};
    for (let i = 0; i <= last; i += 2) frames[`${last ? ((i / last) * 100).toFixed(2) : 0}%`] = place(i);
    frames['100%'] = place(last);
    return { ride: frames as Keyframes, rest: place(last) };
  }, [leg, k, w, h, isRTL]);
  return (
    <Animated.View style={[{ position: 'absolute', ...fromLeft(0), top: 0, width: w, height: h }, rest, on && leg !== 'READY' ? play(ride, { ms: RIDE_MS, ease: 'linear', run }) : null]}>
      <Animated.View style={on && leg !== 'ARRIVED' ? play(BOB, { ms: 420, ease: 'inOut', times: Infinity, run }) : null}>
        <Rider w={w} h={h} mirrored={isRTL} />
      </Animated.View>
      {on && leg === 'MOVING' ? (
        <View style={{ position: 'absolute', top: h * 0.56, ...fromLeft(isRTL ? w : -10), transform: [{ scaleX: isRTL ? -1 : 1 }], gap: 5 }}>
          {[10, 7].map((n, i) => (
            <Animated.View key={n} style={[{ width: n, height: 2, borderRadius: 1, backgroundColor: '#E8692A' }, play(WIND, { ms: 620, delay: i * 210, ease: 'out', times: Infinity, run })]} />
          ))}
        </View>
      ) : null}
    </Animated.View>
  );
}

/** A courier on a motorcycle with TetraSol's box behind. The tornado is the supplied artwork and is never mirrored. */
function Rider({ w, h, mirrored }: { w: number; h: number; mirrored: boolean }) {
  const isDark = useTheme().scheme === 'dark';
  const ink = isDark ? '#F4EFE6' : '#0A1D3D';
  const box = (16 / BIKE.w) * w;
  const boxLeft = (3.5 / BIKE.w) * w;
  return (
    <View style={{ width: w, height: h }}>
      <Svg width={w} height={h} viewBox={`0 0 ${BIKE.w} ${BIKE.h}`} style={{ transform: [{ scaleX: mirrored ? -1 : 1 }] }}>
        <Path d="M12 30H22L27 34H37L42 22" stroke="#E8692A" strokeWidth={4.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <Path d="M20 27.500H33" stroke={ink} strokeWidth={3} strokeLinecap="round" />
        <Path d="M42 20L47 34M39.5 19.500H44.5" stroke={ink} strokeWidth={2.2} strokeLinecap="round" fill="none" />
        <Path d="M27 26L28.5 14.500L37.5 20.5" stroke={ink} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <Path d="M27.5 26L34.5 28L33 34.5" stroke={ink} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <Circle cx={30.5} cy={7} r={5.3} fill="#E8692A" />
        <Path d="M31.5 6.500H36" stroke={ink} strokeWidth={2.6} strokeLinecap="round" />
        <Circle cx={11} cy={36.5} r={5.6} fill={isDark ? '#13233F' : '#FFFFFF'} stroke={ink} strokeWidth={2.6} />
        <Circle cx={47.5} cy={36.5} r={5.6} fill={isDark ? '#13233F' : '#FFFFFF'} stroke={ink} strokeWidth={2.6} />
        <Rect x={2.5} y={8} width={18} height={18} rx={2.5} fill="#FFFFFF" stroke={ink} strokeWidth={1.6} />
      </Svg>
      <Image source={TORNADO} resizeMode="contain" style={{ position: 'absolute', width: box, height: box, top: (9 / BIKE.h) * h, ...fromLeft(mirrored ? w - boxLeft - box : boxLeft) }} />
    </View>
  );
}

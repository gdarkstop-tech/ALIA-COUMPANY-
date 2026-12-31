import { gauze, padColors, spacing } from '@ghayarly/tokens';
import { Children, useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Line, Path, Rect } from 'react-native-svg';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { glide, play, useMotionOn, usePop, useTurn, type Keyframes } from '../motion/motion';
import { Scene, useInView } from '../motion/Scene';
import { Wipe } from '../motion/Wipe';
import { Roll, Stitches, Tape } from './Gauze';
import { Nuqta } from './Ornaments';
import { DECORATIVE } from './svg';

const DAY = 1440;
const BAND = 14;

/**
 * The working hours of one day as a strip of gauze laid on the line of the day, midnight to midnight. In view, and when
 * the day is switched on, the strip rolls out from its first hour; changing an hour lets it glide there. The hours themselves are in the text
 * beside it. Two windows, one inside the other, cut the strip, so only their places move.
 */
export function HoursStrip({ start, end, on }: { start: number; end: number; on: boolean }) {
  const { isRTL } = useI18n();
  const { colors } = useTheme();
  const moving = useMotionOn();
  const { ref, onLayout, seen } = useInView();
  const [width, setWidth] = useState(0);
  const open = on && (seen || !moving);
  const from = (start / DAY) * width;
  const to = open ? (end / DAY) * width : from;
  const slide = moving ? glide('transform', 620) : null;
  const at = (x: number) => ({ transform: [{ translateX: x }] });
  return (
    <View
      ref={ref}
      {...DECORATIVE}
      onLayout={(e) => {
        setWidth(Math.round(e.nativeEvent.layout.width));
        onLayout();
      }}
      style={{ height: BAND + 8, justifyContent: 'center', direction: 'ltr', transform: isRTL ? [{ scaleX: -1 }] : undefined }}
    >
      {width ? (
        <>
          <Svg width={width} height={BAND + 8} style={{ position: 'absolute', top: 0, left: 0 }} aria-hidden>
            <Line x1={0} x2={width} y1={BAND / 2 + 4} y2={BAND / 2 + 4} stroke={colors.border} strokeWidth={1.4} strokeDasharray={[2, 5]} strokeLinecap="round" />
            {[0.25, 0.5, 0.75].map((f) => (
              <Line key={f} x1={width * f} x2={width * f} y1={BAND / 2} y2={BAND / 2 + 8} stroke={colors.borderStrong} strokeWidth={1.2} />
            ))}
          </Svg>
          <Animated.View style={[{ width, height: BAND, overflow: 'hidden' }, at(from), slide]}>
            <Animated.View style={[{ width, height: BAND, overflow: 'hidden' }, at(to - from - width), slide]}>
              <Animated.View style={[{ width, height: BAND }, at(width - to), slide]}>
                <Tape height={BAND} />
              </Animated.View>
            </Animated.View>
          </Animated.View>
          <Animated.View style={[{ position: 'absolute', top: 0, left: -(BAND + 8) / 2, opacity: open ? 1 : 0, transform: [{ translateX: to }, { rotate: `${open ? Math.round(to * 3) : 0}deg` }] }, moving ? glide(['transform', 'opacity'], 620) : null]}>
            <Roll size={BAND + 8} />
          </Animated.View>
        </>
      ) : null}
    </View>
  );
}

function Slot({ delay, children }: { delay: number; children: ReactNode }) {
  return <Animated.View style={[{ flex: 1 }, usePop(delay, 320)]}>{children}</Animated.View>;
}

/** Three hours of gauze cut into the bookings that fit in them. Another length cuts it again. */
export function SlotStrip({ minutes }: { minutes: number }) {
  const { base } = useTheme();
  const count = Math.max(1, Math.floor(180 / minutes));
  return (
    <View {...DECORATIVE} style={{ flexDirection: 'row', gap: 4, height: 26 }}>
      {Array.from({ length: count }, (_, i) => (
        <Slot key={`${minutes}-${i}`} delay={i * Math.min(60, 360 / count)}>
          <View style={{ flex: 1, backgroundColor: padColors[base].fill, borderWidth: 1, borderColor: padColors[base].edge, justifyContent: 'center' }}>
            <View style={{ position: 'absolute', top: 0, bottom: 0, start: 0, width: 5, backgroundColor: gauze.face }} />
            <Stitches color={padColors[base].edge} style={{ left: 9, right: 4, top: 11 }} />
          </View>
        </Slot>
      ))}
    </View>
  );
}

const PAD = { w: 62, h: 52 };
const JOIN = 9;
const meet = (x: number): Keyframes => ({ '0%': { opacity: 0, transform: [{ translateX: x }] }, '30%': { opacity: 1 }, '100%': { opacity: 1, transform: [{ translateX: 0 }] } });
const LEFT = meet(-46);
const RIGHT = meet(46);
const STITCH: Keyframes = { from: { opacity: 0, transform: [{ scaleX: 0 }] }, to: { opacity: 1, transform: [{ scaleX: 1 }] } };

/** Two pads come together and are sewn: a file that a patient and a clinician read together. */
export function SewnPads() {
  const { base, colors } = useTheme();
  const on = useMotionOn();
  const c = padColors[base];
  const half = (left: boolean) => (
    <Svg width={PAD.w} height={PAD.h} viewBox={`0 0 ${PAD.w} ${PAD.h}`} aria-hidden>
      <Rect x={0.7} y={0.7} width={PAD.w - 1.4} height={PAD.h - 1.4} rx={3} fill={c.fill} stroke={c.edge} strokeWidth={1.4} />
      <Path d={left ? 'M31 26A6 6 0 1 0 31 14A6 6 0 1 0 31 26M18 41Q19 31 31 31Q43 31 44 41' : 'M31 14V38M19 26H43'} fill="none" stroke={left ? colors.text : gauze.face} strokeWidth={left ? 1.8 : 4} strokeLinecap="round" />
    </Svg>
  );
  return (
    <Scene height={PAD.h + 4}>
      {({ run }) => (
        <View style={{ flexDirection: 'row', direction: 'ltr', alignSelf: 'center', gap: 2 }}>
          <Animated.View style={on ? play(LEFT, { ms: 720, run }) : null}>{half(true)}</Animated.View>
          <Animated.View style={on ? play(RIGHT, { ms: 720, run }) : null}>{half(false)}</Animated.View>
          <View style={{ position: 'absolute', left: PAD.w - JOIN + 1, top: 7, gap: 6 }}>
            {[0, 1, 2, 3, 4].map((i) => (
              <Animated.View key={i} style={[{ width: JOIN * 2, height: 3, backgroundColor: gauze.face, borderRadius: 1.5 }, on ? play(STITCH, { ms: 220, delay: 680 + i * 130, run }) : null]} />
            ))}
          </View>
        </View>
      )}
    </Scene>
  );
}

/** What happened, in order: every step is a stitch on one thread, and the last one is where things stand now. */
export function Steps({ children }: { children: ReactNode }) {
  const steps = Children.toArray(children);
  return (
    <View>
      {steps.map((step, i) => (
        <Step key={i} last={i === steps.length - 1}>{step}</Step>
      ))}
    </View>
  );
}

function Step({ children, last }: { children: ReactNode; last: boolean }) {
  const { colors } = useTheme();
  const delay = useTurn();
  const pop = usePop(delay + 160);
  return (
    <View style={{ flexDirection: 'row', gap: spacing.md }}>
      <View {...DECORATIVE} style={{ width: 14, alignItems: 'center' }}>
        <Animated.View style={[{ height: 20, justifyContent: 'center' }, pop]}>
          <Nuqta size={last ? 13 : 9} color={last ? 'accent' : 'borderControl'} />
        </Animated.View>
        {last ? null : (
          <Wipe from="top" ms={420} delay={delay + 240} fill style={{ flex: 1, width: 2 }}>
            <View style={{ flex: 1, width: 2, backgroundColor: colors.border }} />
          </Wipe>
        )}
      </View>
      <View style={{ flex: 1, paddingBottom: last ? 0 : spacing.lg }}>{children}</View>
    </View>
  );
}

/** How far something is: gauze laid over part of a line. `value` from 0 to 1. */
export function Laid({ value, height = 6, delay = 120 }: { value: number; height?: number; delay?: number }) {
  const { colors } = useTheme();
  const { isRTL } = useI18n();
  const part = Math.max(0, Math.min(1, value));
  const fill = useMemo(() => ({ width: `${part * 100}%` as const, height }), [part, height]);
  return (
    <View {...DECORATIVE} style={{ height, backgroundColor: colors.surfaceSunken, overflow: 'hidden' }}>
      {part ? (
        <Wipe from={isRTL ? 'right' : 'left'} ms={680} delay={delay} style={fill}>
          <View style={{ height, backgroundColor: gauze.face }} />
        </Wipe>
      ) : null}
    </View>
  );
}

const END = { roll: 26, band: 8 };

/** The end of a quiet page: a roll of gauze runs along a line under the list and stays at its end. */
export function RollEnd() {
  const { isRTL } = useI18n();
  const on = useMotionOn();
  return (
    <Scene height={END.roll} style={{ marginTop: spacing.lg }}>
      {({ run, width }) => {
        const way = width - END.roll;
        const timing = { ms: 1500, delay: 200, ease: 'inOut', run } as const;
        const rolling: Keyframes = { from: { transform: [{ translateX: -way }, { rotate: `${-Math.round((way / (Math.PI * END.roll)) * 360)}deg` }] }, to: { transform: [{ translateX: 0 }, { rotate: '0deg' }] } };
        return (
          <View style={{ width, height: END.roll, direction: 'ltr', transform: isRTL ? [{ scaleX: -1 }] : undefined }}>
            <Wipe from="left" {...timing} style={{ position: 'absolute', left: 0, bottom: 0, width: way + END.roll / 2, height: END.band }}>
              <Tape height={END.band} style={{ opacity: 0.9 }} />
            </Wipe>
            <Animated.View style={[{ position: 'absolute', left: way, top: 0 }, on ? play(rolling, timing) : null]}>
              <Roll size={END.roll} />
            </Animated.View>
          </View>
        );
      }}
    </Scene>
  );
}

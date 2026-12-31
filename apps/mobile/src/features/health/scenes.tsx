import type { HealthEntryKind } from '@ghayarly/shared';
import { gauze, ornament, padColors } from '@ghayarly/tokens';
import type { ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Circle, Ellipse, G, Line, Path, Rect } from 'react-native-svg';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { DrawnPath, play, Scene, useMotionOn, Wipe, type Keyframes } from '@/ui';

/**
 * The small pictures of the health file. Each shows what its list is about and plays once when it comes into view:
 * medicines roll out of their box, pollen is caught by gauze, a pulse is drawn, a cut is sewn. They stand on a strip of
 * gauze, are drawn from left to right and mirrored for Arabic. They are pictures, never data: no number, no reading.
 */
const STAGE = 58;
const GROUND = 9;
const HEIGHT = STAGE + GROUND;

type StageProps = { run: boolean; width: number };
const at = (left: number, top: number, more?: ViewStyle): ViewStyle => ({ position: 'absolute', left, top, ...more });

/** Plain gauze, so the orange stays with the things that stand on it. */
function Ground({ width }: { width: number }) {
  const { base } = useTheme();
  const c = padColors[base];
  return (
    <Svg width={width} height={GROUND} aria-hidden>
      <Rect x={0.5} y={0.5} width={width - 1} height={GROUND - 1} fill={c.fill} stroke={c.edge} strokeWidth={1} />
      <Line x1={4} y1={GROUND / 2} x2={width - 4} y2={GROUND / 2} stroke={c.edge} strokeWidth={1.2} strokeDasharray={[...ornament.stitch]} />
    </Svg>
  );
}

function Stage({ children }: { children: (p: StageProps) => ReactNode }) {
  const { isRTL } = useI18n();
  return (
    <Scene height={HEIGHT}>
      {(scene) => (
        <View style={{ width: scene.width, height: HEIGHT, direction: 'ltr', transform: isRTL ? [{ scaleX: -1 }] : undefined }}>
          <Wipe from="left" ms={760} run={scene.run} style={at(0, STAGE, { width: scene.width, height: GROUND })}>
            <Ground width={scene.width} />
          </Wipe>
          {children(scene)}
        </View>
      )}
    </Scene>
  );
}

/** Shapes of tablets: which one a medicine gets is only its place in the list. */
const PILLS = 4;
export function Pill({ kind, size = 26 }: { kind: number; size?: number }) {
  const { base, colors } = useTheme();
  const paper = padColors[base].fill;
  const line = { stroke: colors.text, strokeWidth: 1.5 } as const;
  const k = kind % PILLS;
  return (
    <Svg width={size} height={size * 0.62} viewBox="0 0 26 16" aria-hidden>
      {k === 0 ? (
        <G>
          <Rect x={1} y={2} width={24} height={12} rx={6} fill={paper} {...line} />
          <Path d="M13 2H7A6 6 0 0 0 7 14H13Z" fill={gauze.face} {...line} />
        </G>
      ) : k === 1 ? (
        <G>
          <Circle cx={13} cy={8} r={7} fill={paper} {...line} />
          <Line x1={8.5} y1={8} x2={17.5} y2={8} {...line} />
        </G>
      ) : k === 2 ? (
        <G>
          <Rect x={1} y={2} width={24} height={12} rx={6} fill={paper} {...line} />
          <Path d="M13 2H7A6 6 0 0 0 7 14H13Z" fill={colors.text} {...line} />
        </G>
      ) : (
        <G>
          <Ellipse cx={13} cy={8} rx={11} ry={6} fill={gauze.face} {...line} />
          <Path d="M13 4.5V11.5" {...line} fill="none" />
        </G>
      )}
    </Svg>
  );
}

const BOX_TILT: Keyframes = {
  '0%': { transform: [{ rotate: '0deg' }] }, '14%': { transform: [{ rotate: '78deg' }] }, '22%': { transform: [{ rotate: '70deg' }] }, '30%': { transform: [{ rotate: '80deg' }] },
  '38%': { transform: [{ rotate: '70deg' }] }, '46%': { transform: [{ rotate: '80deg' }] }, '62%': { transform: [{ rotate: '78deg' }] }, '80%': { transform: [{ rotate: '-5deg' }] }, '100%': { transform: [{ rotate: '0deg' }] },
};
const CAP: Keyframes = {
  '0%': { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: '0deg' }] }, '8%': { opacity: 1, transform: [{ translateX: 6 }, { translateY: -14 }, { rotate: '30deg' }] },
  '14%': { opacity: 0, transform: [{ translateX: 12 }, { translateY: -16 }, { rotate: '60deg' }] }, '82%': { opacity: 0, transform: [{ translateX: 0 }, { translateY: -16 }, { rotate: '0deg' }] }, '100%': { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: '0deg' }] },
};
const BOX = 3200;
const MOUTH = { x: 74, y: 30 };

/** The path of one tablet: out of the mouth of the box, down to the gauze, one bounce, and a roll to its place. */
function roll(dx: number, dy: number): Keyframes {
  const step = (x: number, y: number, r: number, opacity = 1) => ({ opacity, transform: [{ translateX: dx * x }, { translateY: y }, { rotate: `${r}deg` }] });
  return { '0%': step(1, dy, -300, 0), '7%': step(0.98, dy, -290), '34%': step(0.72, 0, -190), '46%': step(0.5, -7, -130), '58%': step(0.32, 0, -80), '100%': step(0, 0, 0) };
}

export const pillDelay = (i: number) => 520 + i * 230;

function MedicineScene({ count }: { count: number }) {
  const { colors, base } = useTheme();
  const on = useMotionOn();
  const paper = padColors[base].fill;
  return (
    <Stage>
      {({ run, width }) => {
        const n = Math.min(count, 6);
        const gap = Math.min(40, (width - 110) / Math.max(1, n));
        return (
          <>
            {Array.from({ length: n }, (_, i) => {
              // The first one out goes the furthest, so none has to pass another.
              const x = 92 + (n - 1 - i) * gap;
              return (
                <Animated.View key={i} style={[at(x, STAGE - 15), on ? play(roll(MOUTH.x - x, MOUTH.y - (STAGE - 15)), { ms: 1150, delay: pillDelay(i), ease: 'linear', run }) : null]}>
                  <Pill kind={i} />
                </Animated.View>
              );
            })}
            <Animated.View style={[at(8, STAGE - 50, { width: 36, height: 50, transformOrigin: '100% 100%' }), on ? play(BOX_TILT, { ms: BOX, ease: 'inOut', run }) : null]}>
              <Svg width={36} height={50} viewBox="0 0 36 50" aria-hidden>
                <Path d="M8 13H28V17Q34 18 34 24V45Q34 49 30 49H6Q2 49 2 45V24Q2 18 8 17Z" fill={paper} stroke={colors.text} strokeWidth={1.6} strokeLinejoin="round" />
                <Rect x={2.8} y={26} width={30.4} height={15} fill={gauze.face} />
                <Path d="M18 28.5V38.5M13 33.5H23" stroke={gauze.ink} strokeWidth={2.4} strokeLinecap="round" />
              </Svg>
              <Animated.View style={[at(5, 2), on ? play(CAP, { ms: BOX, ease: 'inOut', run }) : null]}>
                <Svg width={26} height={12} viewBox="0 0 26 12" aria-hidden>
                  <Rect x={1} y={1} width={24} height={10} rx={2.5} fill={colors.text} />
                  <Path d="M7 3.5V8.5M13 3.5V8.5M19 3.5V8.5" stroke={paper} strokeWidth={1} opacity={0.5} />
                </Svg>
              </Animated.View>
            </Animated.View>
          </>
        );
      }}
    </Stage>
  );
}

const SWAY: Keyframes = { '0%': { transform: [{ rotate: '0deg' }] }, '22%': { transform: [{ rotate: '9deg' }] }, '48%': { transform: [{ rotate: '-6deg' }] }, '74%': { transform: [{ rotate: '4deg' }] }, '100%': { transform: [{ rotate: '0deg' }] } };
const BLOOM: Keyframes = { from: { transform: [{ scale: 0 }] }, to: { transform: [{ scale: 1 }] } };
const CATCH: Keyframes = { '0%': { transform: [{ translateX: 0 }] }, '30%': { transform: [{ translateX: 3 }] }, '65%': { transform: [{ translateX: -2 }] }, '100%': { transform: [{ translateX: 0 }] } };
/** Where the pollen ends on the pad, from its top left corner. */
const POLLEN = [[9, 13], [18, 9], [25, 18], [12, 24], [21, 30], [28, 36], [8, 36]] as const;

function float(dx: number, dy: number, lift: number): Keyframes {
  const step = (x: number, y: number, opacity = 1) => ({ opacity, transform: [{ translateX: x }, { translateY: y }] });
  return { '0%': step(dx, dy, 0), '10%': step(dx * 0.95, dy - lift * 0.4), '45%': step(dx * 0.55, dy * 0.6 - lift), '75%': step(dx * 0.2, dy * 0.2 + lift * 0.5), '100%': step(0, 0) };
}

function AllergyScene() {
  const { colors, base } = useTheme();
  const on = useMotionOn();
  const c = padColors[base];
  return (
    <Stage>
      {({ run, width }) => {
        const pad = Math.min(150, width - 60);
        return (
          <>
            <Animated.View style={[at(10, STAGE - 56, { width: 40, height: 56, transformOrigin: '50% 100%' }), on ? play(SWAY, { ms: 2600, delay: 300, ease: 'inOut', run }) : null]}>
              <Svg width={40} height={56} viewBox="0 0 40 56" style={at(0, 0)} aria-hidden>
                <Path d="M20 56Q18 40 20 22M19.5 44Q28 43 31 35Q21 35 19.5 44M19 49Q11 48 8 41Q17 41 19 49" fill="none" stroke={colors.text} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
              </Svg>
              <Animated.View style={[at(4, 1, { width: 32, height: 32 }), on ? play(BLOOM, { ms: 620, delay: 120, ease: 'pop', run }) : null]}>
                <Svg width={32} height={32} viewBox="-16 -16 32 32" aria-hidden>
                  {[0, 60, 120, 180, 240, 300].map((a) => (
                    <Ellipse key={a} cx={0} cy={-9.4} rx={4.6} ry={5.8} transform={`rotate(${a})`} fill={c.fill} stroke={colors.text} strokeWidth={1.4} />
                  ))}
                  <Circle r={4.6} fill={gauze.face} stroke={colors.text} strokeWidth={1.4} />
                </Svg>
              </Animated.View>
            </Animated.View>
            <Animated.View style={[at(pad, STAGE - 48), on ? play(CATCH, { ms: 460, delay: 1500, ease: 'inOut', run }) : null]}>
              <Svg width={38} height={48} viewBox="0 0 38 48" aria-hidden>
                <Path d="M0.7 7L37.3 0.8V47.3H0.7Z" fill={c.fill} stroke={c.edge} strokeWidth={1.4} />
                <Path d="M7 7V47M13 6V47M19 5V47M25 4V47M31 3V47M1 14H37M1 21H37M1 28H37M1 35H37M1 42H37" stroke={c.thread} strokeWidth={0.9} />
              </Svg>
            </Animated.View>
            {POLLEN.map(([x, y], i) => (
              <Animated.View key={i} style={[at(pad + x, STAGE - 48 + y), on ? play(float(20 - pad - x + (i % 3) * 5, 19 - (STAGE - 48 + y) + 0, 6 + (i % 3) * 4), { ms: 1300, delay: 560 + i * 150, ease: 'inOut', run }) : null]}>
                <Svg width={5} height={5} viewBox="0 0 5 5" aria-hidden>
                  <Circle cx={2.5} cy={2.5} r={2.3} fill={gauze.face} />
                </Svg>
              </Animated.View>
            ))}
          </>
        );
      }}
    </Stage>
  );
}

const HEART = 'M15 26C6 19 2 14.5 2 9.4C2 5.4 5 2.6 8.6 2.6C11.2 2.6 13.6 4 15 6.4C16.4 4 18.8 2.6 21.4 2.6C25 2.6 28 5.4 28 9.4C28 14.5 24 19 15 26Z';
const BEAT: Keyframes = { '0%': { transform: [{ scale: 1 }] }, '20%': { transform: [{ scale: 1.2 }] }, '45%': { transform: [{ scale: 0.97 }] }, '65%': { transform: [{ scale: 1.1 }] }, '100%': { transform: [{ scale: 1 }] } };

/** A pulse as anyone would draw one. It is the same for everybody. */
function pulse(from: number, to: number, y: number): { d: string; length: number } {
  const beats = Math.max(1, Math.floor((to - from) / 92));
  const each = (to - from) / beats;
  let d = `M${from} ${y}`;
  let length = 0;
  let [px, py] = [from, y];
  const go = (x: number, v: number) => {
    d += `L${x.toFixed(1)} ${v.toFixed(1)}`;
    length += Math.hypot(x - px, v - py);
    [px, py] = [x, v];
  };
  for (let i = 0; i < beats; i++) {
    const s = from + i * each;
    for (const [x, dy] of [[0.26, 0], [0.31, -5], [0.36, 0], [0.43, 0], [0.46, 5], [0.52, -34], [0.58, 13], [0.62, 0], [0.72, 0], [0.78, -8], [0.85, 0], [1, 0]] as const) go(s + each * x, y + dy);
  }
  return { d, length };
}

function ConditionScene() {
  const { colors } = useTheme();
  const on = useMotionOn();
  return (
    <Stage>
      {({ run, width }) => {
        const end = Math.min(width, 340) - 46;
        const { d, length } = pulse(2, end, 40);
        const line = { d, fill: 'none', stroke: colors.text, strokeWidth: 1.8, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;
        return (
          <>
            <Svg width={end + 4} height={STAGE} style={at(0, 0)} aria-hidden>
              {on ? <DrawnPath {...line} length={length} ms={1900} delay={200} ease="linear" run={run} /> : <Path {...line} />}
            </Svg>
            <Animated.View style={[at(end + 8, 22), on ? play(BEAT, { ms: 760, delay: 2060, ease: 'inOut', times: 2, run }) : null]}>
              <Svg width={32} height={30} viewBox="0 0 30 28" aria-hidden>
                <Path d={HEART} fill={gauze.face} />
              </Svg>
            </Animated.View>
          </>
        );
      }}
    </Stage>
  );
}

const STITCH: Keyframes = { from: { opacity: 0, transform: [{ scaleY: 0 }] }, to: { opacity: 1, transform: [{ scaleY: 1 }] } };
const SEW = 210;

/** The needle dips once for every stitch and rests after the last one. */
function sewing(n: number, gap: number): Keyframes {
  const keys: Record<string, { transform: ({ translateX: number } | { translateY: number } | { rotate: string })[] }> = {};
  for (let i = 0; i <= n; i++) {
    const pct = (k: number) => `${Math.min(100, (k * 100) / n).toFixed(2)}%`;
    const x = (i - n) * gap;
    keys[pct(i)] = { transform: [{ translateX: x }, { translateY: 0 }, { rotate: '0deg' }] };
    if (i < n) keys[pct(i + 0.5)] = { transform: [{ translateX: x + gap * 0.5 }, { translateY: 15 }, { rotate: '16deg' }] };
  }
  return keys as Keyframes;
}

function SurgeryScene() {
  const { colors, base } = useTheme();
  const on = useMotionOn();
  const c = padColors[base];
  return (
    <Stage>
      {({ run, width }) => {
        const n = Math.min(11, Math.floor((width - 70) / 22));
        const gap = 22;
        const cloth = n * gap + 12;
        const open = (dy: number): Keyframes => ({ from: { transform: [{ translateY: dy }] }, to: { transform: [{ translateY: 0 }] } });
        const half = (top: number, dy: number, d: string) => (
          <Animated.View style={[at(0, top), on ? play(open(dy), { ms: n * SEW, delay: 420, ease: 'linear', run }) : null]}>
            <Svg width={cloth} height={15} viewBox={`0 0 ${cloth} 15`} aria-hidden>
              <Path d={d} fill={c.fill} stroke={c.edge} strokeWidth={1.3} />
            </Svg>
          </Animated.View>
        );
        return (
          <>
            {half(21, -5, `M0.7 0.7H${cloth - 0.7}V14.4H0.7Z`)}
            {half(35.4, 5, `M0.7 0.6H${cloth - 0.7}V14.3H0.7Z`)}
            {Array.from({ length: n }, (_, i) => (
              <Animated.View key={i} style={[at(8 + i * gap, 27), on ? play(STITCH, { ms: 180, delay: 420 + (i + 0.5) * SEW, run }) : null]}>
                <Svg width={12} height={17} viewBox="0 0 12 17" aria-hidden>
                  <Path d="M2.5 15L9.5 2" stroke={gauze.face} strokeWidth={2.6} strokeLinecap="round" />
                </Svg>
              </Animated.View>
            ))}
            <Animated.View style={[at(n * gap - 2, 0), on ? play(sewing(n, gap), { ms: n * SEW, delay: 420, ease: 'linear', run }) : null]}>
              <Svg width={50} height={36} viewBox="0 0 50 36" aria-hidden>
                <Path d="M39 7Q49 1 47 12Q45 21 33 17Q19 13 8 32" fill="none" stroke={gauze.face} strokeWidth={1.6} strokeLinecap="round" />
                <Path d="M12 33L38 5Q42 3 42 7L15 35Q11 37 12 33Z" fill={c.fill} stroke={colors.text} strokeWidth={1.5} strokeLinejoin="round" />
                <Path d="M36.5 9.5L38.5 7.5" stroke={colors.text} strokeWidth={1.5} strokeLinecap="round" />
              </Svg>
            </Animated.View>
          </>
        );
      }}
    </Stage>
  );
}

/** The picture above a list of the health file. */
export function HealthScene({ kind, count }: { kind: HealthEntryKind; count: number }) {
  if (kind === 'MEDICATION') return <MedicineScene count={count} />;
  if (kind === 'ALLERGY') return <AllergyScene />;
  if (kind === 'CONDITION') return <ConditionScene />;
  return <SurgeryScene />;
}

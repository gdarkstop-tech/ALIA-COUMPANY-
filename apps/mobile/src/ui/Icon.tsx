import { iconPaths, type ColorTokens, type IconGlyph } from '@ghayarly/tokens';
import { useState } from 'react';
import Animated from 'react-native-reanimated';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { DrawnPath, play, useHovered, useMoment, useMotionOn, type Keyframes } from './motion';

export type IconName = IconGlyph;

const MIRRORED: Partial<Record<IconName, IconName>> = {
  'chevron-right': 'chevron-left',
  'chevron-left': 'chevron-right',
  'arrow-right': 'arrow-left',
  'arrow-left': 'arrow-right',
};

type Props = {
  name: IconName;
  size?: number;
  color?: keyof ColorTokens;
  tint?: string;
  /** Line width in points, the same at every size. */
  weight?: number;
  /** The line draws itself when the icon appears, and the thing then does what it does: a bell rings, a heart beats. */
  alive?: boolean;
};

/** One family of thin outline icons (packages/tokens/src/icons.ts). Arrows turn around by themselves in Arabic. */
export function Icon({ name, size = 20, color = 'text', tint, weight = 1.5, alive }: Props) {
  const { colors } = useTheme();
  const { isRTL } = useI18n();
  const glyph = isRTL ? (MIRRORED[name] ?? name) : name;
  const line = { d: iconPaths[glyph], fill: 'none', stroke: tint ?? colors[color], strokeWidth: (weight * 24) / size, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  // A redrawn picture must never be what the mouse went down on: the browser drops a click whose first half has left the page.
  if (alive) return <View style={{ pointerEvents: 'none' }}><AliveIcon name={name} size={size} line={line} /></View>;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden style={{ pointerEvents: 'none' }}>
      <Path {...line} />
    </Svg>
  );
}

const turn = (...deg: number[]): Keyframes => Object.fromEntries(deg.map((d, i) => [`${(i * 100) / (deg.length - 1)}%`, { transform: [{ rotate: `${d}deg` }] }]));
const GESTURE = {
  ring: { name: turn(0, 16, -14, 10, -7, 3, 0), ms: 800, origin: '50% 8%' },
  turn: { name: turn(0, 360), ms: 900, origin: '50% 50%' },
  nod: { name: turn(0, -9, 7, -3, 0), ms: 620, origin: '50% 90%' },
  sway: { name: turn(0, 12, -9, 5, 0), ms: 1000, origin: '50% 96%' },
  beat: { name: { '0%': { transform: [{ scale: 1 }] }, '18%': { transform: [{ scale: 1.18 }] }, '36%': { transform: [{ scale: 1 }] }, '54%': { transform: [{ scale: 1.14 }] }, '100%': { transform: [{ scale: 1 }] } }, ms: 760, origin: '50% 50%' },
  hop: { name: { '0%': { transform: [{ translateY: 0 }] }, '40%': { transform: [{ translateY: -4 }] }, '75%': { transform: [{ translateY: 1 }] }, '100%': { transform: [{ translateY: 0 }] } }, ms: 460, origin: '50% 50%' },
} satisfies Record<string, { name: Keyframes; ms: number; origin: string }>;

/** What each thing does. The rest of the icons only draw themselves. */
const DOES: Partial<Record<IconName, keyof typeof GESTURE>> = {
  bell: 'ring', phone: 'ring', megaphone: 'nod',
  clock: 'turn', settings: 'turn', 'refresh-cw': 'turn', 'rotate-ccw': 'turn', history: 'turn', globe: 'turn', pill: 'turn',
  heart: 'beat', 'heart-pulse': 'beat', 'house-heart': 'beat', 'heart-handshake': 'beat', activity: 'beat', droplet: 'beat', star: 'beat',
  'flower-2': 'sway', flag: 'sway', stethoscope: 'sway', crown: 'nod', bandage: 'nod', syringe: 'nod', pencil: 'nod', award: 'nod',
  'shopping-bag': 'hop', 'folder-open': 'hop', calendar: 'hop', 'calendar-days': 'hop', 'file-text': 'hop', user: 'hop', users: 'hop', 'briefcase-medical': 'hop', house: 'hop', lock: 'hop', 'lock-keyhole': 'hop', wallet: 'hop', 'map-pin': 'hop', 'message-circle': 'hop', 'message-circle-question-mark': 'hop', 'clipboard-check': 'hop', image: 'hop', camera: 'hop', inbox: 'hop', tag: 'hop',
};

/** Longer than the longest stroke of any icon, in the units of its 24 × 24 box. */
const STROKE = 90;

function AliveIcon({ name, size, line }: { name: IconName; size: number; line: React.ComponentProps<typeof Path> }) {
  const on = useMotionOn();
  const { delay, run } = useMoment();
  const hovered = useHovered();
  // Once the mouse has been here the icon has long been drawn: it does not draw itself again when the mouse leaves.
  const [visited, setVisited] = useState(false);
  if (hovered && !visited) setVisited(true);
  if (!on || (visited && !hovered)) {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
        <Path {...line} />
      </Svg>
    );
  }
  const does = DOES[name];
  const gesture = does ? GESTURE[does] : null;
  if (hovered) {
    // Under the mouse the thing does what it does at once; one without a gesture of its own draws itself again.
    return (
      <Animated.View key={hovered} style={gesture ? { transformOrigin: gesture.origin, ...play(gesture.name, { ms: gesture.ms, ease: 'inOut' }) } : null}>
        <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
          {gesture ? <Path {...line} /> : <DrawnPath {...line} length={STROKE} ms={700} />}
        </Svg>
      </Animated.View>
    );
  }
  return (
    <Animated.View style={gesture ? { transformOrigin: gesture.origin, ...play(gesture.name, { ms: gesture.ms, delay: delay + 620, ease: 'inOut', run }) } : null}>
      <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
        <DrawnPath {...line} length={STROKE} ms={900} delay={delay + 60} run={run} />
      </Svg>
    </Animated.View>
  );
}

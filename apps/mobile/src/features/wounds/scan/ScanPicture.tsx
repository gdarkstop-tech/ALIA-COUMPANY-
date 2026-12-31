import { gauze, padColors } from '@ghayarly/tokens';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { useTheme } from '@/providers/theme';
import { DrawnPath, play, Scene, useMotionOn, type Keyframes } from '@/ui';

const W = 132;
const H = 132;
const REST = 84;
/** Down over the photo, up again, and to rest under the wound. */
const PASS: Keyframes = {
  '0%': { opacity: 0, transform: [{ translateY: 26 - REST }] }, '8%': { opacity: 1, transform: [{ translateY: 26 - REST }] }, '50%': { opacity: 1, transform: [{ translateY: 112 - REST }] },
  '80%': { opacity: 1, transform: [{ translateY: 40 - REST }] }, '100%': { opacity: 1, transform: [{ translateY: 0 }] },
};
const WOUND = 'M44 66C42 52 56 43 68 47C80 44 92 52 90 65C92 78 80 88 67 85C54 88 44 79 44 66Z';

/** What a scan does, as a picture: a photo, the edge drawn round the wound, a coin for the size. Never a result. */
export function ScanPicture() {
  const { colors, base } = useTheme();
  const on = useMotionOn();
  const c = padColors[base];
  return (
    <Scene height={H} style={{ width: W }}>
      {({ run }) => (
        <View style={{ width: W, height: H, direction: 'ltr' }}>
          <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden>
            <Path d="M12 28L120 14V108Q120 120 108 120H12Z" fill={c.fill} stroke={c.edge} strokeWidth={1.4} />
            <Path d={WOUND} fill={gauze.face} fillOpacity={0.22} />
            <Circle cx={101} cy={98} r={9} fill={c.portrait} stroke={colors.text} strokeWidth={1.4} />
            <Circle cx={101} cy={98} r={5.4} fill="none" stroke={colors.text} strokeWidth={0.9} />
            <Path d="M4 42V20L24 17M108 6L128 3V24M128 106V128H106M26 128H4V108" fill="none" stroke={colors.text} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
            <DrawnPath d={WOUND} length={150} ms={1100} delay={1500} run={run} fill="none" stroke={gauze.face} strokeWidth={2.8} strokeLinejoin="round" />
          </Svg>
          <Animated.View style={[{ position: 'absolute', left: 6, top: REST, width: W - 12, height: 2.5, backgroundColor: gauze.face }, on ? play(PASS, { ms: 2400, delay: 250, ease: 'inOut', run }) : null]} />
        </View>
      )}
    </Scene>
  );
}

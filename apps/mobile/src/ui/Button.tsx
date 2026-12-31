import { gauze, ornament, radii, spacing, touchTarget } from '@ghayarly/tokens';
import { useEffect } from 'react';
import { ActivityIndicator, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { Roll, Stitches } from './brand/Gauze';
import { Icon, type IconName } from './Icon';
import { HoverTurn, useMotionOn } from './motion';
import { PressableScale } from './Pressable';
import { Text } from './Text';

/**
 * primary   — the ONE main action of a screen: at size `lg` a strip of gauze with its roll, at `md` plain orange. At
 *             `sm` (repeated in lists) it takes navy instead, so a list never turns orange.
 * accent    — the same orange at every size.
 * secondary — outlined, for everything next to the main action.
 * ghost     — words you can press, always in the orange of text, so they are never taken for plain text.
 * plain     — the same in the colour of the text, only where nothing else on the screen could be confused with it.
 */
type Variant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'plain' | 'danger' | 'soft';

export type ButtonProps = {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  size?: 'md' | 'lg' | 'sm';
  icon?: IconName;
  iconEnd?: IconName;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  accessibilityHint?: string;
  /** The strip comes out of its roll once, when a home screen opens. */
  unroll?: boolean;
  /** Colour behind the button, seen between the turns of the roll. Only needed off the page background. */
  edge?: string;
};

export function Button({ label, onPress, variant = 'primary', size = 'lg', icon, iconEnd, loading, disabled, fullWidth = true, style, testID, accessibilityHint, unroll, edge }: ButtonProps) {
  const { colors } = useTheme();
  const palette: Record<Variant, { bg: string; fg: keyof typeof colors; border?: string }> = {
    primary: size === 'sm' ? { bg: colors.primary, fg: 'textOnPrimary' } : { bg: colors.accent, fg: 'textOnAccent' },
    accent: { bg: colors.accent, fg: 'textOnAccent' },
    secondary: { bg: 'transparent', fg: 'text', border: colors.borderStrong },
    ghost: { bg: 'transparent', fg: 'accentText' },
    plain: { bg: 'transparent', fg: 'text' },
    danger: { bg: colors.dangerSoft, fg: 'danger' },
    soft: { bg: colors.primarySoft, fg: 'primarySoftText' },
  };
  const p = palette[variant];
  if (size === 'lg' && fullWidth && (variant === 'primary' || variant === 'accent')) {
    return <StripButton label={label} onPress={onPress} loading={loading} disabled={disabled} style={style} testID={testID} accessibilityHint={accessibilityHint} unroll={unroll} edge={edge} />;
  }
  // Every size meets the 44 pt minimum (Apple HIG); md/lg follow the touch target tokens.
  const height = size === 'lg' ? touchTarget.comfortable : size === 'md' ? touchTarget.min : 44;
  return (
    <PressableScale
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      aria-disabled={Boolean(disabled || loading)} aria-busy={Boolean(loading)}
      disabled={disabled || loading}
      onPress={onPress}
      haptic={variant === 'primary' || variant === 'accent'}
      style={[
        {
          minHeight: height,
          paddingHorizontal: size === 'sm' ? spacing.md : spacing.xl,
          borderRadius: size === 'sm' ? radii.md : radii.lg,
          backgroundColor: p.bg,
          borderWidth: p.border ? 1 : 0,
          borderColor: p.border,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: spacing.sm,
          alignSelf: fullWidth ? 'stretch' : 'flex-start',
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={colors[p.fg]} />
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          {icon ? <Icon name={icon} size={size === 'sm' ? 17 : 20} color={p.fg} /> : null}
          <Text variant={size === 'sm' ? 'footnote' : 'body'} weight="semibold" color={p.fg}>
            {label}
          </Text>
          {iconEnd ? <Icon name={iconEnd} size={20} color={p.fg} /> : null}
        </View>
      )}
    </PressableScale>
  );
}

const TIP = 12;

/**
 * The main action as a strip of gauze: it starts at its roll and ends where it was cut. The strip grows with its text;
 * while the action runs, the roll unwinds. `unroll`: the strip comes out of the roll once, when a home screen opens.
 */
function StripButton({ label, onPress, loading, disabled, style, testID, accessibilityHint, unroll, edge }: Pick<ButtonProps, 'label' | 'onPress' | 'loading' | 'disabled' | 'style' | 'testID' | 'accessibilityHint' | 'unroll' | 'edge'>) {
  const { isRTL } = useI18n();
  const on = useMotionOn();
  const move = Boolean(unroll) && on;
  const out = useSharedValue(move ? 0 : 1);
  useEffect(() => {
    if (move) out.value = withDelay(180, withTiming(1, { duration: 620, easing: Easing.out(Easing.cubic) }));
  }, [move, out]);
  const strip = useAnimatedStyle(() => ({ transform: [{ scaleX: Math.max(0.001, out.value) }] }));
  const text = useAnimatedStyle(() => ({ opacity: Math.max(0, out.value * 2.5 - 1.5) }));
  const turn = useAnimatedStyle(() => ({ transform: [{ rotate: `${(1 - out.value) * (isRTL ? -300 : 300)}deg` }] }));
  const size = ornament.strip;
  return (
    <PressableScale
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      aria-disabled={Boolean(disabled || loading)}
      aria-busy={Boolean(loading)}
      disabled={disabled || loading}
      onPress={onPress}
      haptic
      style={[{ minHeight: size, alignSelf: 'stretch', justifyContent: 'center' }, style]}
    >
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 8, bottom: 0, start: size / 2, end: 0, flexDirection: 'row', transformOrigin: isRTL ? '100% 50%' : '0% 50%' }, strip]}>
        <View style={{ flex: 1, backgroundColor: gauze.face }}>
          <Stitches style={{ top: 5, start: size / 2 + 6, end: 8 }} />
          <Stitches style={{ bottom: 5, start: size / 2 - 4, end: 0 }} />
        </View>
        <Svg width={TIP + 1} height="100%" viewBox={`0 0 ${TIP + 1} 10`} preserveAspectRatio="none" style={{ marginStart: -1 }} aria-hidden>
          <Path d={isRTL ? `M${TIP + 1} 0H${TIP}L0 10H${TIP + 1}Z` : `M0 0H1L${TIP + 1} 10H0Z`} fill={gauze.face} />
        </Svg>
      </Animated.View>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', bottom: 0, start: 0 }, turn]}>
        <HoverTurn>
          <Roll size={size} spin={loading} edge={edge} />
        </HoverTurn>
      </Animated.View>
      <Animated.View style={[{ minHeight: size - 8, marginTop: 8, paddingVertical: 10, paddingStart: size + 6, paddingEnd: TIP + 12, alignItems: 'center', justifyContent: 'center' }, text]}>
        <Text variant="body" weight="semibold" align="center" style={{ color: gauze.ink }}>
          {label}
        </Text>
      </Animated.View>
    </PressableScale>
  );
}

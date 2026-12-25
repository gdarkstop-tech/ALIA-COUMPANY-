import { radii, spacing, touchTarget } from '@ghayarly/tokens';
import { ActivityIndicator, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@/providers/theme';
import { Icon, type IconName } from './Icon';
import { PressableScale } from './Pressable';
import { Text } from './Text';

/**
 * primary   — the ONE main action of a screen, in the action orange. At size `sm` (repeated in lists) it takes the
 *             role colour instead, so a list never turns orange.
 * accent    — the same orange at every size.
 * secondary — outlined, for everything next to the main action.
 */
type Variant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger' | 'soft';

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
};

export function Button({ label, onPress, variant = 'primary', size = 'lg', icon, iconEnd, loading, disabled, fullWidth = true, style, testID, accessibilityHint }: ButtonProps) {
  const { colors } = useTheme();
  const palette: Record<Variant, { bg: string; fg: keyof typeof colors; border?: string }> = {
    primary: size === 'sm' ? { bg: colors.primary, fg: 'textOnPrimary' } : { bg: colors.accent, fg: 'textOnAccent' },
    accent: { bg: colors.accent, fg: 'textOnAccent' },
    secondary: { bg: 'transparent', fg: 'text', border: colors.borderStrong },
    ghost: { bg: 'transparent', fg: 'primary' },
    danger: { bg: colors.dangerSoft, fg: 'danger' },
    soft: { bg: colors.primarySoft, fg: 'primarySoftText' },
  };
  const p = palette[variant];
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

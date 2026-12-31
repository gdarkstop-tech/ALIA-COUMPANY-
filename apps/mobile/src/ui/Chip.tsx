import { radii, spacing } from '@ghayarly/tokens';
import { useTheme } from '@/providers/theme';
import { Icon, type IconName } from './Icon';
import { glide, useMotionOn } from './motion';
import { PressableScale } from './Pressable';
import { Text } from './Text';

export function Chip({ label, selected, onPress, icon, testID }: { label: string; selected?: boolean; onPress?: () => void; icon?: IconName; testID?: string }) {
  const { colors } = useTheme();
  const on = useMotionOn();
  return (
    <PressableScale
      testID={testID}
      accessibilityRole={selected === undefined ? 'button' : 'checkbox'}
      {...(selected === undefined ? {} : { 'aria-checked': selected, accessibilityState: { checked: selected } })}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        minHeight: 44,
        maxWidth: '100%',
        paddingHorizontal: spacing.lg,
        borderRadius: radii.md,
        // Selected = filled with the role colour, never a clinical colour.
        backgroundColor: selected ? colors.primary : 'transparent',
        borderWidth: 1,
        borderColor: selected ? colors.primary : colors.borderStrong,
        ...(on ? (glide('backgroundColor', 200) as object) : null),
      }}
    >
      {icon ? <Icon name={icon} size={16} tint={selected ? colors.textOnPrimary : colors.textSecondary} /> : null}
      <Text variant="footnote" weight="medium" style={{ flexShrink: 1, color: selected ? colors.textOnPrimary : colors.text }}>
        {label}
      </Text>
    </PressableScale>
  );
}

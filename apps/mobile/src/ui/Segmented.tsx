import { spacing } from '@ghayarly/tokens';
import { View } from 'react-native';
import { useTheme } from '@/providers/theme';
import { PressableScale } from './Pressable';
import { Text } from './Text';

/** Tabs on a hairline; a strip of gauze under the open one. */
export function Segmented<T extends string>({ options, value, onChange, testID }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; testID?: string }) {
  const { colors } = useTheme();
  return (
    <View testID={testID} accessibilityRole="tablist" style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.borderStrong }}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <PressableScale
            key={o.value}
            testID={testID ? `${testID}-${o.value}` : undefined}
            accessibilityRole="tab"
            aria-selected={active}
            onPress={() => onChange(o.value)}
            scaleTo={0.99}
            style={{ flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xs }}
          >
            <Text variant="callout" weight={active ? 'semibold' : 'regular'} color={active ? 'primary' : 'textTertiary'} align="center">
              {o.label}
            </Text>
            <View style={{ position: 'absolute', bottom: -2, start: spacing.sm, end: spacing.sm, height: 3, backgroundColor: active ? colors.accent : 'transparent' }} />
          </PressableScale>
        );
      })}
    </View>
  );
}

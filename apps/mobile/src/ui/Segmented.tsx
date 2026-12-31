import { spacing } from '@ghayarly/tokens';
import { useState } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { glide, useMotionOn } from './motion';
import { PressableScale } from './Pressable';
import { Text } from './Text';

/** Tabs on a hairline; a strip of gauze under the open one, which slides to the next. */
export function Segmented<T extends string>({ options, value, onChange, testID }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; testID?: string }) {
  const { colors } = useTheme();
  const { isRTL } = useI18n();
  const on = useMotionOn();
  const [width, setWidth] = useState(0);
  const each = width / options.length;
  const open = options.findIndex((o) => o.value === value);
  return (
    <View testID={testID} accessibilityRole="tablist" onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.borderStrong }}>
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
          </PressableScale>
        );
      })}
      {width && open >= 0 ? (
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', bottom: -2, start: spacing.sm, width: each - 2 * spacing.sm, height: 3, backgroundColor: colors.accent, transform: [{ translateX: each * open * (isRTL ? -1 : 1) }] }, on ? glide('transform', 320) : null]} />
      ) : null}
    </View>
  );
}

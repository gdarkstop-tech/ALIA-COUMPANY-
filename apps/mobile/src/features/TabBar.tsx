import { gauze, typography } from '@ghayarly/tokens';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { View, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/providers/theme';
import { Grow, Icon, type IconName } from '@/ui';

/** Shared, calm tab bar styling for the patient and clinician experiences. */
export function useTabScreenOptions(): ComponentProps<typeof Tabs>['screenOptions'] {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return {
    headerShown: false,
    tabBarActiveTintColor: colors.primary,
    tabBarInactiveTintColor: colors.textTertiary,
    tabBarStyle: {
      backgroundColor: colors.backgroundElevated,
      borderTopColor: colors.border,
      height: 76 + insets.bottom,
      paddingTop: 8,
      paddingBottom: Math.max(insets.bottom, 8),
    },
    // The navigator draws this text itself: 21 leaves room for a hamza above (see glyphOverflow).
    tabBarLabelStyle: { fontFamily: typography.fontFamily.medium, fontSize: typography.size.micro, lineHeight: 21 },
    sceneStyle: { backgroundColor: colors.background },
  };
}

/** Tab icon; a short strip of gauze is stuck on the edge of the bar above the open tab. Opening a tab brings its icon to life. */
function TabIcon({ name, color, focused }: { name: IconName; color: ColorValue; focused: boolean }) {
  return (
    <View style={{ alignItems: 'center' }}>
      {focused ? (
        <Grow ms={360} style={{ position: 'absolute', top: -16, width: 34, height: 4, backgroundColor: gauze.face }} />
      ) : null}
      <Icon name={name} size={24} weight={focused ? 2 : 1.5} tint={String(color)} alive={focused} />
    </View>
  );
}

export function tabIcon(name: IconName) {
  return ({ color, focused }: { color: ColorValue; focused: boolean }) => <TabIcon name={name} color={color} focused={focused} />;
}

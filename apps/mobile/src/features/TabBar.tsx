import { gauze, typography } from '@ghayarly/tokens';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { useWindowDimensions, View, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/providers/theme';
import { Grow, Icon, Text, type IconName } from '@/ui';

/** Shared, calm tab bar styling for the patient and clinician experiences. With more places in the bar the words get a little smaller. */
export function useTabScreenOptions(places = 5): ComponentProps<typeof Tabs>['screenOptions'] {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const each = useWindowDimensions().width / places;
  return {
    headerShown: false,
    tabBarActiveTintColor: colors.primary,
    tabBarInactiveTintColor: colors.textTertiary,
    tabBarStyle: {
      backgroundColor: colors.backgroundElevated,
      borderTopColor: colors.border,
      height: 76 + insets.bottom,
      // The first and last words are a little wider than their places: kept inside the bar, or a phone's browser makes the whole page wider.
      overflow: 'hidden',
      paddingTop: 8,
      paddingBottom: Math.max(insets.bottom, 8),
    },
    // Our own text: the navigator's is cut short inside its padding, and a place's name is never cut.
    tabBarLabel: ({ color, children }) => (
      <Text variant="micro" weight="medium" align="center" numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ color, fontSize: each < 64 ? 11 : each < 72 ? 12 : typography.size.micro, lineHeight: 21, width: each + 8, maxWidth: each + 8 }}>
        {children}
      </Text>
    ),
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

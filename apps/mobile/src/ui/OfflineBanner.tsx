import { spacing } from '@ghayarly/tokens';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOnline } from '@/lib/network';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { Icon } from './Icon';
import { Text } from './Text';

/** Shown on every screen while the phone has no connection. */
export function OfflineBanner() {
  const online = useOnline();
  const { colors } = useTheme();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  if (online) return null;
  return (
    <View
      testID="offline-banner"
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, backgroundColor: colors.warningSoft, paddingTop: insets.top + 8, paddingBottom: 8, paddingHorizontal: spacing.lg }}
    >
      <Icon name="wifi-off" size={14} color="warning" />
      <Text variant="caption" weight="medium" color="warning">{t('errors.offline')}</Text>
    </View>
  );
}

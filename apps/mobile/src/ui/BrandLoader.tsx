import { spacing } from '@ghayarly/tokens';
import { View } from 'react-native';
import { useI18n } from '@/providers/i18n';
import { Roll } from './brand';
import { Text } from './Text';

/** A roll of gauze unwinding. Announced as a progress indicator; with Reduce Motion on it stays still and breathes. */
export function BrandLoader({ size = 52, label, showLabel = false, testID }: { size?: number; label?: string; showLabel?: boolean; testID?: string }) {
  const { t } = useI18n();
  const text = label ?? t('common.loading');
  return (
    <View testID={testID ?? 'brand-loader'} accessible accessibilityRole="progressbar" accessibilityLabel={text} style={{ alignItems: 'center', gap: spacing.md }}>
      <Roll size={size} spin />
      {showLabel ? <Text variant="footnote" color="textSecondary">{text}</Text> : null}
    </View>
  );
}

import { spacing, typography } from '@ghayarly/tokens';
import { View } from 'react-native';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { Text } from '../Text';
import { Wordmark } from './BrandMark';

/** The mark with the Alia Group endorsement under it. TetraSol never appears here: it belongs to the store. */
export function Lockup({ inverse, compact }: { inverse?: boolean; compact?: boolean }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  return (
    <View style={{ alignItems: 'center', gap: compact ? spacing.sm : spacing.md }} accessibilityRole="header" accessibilityLabel={`${t('app.name')} — ${t('app.nameSecondary')}. ${t('app.endorsement')}`}>
      <Wordmark width={compact ? 168 : 216} inverse={inverse} />
      <Text variant="micro" weight="semibold" align="center" style={{ color: inverse ? colors.ornament : colors.brass, letterSpacing: typography.letterSpacing.eyebrow, textTransform: 'uppercase' }}>
        {t('app.endorsement')}
      </Text>
    </View>
  );
}

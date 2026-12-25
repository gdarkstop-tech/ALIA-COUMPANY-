import { listSeparator } from '@ghayarly/i18n';
import { cityName, type ProviderCard as Card } from '@ghayarly/shared';
import { spacing } from '@ghayarly/tokens';
import { View } from 'react-native';
import { money } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { Badge, Portrait, PressableScale, RatingLine, Text, type Tone } from '@/ui';

export function availabilityTone(status: string, accepting: boolean): Tone {
  if (status === 'FULLY_BOOKED') return 'warning';
  if (status === 'AWAY') return 'neutral';
  if (status === 'EXISTING_PATIENTS_ONLY') return 'info';
  return accepting ? 'success' : 'neutral';
}

/** A doctor or nurse in a list: portrait, what they do and where, what patients say, the price. */
export function ProviderRow({ p, onPress }: { p: Card; onPress: () => void }) {
  const { t, pickL, locale } = useI18n();
  const { colors } = useTheme();
  const name = pickL(p, 'displayName');
  const open = p.acceptingNewPatients && p.availabilityStatus !== 'AWAY' && p.availabilityStatus !== 'FULLY_BOOKED';
  return (
    <PressableScale onPress={onPress} scaleTo={0.99} accessibilityRole="button" testID={`provider-card-${p.userId}`} accessibilityLabel={name} style={{ flexDirection: 'row', gap: spacing.xl, alignItems: 'center', paddingVertical: spacing.lg, paddingStart: 4 }}>
      <Portrait name={name} photoId={p.photoId} width={62} height={78} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="title3" numberOfLines={2}>{name}</Text>
        <Text variant="footnote" color="textSecondary">
          {p.specialty ? t(`specialty.${p.specialty as 'GENERAL_SURGERY'}`) : t('roles.NURSE')}{listSeparator(locale)}{cityName(p.city, locale)}
        </Text>
        {p.rating ? <RatingLine average={p.rating.average} count={p.rating.count} /> : <Text variant="footnote" color="textTertiary">{t('common.yearsExperience', { count: p.yearsExperience })}</Text>}
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: open ? colors.success : colors.warning }} />
            <Text variant="caption" color="textTertiary">{t(`availability.${p.availabilityStatus as 'AWAY'}`)}</Text>
          </View>
          {p.isDemo ? <Badge label={t('app.demoBadge')} tone="demo" /> : null}
        </View>
      </View>
      <View style={{ alignItems: 'flex-end', gap: spacing.xs }}>
        <Text variant="callout" weight="semibold" color="accentText">{t('care.book')}</Text>
        {p.feePiasters !== null ? <Text variant="footnote" color="textTertiary" tabular>{money(p.feePiasters, locale)}</Text> : null}
      </View>
    </PressableScale>
  );
}

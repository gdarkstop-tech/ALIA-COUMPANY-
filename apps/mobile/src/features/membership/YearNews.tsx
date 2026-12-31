import { radii, spacing } from '@ghayarly/tokens';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { prefs } from '@/lib/storage';
import { useI18n } from '@/providers/i18n';
import { useMe } from '@/providers/session';
import { useTheme } from '@/providers/theme';
import { Icon, PressableScale, Text } from '@/ui';
import { isYearNews, useMembership } from './hooks';

/** On the home page for some weeks after a year with us is complete, until it is closed. */
export function YearNews() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const me = useMe().data;
  const m = useMembership().data;
  // Unknown until the phone's own note is read, so that a closed one never flashes.
  const [closed, setClosed] = useState(true);
  const key = m && me ? `year-news:${me.user.id}:${m.years}` : null;
  useEffect(() => {
    if (key) void prefs.get(key, false).then(setClosed);
  }, [key]);
  if (!m || !key || closed || !isYearNews(m)) return null;
  return (
    <View testID="year-news" style={{ flexDirection: 'row', alignItems: 'center', borderRadius: radii.lg, backgroundColor: colors.primarySoft }}>
      <PressableScale testID="year-news-open" accessibilityRole="button" onPress={() => router.push('/settings/membership')} scaleTo={0.99} style={{ flex: 1, minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingStart: spacing.lg, paddingVertical: spacing.sm }}>
        <Icon name="award" size={26} color="primary" alive />
        <View style={{ flex: 1 }}>
          <Text variant="callout" weight="semibold">{t('membership.done', { count: m.years })}</Text>
          <Text variant="footnote" color="textSecondary">{t('membership.doneBody')}</Text>
        </View>
      </PressableScale>
      <PressableScale testID="year-news-close" accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={() => { setClosed(true); void prefs.set(key, true); }} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="x" size={20} color="textSecondary" />
      </PressableScale>
    </View>
  );
}

import { View } from 'react-native';
import { useI18n } from '@/providers/i18n';
import { useResetTo } from '@/providers/session';
import { useTheme } from '@/providers/theme';
import { EmptyState } from '@/ui';

/** An address that leads nowhere, such as an old or cut link. */
export default function NotFound() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const resetTo = useResetTo();
  return (
    <View testID="page-not-found" role="main" style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.background }}>
      <EmptyState icon="search" title={t('errors.pageNotFound')} body={t('errors.pageNotFoundBody')} actionLabel={t('errors.goHome')} onAction={() => resetTo('/')} />
    </View>
  );
}

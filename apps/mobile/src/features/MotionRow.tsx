import { useReducedMotion } from 'react-native-reanimated';
import { useI18n } from '@/providers/i18n';
import { usePreferences } from '@/providers/preferences';
import { ListRow, Switch } from '@/ui';

/** Turns the movement of the whole app on or off. When the phone itself asks for less, that decides, and the row says so. */
export function MotionRow() {
  const { t } = useI18n();
  const { motionOn, setMotionOn } = usePreferences();
  const byPhone = useReducedMotion();
  return (
    <ListRow
      icon="play"
      title={t('me.motion')}
      subtitle={t(byPhone ? 'me.motionByPhone' : 'me.motionHint')}
      trailing={<Switch testID="motion-switch" accessibilityLabel={t('me.motion')} value={motionOn && !byPhone} disabled={byPhone} onValueChange={setMotionOn} />}
    />
  );
}

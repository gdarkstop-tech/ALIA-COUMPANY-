import { spacing } from '@ghayarly/tokens';
import { useMemo } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useI18n } from '@/providers/i18n';
import { Pad, Tape } from './brand';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { Moment, play, Rise, useMotionOn, usePop, useTurn, Wipe, type Keyframes } from './motion';
import { Text } from './Text';

/** Nothing here yet: a clean gauze pad, what will appear, and the one useful next step. The pad is put down, then taped. */
export function EmptyState({ icon = 'inbox', title, body, actionLabel, onAction, compact, testID }: { icon?: IconName; title: string; body?: string; actionLabel?: string; onAction?: () => void; compact?: boolean; testID?: string }) {
  const { isRTL } = useI18n();
  const [w, h] = compact ? [58, 66] : [112, 132];
  const delay = useTurn();
  const pad = usePop(delay, 460);
  const moment = useMemo(() => ({ delay: delay + 260, run: true }), [delay]);
  return (
    <View testID={testID} style={{ alignItems: 'center', gap: spacing.md, paddingVertical: compact ? spacing.lg : spacing['3xl'], paddingHorizontal: spacing.lg }}>
      <Animated.View style={[{ width: w, height: h }, pad]}>
        <Pad width={w} height={h}>
          <Moment.Provider value={moment}>
            <Icon name={icon} size={compact ? 24 : 38} weight={compact ? 1.5 : 1.3} color="primary" alive />
          </Moment.Provider>
        </Pad>
        {compact ? null : (
          <Wipe from={isRTL ? 'right' : 'left'} ms={560} delay={delay + 420} style={{ position: 'absolute', bottom: 12, left: -14, right: -14 }}>
            <Tape height={16} />
          </Wipe>
        )}
      </Animated.View>
      <Rise style={{ alignItems: 'center', gap: spacing.xs, marginTop: spacing.xs }}>
        <Text variant={compact ? 'body' : 'title2'} weight={compact ? 'semibold' : undefined} align="center">
          {title}
        </Text>
        {body ? (
          <Text variant="callout" color="textTertiary" align="center" style={{ maxWidth: 340 }}>
            {body}
          </Text>
        ) : null}
      </Rise>
      {actionLabel && onAction ? <Button label={actionLabel} onPress={onAction} variant={compact ? 'secondary' : 'primary'} size="md" fullWidth={false} style={{ alignSelf: 'center' }} /> : null}
    </View>
  );
}

const DRIFT: Keyframes = { '0%': { transform: [{ translateX: 0 }] }, '20%': { transform: [{ translateX: -7 }] }, '45%': { transform: [{ translateX: 6 }] }, '70%': { transform: [{ translateX: -3 }] }, '100%': { transform: [{ translateX: 0 }] } };

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useI18n();
  const on = useMotionOn();
  return (
    <View accessibilityRole="alert" style={{ alignItems: 'center', gap: spacing.md, paddingVertical: spacing['3xl'] }}>
      <Animated.View style={on ? play(DRIFT, { ms: 900, delay: 120, ease: 'inOut' }) : null}>
        <Icon name="cloud-off" size={36} weight={1.3} color="danger" />
      </Animated.View>
      <Text variant="callout" align="center" color="textSecondary" style={{ maxWidth: 320 }}>
        {message}
      </Text>
      {onRetry ? <Button label={t('common.retry')} onPress={onRetry} variant="secondary" size="md" fullWidth={false} icon="refresh-cw" /> : null}
    </View>
  );
}

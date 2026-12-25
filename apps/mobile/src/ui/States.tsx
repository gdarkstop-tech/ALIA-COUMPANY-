import { radii, spacing } from '@ghayarly/tokens';
import { useEffect } from 'react';
import { View, type DimensionValue } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { Pad, Tape } from './brand';
import { BrandLoader } from './BrandLoader';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

/** Nothing here yet: a clean gauze pad, what will appear, and the one useful next step. */
export function EmptyState({ icon = 'inbox', title, body, actionLabel, onAction, compact, testID }: { icon?: IconName; title: string; body?: string; actionLabel?: string; onAction?: () => void; compact?: boolean; testID?: string }) {
  const [w, h] = compact ? [58, 66] : [112, 132];
  return (
    <View testID={testID} style={{ alignItems: 'center', gap: spacing.md, paddingVertical: compact ? spacing.lg : spacing['3xl'], paddingHorizontal: spacing.lg }}>
      <View style={{ width: w, height: h }}>
        <Pad width={w} height={h}>
          <Icon name={icon} size={compact ? 24 : 38} weight={compact ? 1.5 : 1.3} color="primary" />
        </Pad>
        {compact ? null : <Tape height={16} style={{ position: 'absolute', bottom: 12, left: -14, right: -14 }} />}
      </View>
      <View style={{ alignItems: 'center', gap: spacing.xs, marginTop: spacing.xs }}>
        <Text variant={compact ? 'body' : 'title2'} weight={compact ? 'semibold' : undefined} align="center">
          {title}
        </Text>
        {body ? (
          <Text variant="callout" color="textTertiary" align="center" style={{ maxWidth: 340 }}>
            {body}
          </Text>
        ) : null}
      </View>
      {actionLabel && onAction ? <Button label={actionLabel} onPress={onAction} variant={compact ? 'secondary' : 'primary'} size="md" fullWidth={false} style={{ alignSelf: 'center' }} /> : null}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useI18n();
  return (
    <View accessibilityRole="alert" style={{ alignItems: 'center', gap: spacing.md, paddingVertical: spacing['3xl'] }}>
      <Icon name="cloud-off" size={36} weight={1.3} color="danger" />
      <Text variant="callout" align="center" color="textSecondary" style={{ maxWidth: 320 }}>
        {message}
      </Text>
      {onRetry ? <Button label={t('common.retry')} onPress={onRetry} variant="secondary" size="md" fullWidth={false} icon="refresh-cw" /> : null}
    </View>
  );
}

export function Skeleton({ height = 16, width = '100%', radius = radii.sm }: { height?: number; width?: DimensionValue; radius?: number }) {
  const { colors } = useTheme();
  const o = useSharedValue(0.55);
  useEffect(() => {
    o.value = withRepeat(withTiming(1, { duration: 900 }), -1, true);
  }, [o]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ height, width, borderRadius: radius, backgroundColor: colors.skeleton }, style]} />;
}

export function CardSkeleton({ lines = 3 }: { lines?: number }) {
  const { colors } = useTheme();
  return (
    <View accessibilityLabel="Loading" style={{ backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.xl, gap: spacing.md, borderWidth: 1, borderColor: colors.border }}>
      <Skeleton height={20} width="45%" />
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} height={12} width={i === lines - 1 ? '60%' : '100%'} />
      ))}
    </View>
  );
}

/** Whole-screen loading: the unwinding roll, centred, with its label. */
export function LoadingScreen() {
  return (
    <View testID="loading-screen" style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: spacing['4xl'] }}>
      <BrandLoader size={60} showLabel />
    </View>
  );
}

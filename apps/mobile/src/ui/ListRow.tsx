import { spacing, touchTarget } from '@ghayarly/tokens';
import { Children, isValidElement, useMemo, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { useTheme } from '@/providers/theme';
import { RollEnd } from './brand/Details';
import { Icon, type IconName } from './Icon';
import { Grow, Moment, play, useInView, useMotionOn, useTurn, type Keyframes } from './motion';
import { PressableScale } from './Pressable';
import { Text } from './Text';

type Props = {
  title: string;
  subtitle?: string;
  icon?: IconName;
  leading?: ReactNode;
  trailing?: ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  testID?: string;
  danger?: boolean;
};

export function ListRow({ title, subtitle, icon, leading, trailing, onPress, chevron = Boolean(onPress), testID, danger }: Props) {
  const body = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg, minHeight: touchTarget.comfortable, paddingVertical: spacing.sm }}>
      {leading ?? (icon ? <Icon name={icon} size={24} color={danger ? 'danger' : 'primary'} alive /> : null)}
      <View style={{ flex: 1 }}>
        <Text variant="body" weight="medium" color={danger ? 'danger' : 'text'}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="footnote" color="textTertiary">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing ? <View>{trailing}</View> : null}
      {chevron ? <Icon name="chevron-right" size={20} color="textTertiary" /> : null}
    </View>
  );
  return onPress ? (
    <PressableScale testID={testID} accessibilityRole="button" accessibilityLabel={title} onPress={onPress} scaleTo={0.99}>
      {body}
    </PressableScale>
  ) : (
    <View testID={testID}>{body}</View>
  );
}

export function Divider() {
  const { colors } = useTheme();
  return <View style={{ height: 1, backgroundColor: colors.divider }} />;
}

const COME: Keyframes = { from: { opacity: 0, transform: [{ translateY: 10 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } };

/** One row: its line is drawn like a thread, the row comes in, and the marks in it start after that. */
function Row({ children, first, run }: { children: ReactNode; first: boolean; run: boolean }) {
  const { colors } = useTheme();
  const on = useMotionOn();
  const delay = useTurn();
  const moment = useMemo(() => ({ delay, run }), [delay, run]);
  return (
    <>
      {first ? null : <Grow delay={delay} ms={520} style={{ height: 1, backgroundColor: colors.divider }} />}
      <Moment.Provider value={moment}>
        <Animated.View style={on ? play(COME, { ms: 380, delay }) : null}>{children}</Animated.View>
      </Moment.Provider>
    </>
  );
}

/** A list drawn straight on the page: hairlines between the rows, no box around them. `end`: a roll of gauze closes a list that is the whole page. */
export function Rows({ children, style, testID, end }: { children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string; end?: boolean }) {
  const rows = Children.toArray(children);
  const { ref, onLayout, seen } = useInView();
  return (
    <View ref={ref} onLayout={onLayout} testID={testID} style={style}>
      {rows.map((row, i) => (
        <Row key={(isValidElement(row) && row.key) || i} first={!i} run={seen}>
          {row}
        </Row>
      ))}
      {end ? <RollEnd /> : null}
    </View>
  );
}

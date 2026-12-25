import { spacing, touchTarget } from '@ghayarly/tokens';
import { Children, Fragment, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@/providers/theme';
import { Icon, type IconName } from './Icon';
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
      {leading ?? (icon ? <Icon name={icon} size={24} color={danger ? 'danger' : 'primary'} /> : null)}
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

/** A list drawn straight on the page: hairlines between the rows, no box around them. */
export function Rows({ children, style, testID }: { children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  const rows = Children.toArray(children);
  return (
    <View testID={testID} style={style}>
      {rows.map((row, i) => (
        <Fragment key={i}>
          {i ? <Divider /> : null}
          {row}
        </Fragment>
      ))}
    </View>
  );
}

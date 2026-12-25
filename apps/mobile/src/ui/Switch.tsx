import { Switch as RNSwitch, type SwitchProps } from 'react-native';
import { useTheme } from '@/providers/theme';

/** On/off control in the app's colours: "on" is navy by day and orange at night, where navy is the ground. The browser build needs its "on" thumb colour under a name of its own. */
export function Switch({ trackColor, ...rest }: Omit<SwitchProps, 'thumbColor' | 'ios_backgroundColor'>) {
  const { colors, scheme } = useTheme();
  const thumb = { thumbColor: '#FFFFFF', activeThumbColor: '#FFFFFF' };
  return <RNSwitch {...rest} {...thumb} trackColor={{ true: scheme === 'dark' ? colors.accent : colors.primary, false: colors.borderControl, ...trackColor }} ios_backgroundColor={colors.borderControl} />;
}

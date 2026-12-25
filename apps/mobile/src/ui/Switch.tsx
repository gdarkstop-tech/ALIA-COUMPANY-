import { Switch as RNSwitch, type SwitchProps } from 'react-native';
import { useTheme } from '@/providers/theme';

/** On/off control in the app's colours. The browser build needs its "on" thumb colour under a name of its own. */
export function Switch({ trackColor, ...rest }: Omit<SwitchProps, 'thumbColor' | 'ios_backgroundColor'>) {
  const { colors } = useTheme();
  const thumb = { thumbColor: '#FFFFFF', activeThumbColor: '#FFFFFF' };
  return <RNSwitch {...rest} {...thumb} trackColor={{ true: colors.primary, false: colors.borderControl, ...trackColor }} ios_backgroundColor={colors.borderControl} />;
}

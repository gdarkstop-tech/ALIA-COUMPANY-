import { Platform } from 'react-native';

/**
 * A place counted from the left edge in both languages, for drawings that mirror themselves. The parent needs
 * `direction: 'ltr'`. (On a phone set to Arabic `left` means right, and in the browser `start` does.)
 */
export const fromLeft = (n: number) => (Platform.OS === 'web' ? { left: n } : { start: n });

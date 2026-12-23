import { createContext, useSyncExternalStore } from 'react';
import { Keyboard } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** True inside a tab layout, where the tab bar already covers the system bar. */
export const InsideTabs = createContext(false);

function subscribe(onChange: () => void) {
  const subs = [Keyboard.addListener('keyboardDidShow', onChange), Keyboard.addListener('keyboardDidHide', onChange)];
  return () => subs.forEach((s) => s.remove());
}

/**
 * Space to keep free at the bottom of a screen or sheet: the Android navigation buttons or the iPhone home
 * indicator. The app draws behind them (edge to edge), so without it the last button sits under them.
 * The open keyboard already covers that area.
 */
export function useBottomInset(): number {
  const insets = useSafeAreaInsets();
  const keyboardOpen = useSyncExternalStore(subscribe, () => Keyboard.isVisible(), () => false);
  return keyboardOpen ? 0 : insets.bottom;
}

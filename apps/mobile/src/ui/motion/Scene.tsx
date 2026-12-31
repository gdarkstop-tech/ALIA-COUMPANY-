import { createContext, Fragment, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Dimensions, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import { DECORATIVE } from '../brand/svg';
import { useMotionOn } from './motion';

/** What the page that scrolls tells the scenes on it. */
export type Viewport = { watch: (look: () => void) => () => void };
export const ViewportContext = createContext<Viewport | null>(null);

/** The tab bar covers this much of the window at the bottom. */
const COVERED = 84;

/** True from the first moment the piece is on the visible part of the screen. */
export function useInView() {
  const ref = useRef<View>(null);
  const viewport = useContext(ViewportContext);
  const [seen, setSeen] = useState(false);
  const look = useCallback(() => {
    ref.current?.measureInWindow((_x, y, _w, h) => {
      // Not measured, or on a tab that is not open: ask again at the next chance.
      if (!h) return;
      const middle = y + Math.min(h, 90) * 0.6;
      if (middle < Dimensions.get('window').height - COVERED && y + h > 0) setSeen(true);
    });
  }, []);
  useEffect(() => {
    if (seen) return;
    // A place that does not scroll (a sheet, a fixed page) is always in view.
    if (!viewport) {
      const id = setTimeout(() => setSeen(true), 0);
      return () => clearTimeout(id);
    }
    const stop = viewport.watch(look);
    const id = setTimeout(look, 80);
    return () => {
      stop();
      clearTimeout(id);
    };
  }, [seen, viewport, look]);
  return { ref, onLayout: look, seen };
}

/**
 * A small moving picture that shows what a part of the page is about. It waits until it is in view, plays once and
 * rests; pressing it plays it again. It says nothing the text beside it does not say, so a screen reader skips it.
 */
export function Scene({ height, style, children }: { height: number; style?: StyleProp<ViewStyle>; children: (scene: { run: boolean; width: number }) => ReactNode }) {
  const on = useMotionOn();
  const { ref, onLayout, seen } = useInView();
  const [width, setWidth] = useState(0);
  const [round, setRound] = useState(0);
  return (
    <View
      ref={ref}
      {...DECORATIVE}
      onLayout={(e) => {
        setWidth(Math.round(e.nativeEvent.layout.width));
        onLayout();
      }}
      style={[{ height }, style]}
    >
      <Pressable focusable={false} tabIndex={-1} disabled={!on} onPress={() => setRound((n) => n + 1)} style={{ flex: 1 }}>
        {width ? <Fragment key={round}>{children({ run: seen, width })}</Fragment> : null}
      </Pressable>
    </View>
  );
}

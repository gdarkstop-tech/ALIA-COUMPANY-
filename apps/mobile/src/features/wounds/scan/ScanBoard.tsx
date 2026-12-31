import { scanCurve, type ScanCircle, type ScanPoint } from '@ghayarly/shared';
import { radii } from '@ghayarly/tokens';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, View, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { DrawnPath, play, useMotionOn, type Keyframes } from '@/ui';
import { DECORATIVE, useSvgId } from '@/ui/brand/svg';
import { fromLeft } from '@/ui/fromLeft';
import { WoundPhoto } from '../WoundPhoto';

/** What the finger moves on the photo: a circle (around the wound or the coin), the points of the line, or the two ends of a known length. */
export type Aim =
  | { kind: 'CIRCLE'; circle: ScanCircle; onCircle: (c: ScanCircle) => void }
  | { kind: 'LINE'; onPoint: (index: number, p: ScanPoint) => void }
  | { kind: 'ENDS'; ends: [ScanPoint, ScanPoint]; round: boolean; onEnd: (index: 0 | 1, p: ScanPoint) => void }
  | { kind: 'NONE' };

type Props = { imageId: string; label: string; aspect: number; aim: Aim; outline: ScanPoint[] | null; /** The app is looking for an edge inside the circle. */ searching?: boolean };

const SWEEP: Keyframes = { from: { transform: [{ translateY: '-100%' }] }, to: { transform: [{ translateY: '260%' }] } };
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const path = (pts: { x: number; y: number }[]) => `${pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('')}Z`;
const REACH = 34;
const LOUPE = 112;
const ZOOM = 2.6;

/**
 * The photo with what is drawn on it. Places are kept as shares of the photo (0–1), so the same line fits on every screen.
 * Under the finger the photo cannot be seen: while a point moves, a magnifier in the far corner shows the place.
 */
export function ScanBoard({ imageId, label, aspect, aim, outline, searching }: Props) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const on = useMotionOn();
  const id = useSvgId('scan');
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [held, setHeld] = useState<ScanPoint | null>(null);
  const [touched, setTouched] = useState(false);
  const live = useRef({ aim, outline, size });
  live.current = { aim, outline, size };
  const grip = useRef<{ start: ScanPoint; move: (p: ScanPoint) => void } | null>(null);

  // The line the app proposed is drawn once; the moment the person moves a point it only follows the finger.
  useEffect(() => {
    if (!outline) setTouched(false);
  }, [outline]);

  const responder = useMemo(() => {
    const take = (px: number, py: number) => {
      const { aim: a, outline: line, size: s } = live.current;
      const far = (p: ScanPoint) => Math.hypot(p.x * s.w - px, p.y * s.h - py);
      if (a.kind === 'CIRCLE') {
        const c = a.circle;
        const edge = { x: c.x + (c.r * s.h) / s.w, y: c.y };
        if (far(edge) < REACH) return { start: edge, move: (p: ScanPoint) => a.onCircle({ ...c, r: Math.min(0.6, Math.max(0.03, Math.hypot((p.x - c.x) * s.w, (p.y - c.y) * s.h) / s.h)) }) };
        const start = far(c) < c.r * s.h ? { x: c.x, y: c.y } : { x: px / s.w, y: py / s.h };
        a.onCircle({ ...c, ...start });
        return { start, move: (p: ScanPoint) => a.onCircle({ ...c, x: clamp(p.x), y: clamp(p.y) }) };
      }
      const points = a.kind === 'LINE' ? (line ?? []) : a.kind === 'ENDS' ? a.ends : [];
      let [best, at] = [REACH, -1];
      points.forEach((p, i) => {
        if (far(p) < best) [best, at] = [far(p), i];
      });
      if (at < 0) return null;
      const set = (p: ScanPoint) => {
        const q = { x: clamp(p.x), y: clamp(p.y) };
        setHeld(q);
        const now = live.current.aim;
        if (now.kind === 'LINE') now.onPoint(at, q);
        else if (now.kind === 'ENDS') now.onEnd(at as 0 | 1, q);
      };
      setTouched(true);
      setHeld(points[at]!);
      return { start: points[at]!, move: set };
    };
    const end = () => {
      grip.current = null;
      setHeld(null);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => live.current.aim.kind !== 'NONE',
      onMoveShouldSetPanResponder: () => grip.current !== null,
      onPanResponderGrant: (e) => {
        grip.current = take(e.nativeEvent.locationX, e.nativeEvent.locationY);
      },
      onPanResponderMove: (_, g) => {
        const { w, h } = live.current.size;
        const k = grip.current;
        if (k && w) k.move({ x: k.start.x + g.dx / w, y: k.start.y + g.dy / h });
      },
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
    });
  }, []);

  const { w, h } = size;
  const px = (p: ScanPoint) => ({ x: p.x * w, y: p.y * h });
  const curve = outline && w ? path(scanCurve(outline).map(px)) : null;
  const around = outline ? 4 * (w + h) : 0;
  const circle = aim.kind === 'CIRCLE' ? { x: aim.circle.x * w, y: aim.circle.y * h, r: aim.circle.r * h } : null;
  const ends = aim.kind === 'ENDS' ? aim.ends.map(px) : null;
  const paper = '#FFFFFF';
  const ink = colors.accent;
  const line = (width: number) =>
    curve ? (
      <>
        <Path d={curve} fill={ink} fillOpacity={0.12} stroke={paper} strokeOpacity={0.9} strokeWidth={width + 3} strokeLinejoin="round" />
        {touched || !on ? (
          <Path d={curve} fill="none" stroke={ink} strokeWidth={width} strokeLinejoin="round" />
        ) : (
          <DrawnPath key={imageId} d={curve} fill="none" stroke={ink} strokeWidth={width} strokeLinejoin="round" length={around} ms={1500} />
        )}
      </>
    ) : null;
  const handle = (p: { x: number; y: number }, i: number, r = 8) => (
    <G key={i}>
      <Circle cx={p.x} cy={p.y} r={r} fill={paper} stroke={ink} strokeWidth={3} />
    </G>
  );
  const loupe = held && w > 0 && aim.kind !== 'CIRCLE' ? held : null;

  return (
    <View
      testID="scan-board"
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      accessible
      accessibilityLabel={`${label}. ${t(`scan.board_${aim.kind}`)}`}
      {...responder.panHandlers}
      style={[{ width: '100%', aspectRatio: aspect, borderRadius: radii.md, overflow: 'hidden', direction: 'ltr' }, Platform.OS === 'web' ? ({ touchAction: aim.kind === 'NONE' ? 'auto' : 'none', userSelect: 'none', cursor: aim.kind === 'NONE' ? 'auto' : 'crosshair' } as unknown as ViewStyle) : null]}
    >
      <View pointerEvents="none" style={{ width: '100%', height: '100%' }}>
        <WoundPhoto imageId={imageId} label={label} aspect={aspect} />
      </View>
      {w > 0 ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, width: w, height: h, ...fromLeft(0) }}>
          <Svg width={w} height={h} {...DECORATIVE}>
            {circle ? (
              <>
                <Path fillRule="evenodd" fill="#0B1B33" fillOpacity={0.5} d={`M0 0H${w}V${h}H0ZM${circle.x - circle.r} ${circle.y}a${circle.r} ${circle.r} 0 1 0 ${circle.r * 2} 0a${circle.r} ${circle.r} 0 1 0 ${-circle.r * 2} 0Z`} />
                <Circle cx={circle.x} cy={circle.y} r={circle.r} fill="none" stroke={paper} strokeWidth={5} />
                <Circle cx={circle.x} cy={circle.y} r={circle.r} fill="none" stroke={ink} strokeWidth={2.5} strokeDasharray={[9, 7]} />
                {searching ? null : handle({ x: circle.x + circle.r, y: circle.y }, 0, 10)}
              </>
            ) : null}
            {line(2.5)}
            {aim.kind === 'LINE' && outline ? outline.map((p, i) => handle(px(p), i, 6.5)) : null}
            {ends ? (
              <>
                {aim.kind === 'ENDS' && aim.round ? (
                  <Circle cx={(ends[0]!.x + ends[1]!.x) / 2} cy={(ends[0]!.y + ends[1]!.y) / 2} r={Math.hypot(ends[1]!.x - ends[0]!.x, ends[1]!.y - ends[0]!.y) / 2} fill="none" stroke={paper} strokeOpacity={0.9} strokeWidth={4} />
                ) : null}
                <Line x1={ends[0]!.x} y1={ends[0]!.y} x2={ends[1]!.x} y2={ends[1]!.y} stroke={paper} strokeWidth={5} />
                <Line x1={ends[0]!.x} y1={ends[0]!.y} x2={ends[1]!.x} y2={ends[1]!.y} stroke={ink} strokeWidth={2.5} />
                {ends.map((p, i) => handle(p, i, 9))}
              </>
            ) : null}
          </Svg>
          {searching && circle && on ? (
            <View style={{ position: 'absolute', overflow: 'hidden', width: circle.r * 2, height: circle.r * 2, borderRadius: circle.r, top: circle.y - circle.r, ...fromLeft(circle.x - circle.r) }}>
              <Animated.View style={[{ width: '100%', height: '40%' }, play(SWEEP, { ms: 1100, ease: 'inOut', times: Infinity, back: true })]}>
                <Svg width="100%" height="100%" preserveAspectRatio="none" {...DECORATIVE}>
                  <Defs>
                    <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor={ink} stopOpacity={0} />
                      <Stop offset="0.5" stopColor={ink} stopOpacity={0.55} />
                      <Stop offset="1" stopColor={ink} stopOpacity={0} />
                    </LinearGradient>
                  </Defs>
                  <Rect width="100%" height="100%" fill={`url(#${id})`} />
                </Svg>
              </Animated.View>
            </View>
          ) : null}
          {loupe ? (
            <View style={{ position: 'absolute', top: 10, width: LOUPE, height: LOUPE, borderRadius: LOUPE / 2, borderWidth: 3, borderColor: paper, overflow: 'hidden', backgroundColor: colors.surfaceMuted, ...fromLeft(loupe.x > 0.5 ? 10 : w - LOUPE - 10) }}>
              <View style={{ position: 'absolute', width: w * ZOOM, height: h * ZOOM, top: LOUPE / 2 - 3 - loupe.y * h * ZOOM, ...fromLeft(LOUPE / 2 - 3 - loupe.x * w * ZOOM) }}>
                <WoundPhoto imageId={imageId} label="" aspect={aspect} />
                <Svg width={w * ZOOM} height={h * ZOOM} viewBox={`0 0 ${w} ${h}`} style={{ position: 'absolute', top: 0, ...fromLeft(0) }} {...DECORATIVE}>
                  {curve ? <Path d={curve} fill="none" stroke={ink} strokeWidth={1.4} /> : null}
                </Svg>
              </View>
              <Svg width={LOUPE - 6} height={LOUPE - 6} style={{ position: 'absolute', top: 0, ...fromLeft(0) }} {...DECORATIVE}>
                <Line x1={LOUPE / 2 - 3} y1={LOUPE / 2 - 13} x2={LOUPE / 2 - 3} y2={LOUPE / 2 + 7} stroke={paper} strokeWidth={2} />
                <Line x1={LOUPE / 2 - 13} y1={LOUPE / 2 - 3} x2={LOUPE / 2 + 7} y2={LOUPE / 2 - 3} stroke={paper} strokeWidth={2} />
              </Svg>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

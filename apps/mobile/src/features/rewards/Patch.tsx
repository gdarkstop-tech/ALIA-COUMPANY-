import { gauze, padColors, walls } from '@ghayarly/tokens';
import { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { useTheme } from '@/providers/theme';
import { DrawnPath, Icon, Pop, type IconName } from '@/ui';

const BOX = 100;
const EDGE = 4;
const RADIUS = 22;
/** Where the thread goes: inside the edge of the cloth. */
const INSET = 13;
const SEWN = { stitch: 6.4, gap: 4.2 };

const A = INSET;
const B = BOX - INSET;
const R = RADIUS - (INSET - EDGE) * 0.6;
const HALF = BOX / 2 - A - R;
const ARC = (Math.PI * R) / 2;
const LENGTH = 8 * HALF + 4 * ARC;

/** Along the seam for so long: round the square from the middle of its top, the way a clock goes. */
function seam(length: number): string {
  let left = length;
  let d = `M${BOX / 2} ${A}`;
  // Each corner: the middle of its turn, and the way the thread runs into it.
  const corners = [[B - R, A + R, 1, 0], [B - R, B - R, 0, 1], [A + R, B - R, -1, 0], [A + R, A + R, 0, -1]] as const;
  for (const [i, [cx, cy, dx, dy]] of corners.entries()) {
    const run = Math.min(left, i ? 2 * HALF : HALF);
    const full = i ? 2 * HALF : HALF;
    d += `L${(cx + dy * R - dx * (full - run)).toFixed(2)} ${(cy - dx * R - dy * (full - run)).toFixed(2)}`;
    left -= run;
    if (left <= 0.01) return d;
    const turn = Math.min(left, ARC) / R;
    // From the outward side of the run, a quarter turn towards where it was heading.
    d += `A${R} ${R} 0 0 1 ${(cx + dy * R * Math.cos(turn) + dx * R * Math.sin(turn)).toFixed(2)} ${(cy - dx * R * Math.cos(turn) + dy * R * Math.sin(turn)).toFixed(2)}`;
    left -= Math.min(left, ARC);
    if (left <= 0.01) return d;
  }
  return left < HALF - 0.01 ? `${d}L${(A + R + left).toFixed(2)} ${A}` : `${d}Z`;
}
const WHOLE = seam(LENGTH);
/** Whole stitches only, so that the thread closes where it began. */
const COUNT = Math.round(LENGTH / (SEWN.stitch + SEWN.gap));
const STEP = LENGTH / COUNT;
const STITCH = (STEP * SEWN.stitch) / (SEWN.stitch + SEWN.gap);
const DASH = [STITCH, STEP - STITCH];
const CUT = [STEP - STITCH, STITCH];

/**
 * An achievement is a patch of cloth. Until it is earned it lies there held by some stitches, as many as the way that is
 * done; earned, it is orange and sewn all round. The number itself always stands next to it in words.
 */
export function Patch({ icon, share, size = 84, alive, delay = 0, onWall }: { icon: IconName; share: number; size?: number; alive?: boolean; delay?: number; /** It lies on the wall of the page, not on the paper. */ onWall?: boolean }) {
  const { colors, base, role } = useTheme();
  const done = share >= 1;
  const pad = padColors[base];
  // Orange cloth does not show on the nurses' orange wall: there it is white.
  const wall = walls[role][base];
  const cloth = onWall && wall.base === gauze.face ? wall.thread : gauze.face;
  const face = done ? cloth : pad.fill;
  const thread = done ? gauze.ink : gauze.face;
  // Something done is never shown as nothing, and something missing never as complete.
  const sewn = done ? COUNT : share > 0 ? Math.min(COUNT - 1, Math.max(1, Math.round(share * COUNT))) : 0;
  const way = useMemo(() => (sewn ? seam(sewn * STEP) : ''), [sewn]);
  const mark = <Icon name={icon} size={size * 0.34} color={done ? undefined : share > 0 ? 'text' : 'textTertiary'} tint={done ? gauze.ink : undefined} alive={alive} />;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} viewBox={`0 0 ${BOX} ${BOX}`} style={{ position: 'absolute' }} aria-hidden>
        <Rect x={EDGE} y={EDGE} width={BOX - 2 * EDGE} height={BOX - 2 * EDGE} rx={RADIUS} fill={face} stroke={done ? gauze.fold : pad.edge} strokeWidth={1.2} />
        <Path d={WHOLE} fill="none" stroke={done ? gauze.fold : colors.borderStrong} strokeOpacity={0.6} strokeWidth={1.1} strokeDasharray={DASH} />
        {sewn && alive ? (
          <>
            {/* The thread goes round, and the cloth over it between two stitches makes them. */}
            <DrawnPath d={way} fill="none" stroke={thread} strokeWidth={3.2} length={sewn * STEP + 1} ms={1500} delay={delay} />
            <Path d={WHOLE} fill="none" stroke={face} strokeWidth={4.4} strokeDasharray={CUT} strokeDashoffset={-STITCH} />
          </>
        ) : sewn ? (
          <Path d={way} fill="none" stroke={thread} strokeWidth={3.2} strokeDasharray={DASH} />
        ) : null}
      </Svg>
      {alive ? <Pop delay={delay + 200}>{mark}</Pop> : <View>{mark}</View>}
    </View>
  );
}

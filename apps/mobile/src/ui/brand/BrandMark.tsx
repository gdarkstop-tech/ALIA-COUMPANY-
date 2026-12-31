import { brandConfig, markAspect, markBox, markColors, markPaint, markShapes, type MarkPart } from '@ghayarly/tokens';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '@/providers/theme';

/**
 * The Dress My Wound | غير لي mark, drawn from the same outlines as the app icon and the admin console
 * (packages/tokens/src/mark.ts), so it is sharp at every size.
 */
export const MARK_LABEL = `${brandConfig.product.nameEn} | ${brandConfig.product.nameAr}`;

function Mark({ part, width, inverse }: { part: MarkPart; width: number; inverse?: boolean }) {
  return (
    <Svg width={width} height={width / markAspect(part)} viewBox={markBox(part).join(' ')} aria-hidden>
      {markShapes(part, markPaint({ inverse })).map((s) => (
        <Path key={s.fill + s.d.length} d={s.d} fill={s.fill} />
      ))}
    </Svg>
  );
}

/** The dressed hand. `tile`: on the navy of the app icon. */
export function BrandMark({ size = 64, variant = 'plain', inverse }: { size?: number; variant?: 'tile' | 'plain'; inverse?: boolean }) {
  const { scheme } = useTheme();
  const tile = variant === 'tile';
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={MARK_LABEL}
      style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, tile ? { borderRadius: size * 0.225, backgroundColor: markColors.ink } : null]}
    >
      <Mark part="hand" width={size * (tile ? 0.7 : 0.92)} inverse={tile || (inverse ?? scheme === 'dark')} />
    </View>
  );
}

/** The full name: غير لي with "Dress My Wound" on its strip. `inverse`: on a dark surface; by default it follows the theme. */
export function Wordmark({ width = 200, inverse }: { width?: number; inverse?: boolean }) {
  const { scheme } = useTheme();
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={MARK_LABEL} style={{ width, height: width / markAspect('name') }} testID="dmw-wordmark">
      <Mark part="name" width={width} inverse={inverse ?? scheme === 'dark'} />
    </View>
  );
}

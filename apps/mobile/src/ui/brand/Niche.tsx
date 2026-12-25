import { archPath, nicheColors, ornament } from '@ghayarly/tokens';
import { useId, useState, type ReactNode } from 'react';
import { Image, Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { ClipPath, Defs, G, LinearGradient, Path, Stop } from 'react-native-svg';
import { initials } from '@/lib/format';
import { useTheme } from '@/providers/theme';
import { ProfilePhoto } from '../ProfilePhoto';
import { Text } from '../Text';

/** Soft inner shade, drawn as thin overlapping strokes: phones have no fast blur. Widths relative to the niche. */
const SHADE = Array.from({ length: 14 }, (_, i) => 0.2 * (1 - i / 14) ** 1.35);

export function useSvgId(tag: string): string {
  return `${tag}${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
}

/**
 * A recess in the wall with a brass sill, for one thing that deserves a place of its own: a doctor's or nurse's
 * portrait, a product, the picture of an empty screen. Never for cards, buttons or lists.
 */
export function Niche({ width, height, children, sill = 6, back }: { width: number; height: number; children?: ReactNode; /** How far the sill reaches past each side; 0 for a niche that stands on a shelf of its own. */ sill?: number; back?: string }) {
  const { base } = useTheme();
  const c = nicheColors[base];
  const id = useSvgId('n');
  const shoulder = Math.min(width * ornament.archShoulder, height * 0.46);
  const arch = archPath(width, height, shoulder);
  const open = archPath(width, height, shoulder, width * 0.3);
  return (
    <View style={{ width, height: height + (sill ? ornament.sill : 0) }}>
      <Svg width={width} height={height} style={{ position: 'absolute' }} aria-hidden>
        <Defs>
          <LinearGradient id={`${id}g`} x1="0" y1="0" x2="0.6" y2="1">
            <Stop offset="0" stopColor={back ?? c.top} />
            <Stop offset="1" stopColor={back ?? c.bottom} />
          </LinearGradient>
        </Defs>
        <Path d={arch} fill={`url(#${id}g)`} />
      </Svg>
      <ArchClip width={width} height={height} shoulder={shoulder}>
        {children}
      </ArchClip>
      <Svg width={width} height={height} style={{ position: 'absolute' }} pointerEvents="none" aria-hidden>
        <Defs>
          <ClipPath id={`${id}c`}>
            <Path d={arch} />
          </ClipPath>
        </Defs>
        <G clipPath={`url(#${id}c)`}>
          {SHADE.map((k) => (
            <Path key={k} d={open} fill="none" stroke={c.shade} strokeOpacity={0.1} strokeWidth={width * k * 2} />
          ))}
        </G>
      </Svg>
      {sill ? <View style={{ position: 'absolute', bottom: 0, left: -sill, right: -sill, height: ornament.sill, backgroundColor: c.sill }} /> : null}
    </View>
  );
}

/**
 * Cuts its content to the arch. The browser clips with the real path. On phones a native view cannot be clipped by a
 * path without another native library, so the shoulders are rounded instead: the shade drawn on top hides the difference.
 */
function ArchClip({ width, height, shoulder, children }: { width: number; height: number; shoulder: number; children?: ReactNode }) {
  if (!children) return null;
  const clip = Platform.OS === 'web' ? { clipPath: `path('${archPath(width, height, shoulder)}')` } : { borderTopLeftRadius: width * 0.5, borderTopRightRadius: width * 0.5, overflow: 'hidden' as const };
  return <View style={[{ position: 'absolute', width, height, alignItems: 'center', justifyContent: 'flex-end' }, clip as object]}>{children}</View>;
}

/** Portrait of a doctor or nurse: their photo standing in the niche, or their initials. */
export function PersonNiche({ name, photoId, width, height, sill }: { name: string; photoId?: string | null; width: number; height: number; sill?: number }) {
  // The niche keeps its own stone colour even on a dark wall, so the initials take their colour from it.
  const { base } = useTheme();
  return (
    <Niche width={width} height={height} sill={sill}>
      {photoId ? (
        <ProfilePhoto photoId={photoId} width={width} height={height} />
      ) : (
        <View style={{ height: height * 0.72, justifyContent: 'center' }}>
          <Text variant="title1" style={{ fontSize: width * 0.34, lineHeight: width * 0.54, color: nicheColors[base].ink }} accessibilityElementsHidden importantForAccessibility="no" aria-hidden>
            {initials(name).toUpperCase()}
          </Text>
        </View>
      )}
    </Niche>
  );
}

/** A picture standing on the sill of a niche (products). */
export function PictureNiche({ width, height, uri, label }: { width: number; height: number; uri: string; label: string }) {
  return (
    <Niche width={width} height={height}>
      <Image source={{ uri }} accessibilityLabel={label} resizeMode="contain" style={{ width: width * 0.78, height: height * 0.72 }} />
    </Niche>
  );
}

/** One large lit opening whose height follows its content: the visit a nurse is on. Once per screen at most. */
export function ArchPanel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { base, colors } = useTheme();
  const c = nicheColors[base];
  const id = useSvgId('a');
  const [size, setSize] = useState({ width: 0, height: 0 });
  const { width, height } = size;
  const shoulder = Math.min(width * 0.19, 70);
  return (
    <View onLayout={(e) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })} style={[{ paddingTop: shoulder + 6, paddingBottom: 22, paddingHorizontal: 22 }, style]}>
      {width ? (
        <Svg width={width} height={height} style={{ position: 'absolute', top: 0, left: 0 }} pointerEvents="none" aria-hidden>
          <Defs>
            <LinearGradient id={`${id}g`} x1="0" y1="0" x2="0.5" y2="1">
              <Stop offset="0" stopColor={base === 'dark' ? c.top : '#E9DFCE'} />
              <Stop offset="0.6" stopColor={base === 'dark' ? c.bottom : '#F4EEE2'} />
            </LinearGradient>
            <ClipPath id={`${id}c`}>
              <Path d={archPath(width, height, shoulder)} />
            </ClipPath>
          </Defs>
          <Path d={archPath(width, height, shoulder)} fill={`url(#${id}g)`} />
          <G clipPath={`url(#${id}c)`}>
            {[26, 18, 11, 5].map((w) => (
              <Path key={w} d={archPath(width, height, shoulder, 40)} fill="none" stroke={c.shade} strokeOpacity={0.16} strokeWidth={w} />
            ))}
          </G>
        </Svg>
      ) : null}
      {children}
      <View style={{ position: 'absolute', bottom: 0, left: -8, right: -8, height: ornament.sill, backgroundColor: colors.brass }} />
    </View>
  );
}

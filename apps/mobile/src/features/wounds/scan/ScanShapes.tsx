import { mmPerHeight, scanCurve, type WoundCaseDetail, type WoundScan } from '@ghayarly/shared';
import { radii, spacing } from '@ghayarly/tokens';
import { View } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { Badge, DrawnPath, Scene, Text, useMotionOn, type Tone } from '@/ui';

const VIEW = 260;

/** The wound's shape in millimetres around its own middle, so that shapes from different photos can lie on each other. */
function shape(scan: WoundScan, aspect: number) {
  const per = mmPerHeight(scan.scale, aspect) ?? 1;
  const pts = scanCurve(scan.outline).map((p) => ({ x: p.x * aspect * per, y: p.y * per }));
  const mid = { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length };
  return pts.map((p) => ({ x: p.x - mid.x, y: p.y - mid.y }));
}

/** Area the way people read it: square centimetres, and square millimetres for a very small wound. */
export function useArea() {
  const { t } = useI18n();
  return (mm2: number) => (mm2 >= 100 ? t('scan.areaCm', { value: Math.round(mm2 / 10) / 10 }) : t('scan.areaMm', { value: Math.round(mm2) }));
}
export function useChange() {
  const { t } = useI18n();
  return (c: NonNullable<WoundScan['change']>) => (c.direction === 'SAME' ? t('scan.same', { day: c.sinceDay }) : t(c.direction === 'SMALLER' ? 'scan.smaller' : 'scan.larger', { percent: c.percent, day: c.sinceDay }));
}

/**
 * Every scan of one wound drawn at its true size on the same squared paper (one square is one centimetre): earlier ones as
 * thin navy lines, the latest in orange. The drawing shows sizes; it says nothing about healing.
 */
export function ScanShapes({ wound, children }: { wound: Pick<WoundCaseDetail, 'scans' | 'images'>; children?: React.ReactNode }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const on = useMotionOn();
  const area = useArea();
  const change = useChange();
  const rows = wound.scans.flatMap((s) => {
    const image = wound.images.find((i) => i.id === s.imageId);
    return image ? [{ scan: s, pts: shape(s, image.width / image.height) }] : [];
  });
  if (!rows.length) return null;
  const half = Math.max(10, Math.ceil((Math.max(...rows.flatMap((r) => r.pts.flatMap((p) => [Math.abs(p.x), Math.abs(p.y)]))) + 4) / 10) * 10);
  const k = VIEW / (2 * half);
  const at = (p: { x: number; y: number }) => `${((p.x + half) * k).toFixed(1)} ${((p.y + half) * k).toFixed(1)}`;
  const grid = Array.from({ length: (2 * half) / 10 + 1 }, (_, i) => i * 10 * k);
  const last = rows.length - 1;
  return (
    <View style={{ gap: spacing.md }} testID="scan-shapes">
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg, alignItems: 'center' }}>
        <Scene height={VIEW} style={{ width: VIEW, borderRadius: radii.md, overflow: 'hidden', backgroundColor: colors.surfaceMuted }}>
          {({ run }) => (
            <Svg width={VIEW} height={VIEW}>
              {grid.map((g) => (
                <Line key={`h${g}`} x1={0} y1={g} x2={VIEW} y2={g} stroke={colors.border} strokeWidth={0.8} />
              ))}
              {grid.map((g) => (
                <Line key={`v${g}`} x1={g} y1={0} x2={g} y2={VIEW} stroke={colors.border} strokeWidth={0.8} />
              ))}
              {rows.map(({ scan, pts }, i) => {
                const d = `${pts.map((p, n) => `${n ? 'L' : 'M'}${at(p)}`).join('')}Z`;
                return <Path key={scan.id} d={d} fill={i === last ? colors.accent : colors.primary} fillOpacity={i === last ? 0.16 : 0.05} />;
              })}
              {rows.map(({ scan, pts }, i) => {
                const d = `${pts.map((p, n) => `${n ? 'L' : 'M'}${at(p)}`).join('')}Z`;
                const newest = i === last;
                const props = { d, fill: 'none', stroke: newest ? colors.accent : colors.primary, strokeOpacity: newest ? 1 : 0.35 + (0.4 * i) / Math.max(1, last), strokeWidth: newest ? 3 : 1.6, strokeLinejoin: 'round' as const };
                return on ? <DrawnPath key={scan.id} {...props} length={scan.measure.perimeterMm * k * 1.1 + 20} ms={900} delay={250 + i * 420} run={run} /> : <Path key={scan.id} {...props} />;
              })}
            </Svg>
          )}
        </Scene>
        <View style={{ flexGrow: 1, flexBasis: 200, gap: spacing.md }}>
          {[...rows].reverse().map(({ scan }, i) => (
            <View key={scan.id} testID={`scan-row-${scan.day}`} style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' }}>
              <View style={{ width: 14, height: 14, marginTop: 4, borderRadius: 7, borderWidth: i ? 1.6 : 3, borderColor: i ? colors.primary : colors.accent }} />
              <View style={{ flex: 1, gap: 1 }}>
                <Text variant="footnote" color="textSecondary">{t('wounds.photoDay', { day: scan.day })}</Text>
                <Text variant={i ? 'callout' : 'title3'} tabular>{area(scan.measure.areaMm2)}</Text>
                <Text variant="caption" color="textSecondary">{t('wounds.size', { length: Math.round(scan.measure.lengthMm), width: Math.round(scan.measure.widthMm) })}</Text>
                {scan.change ? <Text variant="caption" color="textSecondary" testID={`scan-change-${scan.day}`}>{change(scan.change)}</Text> : null}
                {scan.provenance === 'PROFESSIONALLY_VERIFIED' ? <Badge label={t('wounds.source_PROFESSIONALLY_VERIFIED')} tone={'success' as Tone} /> : null}
              </View>
            </View>
          ))}
        </View>
      </View>
      {children}
      <Text variant="caption" color="textTertiary">{t('scan.shapesNote')}</Text>
    </View>
  );
}

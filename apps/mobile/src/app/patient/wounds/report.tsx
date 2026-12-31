import type { HealthSeries, WoundReport } from '@ghayarly/shared';
import { seriesStats } from '@ghayarly/shared';
import { spacing } from '@ghayarly/tokens';
import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { useAllowance } from '@/features/billing/useStoreBilling';
import { useWoundReport } from '@/features/care/hooks';
import { PlanGate } from '@/features/care/PlanGate';
import { canPrint, printSheet } from '@/features/care/printReport';
import { TrendChart } from '@/features/readings/TrendChart';
import { useArea } from '@/features/wounds/scan/ScanShapes';
import { errorKey } from '@/lib/api';
import { formatDate, formatNumber } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { Button, ErrorState, Header, LoadingScreen, Rows, Screen, Section, Text } from '@/ui';

function Report({ r }: { r: WoundReport }) {
  const { t, locale } = useI18n();
  const area = useArea();
  const { overall } = r;
  const lead = !overall ? t('report.needTwo') : overall.direction === 'SAME' ? t('report.overallSame', { days: overall.days }) : t(overall.direction === 'SMALLER' ? 'report.overallSmaller' : 'report.overallLarger', { percent: overall.percent, days: overall.days });
  const last = r.rows.at(-1);
  const alike = r.rows.filter((x) => x.scanned === last?.scanned);
  const points = alike.map((x, i) => ({ id: `${i}`, value: Math.round(x.areaMm2 / 10) / 10, value2: null, at: `${x.date}T12:00:00.000Z`, provenance: 'PATIENT_REPORTED' as const }));
  const series: HealthSeries = { key: 'AREA', source: 'VITAL', kind: null, label: t('report.chart'), unit: 'cm²', points, stats: seriesStats(points), printedRange: null };
  const size = (x: WoundReport['rows'][number]) => t('report.size', { length: Math.round(x.lengthMm), width: Math.round(x.widthMm) });
  const who = (x: WoundReport['rows'][number]) => [t(`report.by_${x.by}`), x.scanned ? t('report.onPhoto') : null].filter(Boolean).join(' ');
  const max = Math.max(1, ...alike.map((x) => x.areaMm2));
  const print = () =>
    printSheet(
      {
        title: t('report.title'),
        facts: [[t('report.patient'), `${r.patientName}، ${t('common.yearsOld', { count: r.ageYears })}`.replace('،', locale === 'ar' ? '،' : ',')], ['', t('report.made', { date: formatDate(r.madeAt, locale) })]].map(([k, v]) => [k!, v!] as [string, string]),
        lead,
        bars: { title: t('report.chart'), rows: alike.map((x) => ({ label: t('report.day', { day: x.day }), value: area(x.areaMm2), share: x.areaMm2 / max })) },
        tables: [
          { title: t('report.sizes'), head: ['', '', '', '', ''], rows: r.rows.map((x) => [t('report.day', { day: x.day }), formatDate(x.date, locale), area(x.areaMm2), size(x), who(x)]) },
          { title: t('report.pain'), head: ['', '', ''], rows: r.pain.map((p) => [t('report.day', { day: p.day }), formatDate(p.date, locale), formatNumber(p.score, locale)]) },
        ],
        note: t('report.note'),
      },
      locale,
    );
  return (
    <>
      <View style={{ gap: spacing.xs }}>
        <Text variant="title1" testID="report-lead">{lead}</Text>
        <Text variant="callout" color="textSecondary">{`${r.patientName} · ${t('common.yearsOld', { count: r.ageYears })} · ${t('report.made', { date: formatDate(r.madeAt, locale) })}`}</Text>
      </View>
      {points.length > 1 ? (
        <Section title={t('report.chart')}>
          <TrendChart series={series} testID="report-chart" />
        </Section>
      ) : null}
      <Section title={t('report.sizes')}>
        <Rows>
          {[...r.rows].reverse().map((x, i) => (
            <View key={i} testID={`report-row-${x.day}`} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg, paddingVertical: spacing.md }}>
              <View style={{ width: 96 }}>
                <Text variant="callout" weight="medium">{t('report.day', { day: x.day })}</Text>
                <Text variant="footnote" color="textTertiary">{formatDate(x.date, locale)}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="title3" tabular>{area(x.areaMm2)}</Text>
                <Text variant="footnote" color="textSecondary">{`${size(x)} · ${who(x)}`}</Text>
              </View>
            </View>
          ))}
        </Rows>
      </Section>
      {r.pain.length ? (
        <Section title={t('report.pain')}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.xxl, rowGap: spacing.md }}>
            {r.pain.map((p, i) => (
              <View key={i}>
                <Text variant="title3" tabular>{formatNumber(p.score, locale)}</Text>
                <Text variant="caption" color="textTertiary">{t('report.day', { day: p.day })}</Text>
              </View>
            ))}
          </View>
        </Section>
      ) : null}
      <Text variant="footnote" color="textTertiary">{t('report.note')}</Text>
      {canPrint() ? <Button testID="report-print" label={t('report.print')} icon="file-text" onPress={print} /> : null}
    </>
  );
}

/** One wound on one page for the doctor (Gold and Platinum). */
export default function WoundReportPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useI18n();
  const plan = useAllowance();
  const open = Boolean(plan.allowance?.woundReport);
  const q = useWoundReport(id, open);
  return (
    <Screen testID="wound-report" header={<Header back title={t('report.title')} />}>
      {plan.isPending ? <LoadingScreen shape="cards" /> : !open ? <PlanGate part="report" icon="file-text" /> : q.isPending ? <LoadingScreen shape="cards" /> : q.error ? <ErrorState message={t(errorKey(q.error))} onRetry={() => void q.refetch()} /> : <Report r={q.data} />}
    </Screen>
  );
}

import { measureScan, outlineCrosses, SCAN_KNOWN_MM, type SaveScanBody, type ScanCircle, type ScanPoint, type ScanScaleKind, type WoundCaseDetail, type WoundImage } from '@ghayarly/shared';
import { radii, spacing } from '@ghayarly/tokens';
import { useMutation } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { api } from '@/lib/api';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { Button, Card, ErrorState, Header, LoadingScreen, Notice, Rise, Screen, Segmented, StepperRow, Text, TextField, useToast } from '@/ui';
import { useInvalidateWounds, useWound, woundErrorKey } from '../hooks';
import { ScanBoard, type Aim } from './ScanBoard';
import { ScanShapes, useArea } from './ScanShapes';

type Step = 'AROUND' | 'EDGE' | 'SIZE' | 'DONE';
const STEPS = ['AROUND', 'EDGE', 'SIZE'] as const;
const COIN_AT: ScanCircle = { x: 0.8, y: 0.76, r: 0.16 };
const number = (v: string) => Number(v.replace(',', '.').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace('٫', '.'));

/** A line of the person's own, when no edge was found: the circle itself, as points to move. */
const fromCircle = (c: ScanCircle, aspect: number): ScanPoint[] =>
  Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * 2 * Math.PI;
    return { x: Math.min(1, Math.max(0, c.x + (c.r * 0.8 * Math.cos(a)) / aspect)), y: Math.min(1, Math.max(0, c.y + c.r * 0.8 * Math.sin(a))) };
  });

function StepLine({ step }: { step: Step }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const now = step === 'DONE' ? STEPS.length : STEPS.indexOf(step);
  return (
    <View accessibilityLabel={t('scan.stepOf', { step: Math.min(now + 1, 3) })} style={{ flexDirection: 'row', gap: spacing.sm }}>
      {STEPS.map((s, i) => (
        <View key={s} style={{ flex: 1, gap: 6 }}>
          <View style={{ height: 3, borderRadius: 2, backgroundColor: i <= now ? colors.accent : colors.border }} />
          <Text variant="caption" weight={i === now ? 'semibold' : 'regular'} color={i === now ? 'text' : 'textTertiary'}>{t(`scan.step_${s}`)}</Text>
        </View>
      ))}
    </View>
  );
}

/**
 * Measuring a wound on its photo, in three steps: a circle around the wound, the line the app proposes (moved by hand
 * where it is wrong), and something of known size. The person decides every line; the figures come from the server.
 */
function Scan({ wound, image }: { wound: WoundCaseDetail; image: WoundImage }) {
  const { t } = useI18n();
  const router = useRouter();
  const toast = useToast();
  const invalidate = useInvalidateWounds();
  const area = useArea();
  const aspect = image.width / image.height;
  const label = t('wounds.photoDay', { day: image.day });
  const before = wound.scans.find((s) => s.imageId === image.id);
  const usual = before ?? wound.scans.at(-1);

  const [step, setStep] = useState<Step>(before ? 'EDGE' : 'AROUND');
  const [circle, setCircle] = useState<ScanCircle>({ x: 0.5, y: 0.5, r: 0.24 });
  const [outline, setOutline] = useState<ScanPoint[] | null>(before?.outline ?? null);
  const [line, setLine] = useState<SaveScanBody['line']>(before?.line ?? 'SUGGESTED');
  const [weak, setWeak] = useState(false);
  const [missed, setMissed] = useState(false);
  const [kind, setKind] = useState<ScanScaleKind>(usual?.scale.kind ?? 'COIN');
  const [coin, setCoin] = useState<ScanCircle>(COIN_AT);
  const [coinSeen, setCoinSeen] = useState<'NO' | 'YES' | 'TILTED' | 'BY_HAND'>(before?.scale.kind === 'COIN' ? 'YES' : 'NO');
  const [ends, setEnds] = useState<[ScanPoint, ScanPoint]>(before ? [before.scale.a, before.scale.b] : [{ x: 0.2, y: 0.85 }, { x: 0.6, y: 0.85 }]);
  const [ruler, setRuler] = useState(String(usual?.scale.kind === 'RULER' ? usual.scale.mm : 30));
  const [saved, setSaved] = useState<WoundCaseDetail | null>(null);

  const find = useMutation({
    mutationFn: () => api.wounds.scanEdge(image.id, circle),
    onSuccess: (r) => {
      setMissed(!r.outline);
      setWeak(r.outline !== null && r.edge === 'WEAK');
      setOutline(r.outline ?? fromCircle(circle, aspect));
      setLine(r.outline ? 'SUGGESTED' : 'DRAWN');
      setStep('EDGE');
    },
  });
  const findCoin = useMutation({
    mutationFn: () => api.wounds.scanCoin(image.id, coin),
    onSuccess: (r) => {
      setEnds(r.found ? [r.a, r.b] : [{ x: Math.max(0, coin.x - (coin.r * 0.75) / aspect), y: coin.y }, { x: Math.min(1, coin.x + (coin.r * 0.75) / aspect), y: coin.y }]);
      setCoinSeen(r.found ? (r.tilted ? 'TILTED' : 'YES') : 'BY_HAND');
    },
  });
  const mm = kind === 'RULER' ? number(ruler) : SCAN_KNOWN_MM[kind];
  const ready = kind !== 'COIN' || coinSeen !== 'NO';
  const scale = ready && mm >= 2 && mm <= 300 ? { kind, a: ends[0], b: ends[1], mm } : null;
  const crossed = Boolean(outline && outlineCrosses(outline));
  const measure = outline && scale && !crossed ? measureScan(outline, scale, aspect) : null;
  const save = useMutation({
    mutationFn: () => api.wounds.saveScan(image.id, { outline: outline!, line, scale: scale! }),
    onSuccess: async (detail) => {
      setSaved(detail);
      setStep('DONE');
      toast(t('scan.saved'));
      await invalidate();
    },
  });

  const aim: Aim =
    step === 'AROUND'
      ? find.isPending
        ? { kind: 'CIRCLE', circle, onCircle: () => undefined }
        : { kind: 'CIRCLE', circle, onCircle: setCircle }
      : step === 'EDGE'
        ? {
            kind: 'LINE',
            onPoint: (i, p) => {
              setOutline((o) => (o ? o.map((q, j) => (j === i ? p : q)) : o));
              setLine((l) => (l === 'SUGGESTED' ? 'ADJUSTED' : l));
            },
          }
        : step === 'SIZE'
          ? kind === 'COIN' && coinSeen === 'NO'
            ? { kind: 'CIRCLE', circle: coin, onCircle: findCoin.isPending ? () => undefined : setCoin }
            : { kind: 'ENDS', ends, round: kind === 'COIN', onEnd: (i, p) => setEnds((e) => (i === 0 ? [p, e[1]] : [e[0], p])) }
          : { kind: 'NONE' };
  const sizeRow = (c: ScanCircle, set: (c: ScanCircle) => void, testID: string) => (
    <StepperRow testID={testID} label={t('scan.circleSize')} value={Math.round(c.r * 100)} min={4} max={60} step={3} format={(v) => t('scan.percent', { value: v })} onChange={(v) => set({ ...c, r: v / 100 })} />
  );
  const again = () => {
    setOutline(null);
    setMissed(false);
    setStep('AROUND');
  };
  const leave = () => (router.canGoBack() ? router.back() : router.replace(wound.access.asClinician ? `/clinician/wound/${wound.id}` : `/patient/wounds/${wound.id}`));

  const footer =
    step === 'AROUND' ? (
      <Button testID="scan-find" label={t('scan.find')} icon="scan-line" loading={find.isPending} onPress={() => find.mutate()} />
    ) : step === 'EDGE' ? (
      <Button testID="scan-edge-ok" label={t('scan.edgeOk')} icon="check" disabled={crossed} onPress={() => setStep('SIZE')} />
    ) : step === 'SIZE' ? (
      kind === 'COIN' && coinSeen === 'NO' ? (
        <Button testID="scan-find-coin" label={t('scan.findCoin')} icon="scan-line" loading={findCoin.isPending} onPress={() => findCoin.mutate()} />
      ) : (
        <Button testID="scan-save" label={t('scan.save')} icon="check" loading={save.isPending} disabled={!measure} onPress={() => save.mutate()} />
      )
    ) : (
      <Button testID="scan-done" label={t('scan.done')} onPress={leave} />
    );
  const error = find.error ?? findCoin.error ?? save.error;

  return (
    <Screen testID="wound-scan" header={<Header back title={t('scan.title')} subtitle={`${wound.label} · ${label}`} />} footer={footer} error={error ? t(woundErrorKey(error)) : null} errorTestID="scan-error">
      <StepLine step={step} />
      <Text variant="title3" accessibilityRole="header" testID={`scan-step-${step}`}>
        {step === 'SIZE' ? t(`scan.ask_SIZE_${kind}`) : t(`scan.ask_${step}`)}
      </Text>
      {step !== 'DONE' ? (
        <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center' }}>
          <ScanBoard imageId={image.id} label={label} aspect={aspect} aim={aim} outline={step === 'AROUND' ? null : outline} searching={find.isPending || findCoin.isPending} />
        </View>
      ) : null}

      {step === 'AROUND' ? (
        <>
          {sizeRow(circle, setCircle, 'scan-circle')}
          <Text variant="footnote" color="textSecondary">{t('scan.tip_AROUND')}</Text>
        </>
      ) : null}

      {step === 'EDGE' ? (
        <>
          {missed ? <Notice tone="warning" testID="scan-missed" body={t('scan.missed')} /> : weak ? <Notice tone="warning" testID="scan-weak" body={t('scan.weak')} /> : <Text variant="footnote" color="textSecondary">{t('scan.tip_EDGE')}</Text>}
          {crossed ? <Notice tone="danger" body={t('wounds.error_SCAN_LINE_CROSSED')} /> : null}
          <Button testID="scan-again" label={t('scan.again')} variant="ghost" size="sm" fullWidth={false} icon="rotate-ccw" onPress={again} />
        </>
      ) : null}

      {step === 'SIZE' ? (
        <>
          <Segmented
            testID="scan-scale"
            options={(['COIN', 'CARD', 'RULER'] as const).map((k) => ({ value: k, label: t(`scan.scale_${k}`) }))}
            value={kind}
            onChange={(k) => {
              setKind(k);
              if (k !== 'COIN') setEnds([{ x: 0.2, y: 0.85 }, { x: 0.6, y: 0.85 }]);
              else setCoinSeen('NO');
            }}
          />
          {kind === 'COIN' && coinSeen === 'NO' ? sizeRow(coin, setCoin, 'scan-coin') : null}
          {kind === 'RULER' ? <TextField testID="scan-ruler" label={t('scan.rulerMm')} value={ruler} onChangeText={setRuler} keyboardType="decimal-pad" ltr /> : null}
          {kind === 'COIN' && coinSeen === 'TILTED' ? <Notice tone="warning" testID="scan-tilted" body={t('scan.tilted')} /> : null}
          {kind === 'COIN' && coinSeen === 'BY_HAND' ? <Notice tone="warning" testID="scan-coin-hand" body={t('scan.coinByHand')} /> : null}
          <Text variant="footnote" color="textSecondary">{t(`scan.tip_SIZE_${kind}`)}</Text>
          {measure ? (
            <Rise>
              <Card testID="scan-measure" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg, borderRadius: radii.lg }}>
                {(
                  [
                    ['scan.length', t('scan.mm', { value: Math.round(measure.lengthMm) })],
                    ['scan.width', t('scan.mm', { value: Math.round(measure.widthMm) })],
                    ['scan.area', area(measure.areaMm2)],
                  ] as const
                ).map(([k, v]) => (
                  <View key={k} style={{ flexGrow: 1, gap: 2 }}>
                    <Text variant="caption" color="textSecondary">{t(k)}</Text>
                    <Text variant="title3" tabular>{v}</Text>
                  </View>
                ))}
              </Card>
            </Rise>
          ) : null}
          <Button testID="scan-back-to-edge" label={t('scan.backToEdge')} variant="ghost" size="sm" fullWidth={false} onPress={() => setStep('EDGE')} />
        </>
      ) : null}

      {step === 'DONE' && saved ? <ScanShapes wound={saved} /> : null}
      <Text variant="caption" color="textTertiary">{t('scan.notDiagnosis')}</Text>
    </Screen>
  );
}

/** `wound` and `image` in the address; the photo and the person's right to measure it are checked again by the server. */
export function WoundScanScreen() {
  const { wound, image } = useLocalSearchParams<{ wound: string; image: string }>();
  const { t } = useI18n();
  const w = useWound(wound);
  const photo = w.data?.images.find((i) => i.id === image);
  if (w.data && photo && w.data.scanAvailable && w.data.access.canAdd && w.data.status === 'OPEN') return <Scan key={photo.id} wound={w.data} image={photo} />;
  return (
    <Screen testID="wound-scan" header={<Header back title={t('scan.title')} />}>
      {w.isPending ? <LoadingScreen shape="cards" /> : w.error ? <ErrorState message={t(woundErrorKey(w.error))} onRetry={() => void w.refetch()} /> : <Notice tone="info" testID="scan-unavailable" body={t('scan.unavailable')} />}
    </Screen>
  );
}

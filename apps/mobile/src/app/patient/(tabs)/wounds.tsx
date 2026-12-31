import { spacing, walls } from '@ghayarly/tokens';
import { useMutation } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { AccountButton } from '@/features/account/AccountButton';
import { MedicalDisclaimer } from '@/features/compliance/Safety';
import { useActivePatient } from '@/features/patient/hooks';
import { ProfileSwitcher } from '@/features/patient/ProfileSwitcher';
import { useInvalidateWounds, useWoundPermissions, useWoundPresentations, useWounds, woundErrorKey } from '@/features/wounds/hooks';
import { ConsentText } from '@/features/wounds/Permissions';
import { ScanPicture } from '@/features/wounds/scan/ScanPicture';
import { ScanSheet } from '@/features/wounds/scan/ScanSheet';
import { NewWoundSheet } from '@/features/wounds/Sheets';
import { api, errorKey } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { Badge, Button, Card, ErrorState, Icon, ListRow, LoadingScreen, Notice, PressableScale, Rows, Screen, Section, Text } from '@/ui';

/** The scan, in the bar: photograph a wound and it is measured. The permission comes first, then the wounds with their next follow-up. */
export default function Wounds() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const invalidate = useInvalidateWounds();
  const { data: patients, active, setActive, isPending } = useActivePatient();
  const perms = useWoundPermissions(active?.id);
  const wounds = useWounds(active?.id);
  const requests = useWoundPresentations(active?.id);
  const [adding, setAdding] = useState(false);
  const [scanning, setScanning] = useState(false);
  const allowScan = useMutation({
    mutationFn: () => api.wounds.decide(active!.id, { purpose: 'SCAN', action: 'GRANT', version: perms.data!.consents.find((c) => c.purpose === 'SCAN')!.currentVersion }),
    onSuccess: () => invalidate(),
  });

  if (isPending || !active) return <Screen><LoadingScreen shape="cards" title /></Screen>;
  const scan = perms.data?.consents.find((c) => c.purpose === 'SCAN');
  const ready = Boolean(perms.data?.available && scan?.active);
  const open = wounds.data?.filter((w) => w.status === 'OPEN') ?? [];
  // Without a wound to add the photo to, the first question is where the wound is.
  const start = () => (open.length ? setScanning(true) : setAdding(true));
  const pending = requests.data?.filter((r) => r.status === 'AWAITING_PATIENT').length ?? 0;

  return (
    <Screen testID="wounds" wall={<ScanWall onScan={ready && wounds.data ? start : undefined} />} refreshing={wounds.isRefetching} onRefresh={() => void Promise.all([perms.refetch(), wounds.refetch(), requests.refetch()])}>
      {patients ? <ProfileSwitcher patients={patients} activeId={active.id} onSelect={setActive} /> : null}
      {perms.isPending ? (
        <LoadingScreen shape="cards" />
      ) : perms.error ? (
        <ErrorState message={t(errorKey(perms.error))} onRetry={() => void perms.refetch()} />
      ) : !perms.data.available ? (
        <Notice tone="info" testID="wounds-unavailable" title={t('wounds.unavailable')} body={t('wounds.unavailableBody')} />
      ) : !scan?.active ? (
        <Card style={{ gap: spacing.md }} testID="wound-scan-intro">
          <Text variant="title3">{t('wounds.consentIntroTitle')}</Text>
          <ConsentText purpose="SCAN" expanded />
          {scan?.decision !== 'ALLOWED' ? <Notice tone="info" body={t('wounds.decision_NOT_ALLOWED_SCAN')} /> : null}
          {allowScan.error ? <Notice tone="danger" body={t(woundErrorKey(allowScan.error))} /> : null}
          <Button testID="wound-scan-allow" label={t('wounds.consentIntroAllow')} icon="check" disabled={scan?.decision !== 'ALLOWED'} loading={allowScan.isPending} onPress={() => allowScan.mutate()} />
          <Button testID="wound-scan-more" label={t('wounds.consentIntroMore')} variant="ghost" onPress={() => router.push('/patient/wounds/permissions')} />
          {perms.data.wordingStatus === 'DRAFT_PENDING_LEGAL_REVIEW' ? <Text variant="caption" color="textTertiary">{t('wounds.draftWording', { version: perms.data.wordingVersion })}</Text> : null}
        </Card>
      ) : null}

      <Section title={t('wounds.title')} action={ready ? <Button testID="wound-add" label={t('wounds.addWound')} icon="plus" variant="ghost" size="sm" fullWidth={false} onPress={() => setAdding(true)} /> : undefined}>
        {wounds.error ? <ErrorState message={t(errorKey(wounds.error))} onRetry={() => void wounds.refetch()} /> : null}
        <Rows>
          {!wounds.data?.length ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.lg }}>
              <Icon name="bandage" color="textTertiary" />
              <Text variant="footnote" color="textTertiary" style={{ flex: 1 }}>{t('wounds.emptyList')}</Text>
            </View>
          ) : (
            wounds.data.map((w) => (
              <PressableScale key={w.id} testID={`wound-${w.label}`} accessibilityRole="button" accessibilityLabel={w.label} onPress={() => router.push(`/patient/wounds/${w.id}` as Href)} style={{ paddingVertical: spacing.lg, gap: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <Text variant="callout" weight="semibold" style={{ flex: 1 }}>{w.label}</Text>
                  <Icon name="chevron-right" color="textTertiary" />
                </View>
                <Text variant="caption" color="textSecondary">{`${t(`wounds.site_${w.bodySite}`)} · ${t('wounds.photos', { count: w.photoCount })}`}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
                  {w.clinical ? <Badge label={t('wounds.reviewed', { category: t(`wounds.category_${w.clinical.category}`) })} tone="success" /> : <Badge label={t('wounds.notReviewed')} tone="neutral" />}
                  {w.status === 'CLOSED' ? <Badge label={t('wounds.closed')} tone="neutral" /> : null}
                  {w.nextDue ? <Badge testID={`wound-next-${w.label}`} label={t('wounds.nextDue', { day: w.nextDue.day, date: formatDate(w.nextDue.date, locale) })} tone={w.nextDue.status === 'DUE' ? 'accent' : 'info'} /> : null}
                </View>
              </PressableScale>
            ))
          )}
        </Rows>
      </Section>

      <ListRow
        testID="open-wound-permissions"
        icon="shield-user"
        title={t('wounds.permissionsTitle')}
        subtitle={t('wounds.permissionsCardBody')}
        trailing={pending ? <Badge testID="wound-requests-badge" label={String(pending)} tone="accent" /> : undefined}
        onPress={() => router.push('/patient/wounds/permissions')}
      />
      <MedicalDisclaimer />
      <NewWoundSheet patientId={active.id} visible={adding} onClose={() => setAdding(false)} />
      <ScanSheet
        wounds={open}
        visible={scanning}
        onClose={() => setScanning(false)}
        onNew={() => {
          setScanning(false);
          setAdding(true);
        }}
      />
    </Screen>
  );
}

function ScanWall({ onScan }: { onScan?: () => void }) {
  const { t } = useI18n();
  const { base } = useTheme();
  return (
    <View style={{ paddingTop: spacing.xs, paddingBottom: onScan ? spacing.xxl : spacing.lg }}>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}><AccountButton /></View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg, marginBottom: spacing.lg }}>
        <View style={{ flex: 1, gap: spacing.sm }}>
          <Text variant="title1" accessibilityRole="header">{t('scan.tabTitle')}</Text>
          <Text variant="callout" color="textSecondary">{t('scan.tabBody')}</Text>
        </View>
        <ScanPicture />
      </View>
      {onScan ? <Button testID="scan-now" label={t('scan.now')} onPress={onScan} unroll edge={walls.patient[base].base} /> : null}
    </View>
  );
}

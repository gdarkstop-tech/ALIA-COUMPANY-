import { listSeparator } from '@ghayarly/i18n';
import { cityName, REQUIRED_CREDENTIALS, type Credential } from '@ghayarly/shared';
import { spacing } from '@ghayarly/tokens';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { PhotoSheet } from '@/features/account/AccountWall';
import { RoleRows } from '@/features/account/RoleRows';
import { useMyProvider, useSetMyProvider } from '@/features/provider/hooks';
import { api, errorKey } from '@/lib/api';
import { formatDate, money } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useMe, useResetTo, useSignOut } from '@/providers/session';
import { useTheme } from '@/providers/theme';
import { BackButton, Badge, Button, Checkbox, Divider, ErrorState, Icon, ListRow, LoadingScreen, Notice, ProfilePhoto, Rows, Screen, Section, Sheet, Text, type IconName, type Tone, useSystemStatus, useToast } from '@/ui';

const OPEN = ['DRAFT', 'CHANGES_REQUESTED', 'REJECTED'];

/**
 * The application of a doctor or a nurse (ADR 0031): what is missing while it is theirs, where it stands while it is
 * with us, and afterwards the papers that were approved.
 */
export default function Application() {
  const { t, pickL, locale } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const resetTo = useResetTo();
  const signOut = useSignOut();
  const me = useMe();
  const demo = useSystemStatus().data?.demoMode;
  const mine = useMyProvider();
  const setMine = useSetMyProvider();
  const [declared, setDeclared] = useState(false);
  const [asking, setAsking] = useState(false);
  const [picking, setPicking] = useState(false);
  const submit = useMutation({
    mutationFn: () => api.provider.submit(),
    onSuccess: async (d) => {
      await setMine(d);
      setDeclared(false);
      toast(t('join.sent'));
    },
  });
  const withdraw = useMutation({
    mutationFn: () => api.provider.withdraw(),
    onSuccess: async (d) => {
      await setMine(d);
      setAsking(false);
      toast(t('join.withdrawn'));
    },
    // Someone may have started looking at it a moment ago: show where it stands now.
    onError: () => void mine.refetch(),
  });

  if (mine.isPending) return <Screen><LoadingScreen shape="form" title /></Screen>;
  if (mine.error) return <Screen><ErrorState message={t(errorKey(mine.error))} onRetry={() => void mine.refetch()} /></Screen>;
  const m = mine.data;
  if (!m.profile) return null; // the layout sends an account without a profile to write one
  const p = m.profile;
  const status = p.verificationStatus;
  const noPhoto = m.missingPapers.includes('PHOTO');
  const approved = status === 'APPROVED' && !noPhoto;
  const photoId = me.data?.profile.photoId;
  const open = OPEN.includes(status);
  const required = REQUIRED_CREDENTIALS[p.providerType];
  const others = m.credentials.filter((c) => !required.includes(c.kind));
  const problem = submit.error ?? withdraw.error;

  const paper = (key: string, title: string, c: Credential | undefined, missing: boolean, onPress: () => void) => {
    const ready = c && !missing;
    const [icon, state, tone]: [IconName, string, Tone | null] =
      c?.status === 'APPROVED' ? ['circle-check', t('provider.credStatus_APPROVED'), 'success']
      : c?.status === 'REJECTED' ? ['circle-x', t('provider.credStatus_REJECTED'), 'danger']
      : ready ? ['file-text', c.identifier, null]
      : ['plus', t(c ? 'join.pictureMissing' : 'join.paperMissing'), null];
    return (
      <View key={key}>
        <ListRow
          testID={`credential-${key}`}
          leading={<Icon name={icon} size={24} color={tone === 'success' ? 'success' : tone === 'danger' ? 'danger' : ready ? 'text' : 'primary'} />}
          title={title}
          subtitle={state}
          trailing={ready && !tone && open ? <Text variant="footnote" color="success">{t('join.paperReady')}</Text> : undefined}
          onPress={open && c?.status !== 'APPROVED' ? onPress : undefined}
        />
        {c?.reviewNote ? <Text variant="footnote" color="danger" style={{ paddingBottom: spacing.md, paddingStart: 24 + spacing.lg }}>{c.reviewNote}</Text> : null}
      </View>
    );
  };

  return (
    <Screen
      testID="verification-screen"
      refreshing={mine.isRefetching}
      onRefresh={() => void mine.refetch()}
      wallSweep="corner"
      wallStyle={{ paddingTop: approved ? spacing.sm : spacing.xxl, paddingBottom: spacing.xxl }}
      wall={
        <View style={{ gap: spacing.xs, paddingEnd: spacing['4xl'] }}>
          {approved ? <BackButton /> : null}
          <Text variant="footnote" color="textSecondary">{t('join.title')}</Text>
          <Text variant="title1" accessibilityRole="header" testID="verification-status">{t(status === 'APPROVED' && noPhoto ? 'join.photoOnlyTitle' : `join.state_${status}`)}</Text>
          <Text variant="callout" color="textSecondary">{t(status === 'APPROVED' && noPhoto ? 'join.photoOnlyBody' : `join.stateBody_${status}`)}</Text>
        </View>
      }
      error={problem ? t(errorKey(problem)) : null}
      errorTestID="application-error"
      footer={
        open ? (
          <View style={{ gap: spacing.sm }}>
            {m.canSubmit ? <Checkbox testID="application-declaration" checked={declared} onChange={setDeclared} label={t('join.declaration')} /> : <Text variant="footnote" color="textSecondary">{t('join.stillMissing')}</Text>}
            <Button testID="submit-verification" label={t('join.send')} disabled={!m.canSubmit || !declared} loading={submit.isPending} onPress={() => submit.mutate()} />
          </View>
        ) : m.canWithdraw ? (
          <Button testID="application-withdraw" label={t('join.withdraw')} variant="secondary" onPress={() => setAsking(true)} />
        ) : undefined
      }
    >
      {p.verificationNote ? <Notice tone="warning" title={t('provider.reviewerNote')} body={p.verificationNote} testID="application-note" /> : null}
      {demo && open ? <Notice tone="demo" body={t('join.demoPapers')} /> : null}

      <Section title={t('join.papers')}>
        <Rows>
          <ListRow
            testID="open-photo"
            leading={photoId ? <View style={{ width: 24, height: 32, borderRadius: 4, overflow: 'hidden' }}><ProfilePhoto photoId={photoId} width={24} height={32} /></View> : <Icon name="plus" size={24} color="primary" />}
            title={t('join.photo')}
            subtitle={t(photoId ? 'join.photoSeen' : 'join.photoMissing')}
            trailing={photoId && open ? <Text variant="footnote" color="success">{t('join.paperReady')}</Text> : undefined}
            onPress={() => setPicking(true)}
          />
          {required.map((kind) => {
            const c = m.credentials.find((x) => x.kind === kind);
            return paper(kind, t(`provider.cred_${kind}`), c, m.missingPapers.some((x) => x.startsWith(`${kind}:`)), () => router.push({ pathname: '/clinician/add-credential', params: c ? { id: c.id } : { kind } }));
          })}
          {status === 'APPROVED' ? null : (
            <ListRow
              testID="open-selfie"
              leading={<Icon name={m.selfie ? 'user-check' : 'plus'} size={24} color={m.selfie ? 'text' : 'primary'} />}
              title={t('join.selfie')}
              subtitle={m.selfie ? undefined : t('join.selfieMissing')}
              trailing={m.selfie && open ? <Text variant="footnote" color="success">{t('join.paperReady')}</Text> : undefined}
              onPress={open ? () => router.push('/clinician/selfie') : undefined}
            />
          )}
        </Rows>
        <Text variant="footnote" color="textTertiary">{t('join.privacy')}</Text>
      </Section>

      {others.length || open ? (
        <Section title={t('join.otherPapers')}>
          <Rows>
            {others.map((c) => paper(c.kind === 'CERTIFICATION' ? c.id : c.kind, t(`provider.cred_${c.kind}`), c, !c.files.length && c.status === 'PENDING', () => router.push({ pathname: '/clinician/add-credential', params: { id: c.id } })))}
            {open ? <ListRow testID="add-credential" icon="plus" title={t('join.addOther')} onPress={() => router.push('/clinician/add-credential')} /> : null}
          </Rows>
        </Section>
      ) : null}

      {approved ? (
        <Section title={t('provider.checklist')}>
          <Rows>
            {m.checklist.map((c) => (
              <View key={c.key} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg, minHeight: 52 }} testID={`check-${c.key}`}>
                <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: c.done ? colors.success : colors.surfaceSunken, alignItems: 'center', justifyContent: 'center' }}>
                  {c.done ? <Icon name="check" size={15} tint={colors.background} /> : null}
                </View>
                <Text variant="callout" color={c.done ? 'text' : 'textSecondary'} style={{ flex: 1 }}>{t(`provider.check_${c.key}` as 'provider.check_profile')}</Text>
              </View>
            ))}
          </Rows>
        </Section>
      ) : null}

      <Section title={t('provider.profileDetails')} action={status === 'SUBMITTED' || status === 'UNDER_REVIEW' ? undefined : <Button testID="edit-profile" label={t('common.edit')} icon="pencil" variant="ghost" size="sm" fullWidth={false} onPress={() => router.push('/clinician/profile-edit')} />}>
        <View style={{ gap: spacing.sm }}>
          <Text variant="callout" weight="semibold">{pickL(p, 'displayName')}</Text>
          <Text variant="footnote" color="textSecondary">{p.specialty ? t(`specialty.${p.specialty}`) : t('roles.NURSE')} · {t('common.years', { count: p.yearsExperience })}</Text>
          <Divider />
          <Text variant="footnote" color="textSecondary">{cityName(p.city, locale)}{listSeparator(locale)}{t(`governorate.${p.governorate}`)}</Text>
          <Text variant="footnote" color="textSecondary">{t('provider.fee')}: {money(p.feePiasters ?? null, locale)}</Text>
          {p.submittedAt && !open ? <Text variant="footnote" color="textSecondary">{t('provider.submittedOn', { date: formatDate(p.submittedAt, locale) })}</Text> : null}
          {p.isDemo ? <Badge label={t('app.demoData')} tone="demo" /> : null}
        </View>
      </Section>

      {/* Nothing else of the clinician's side is open yet, so the ways out are here. */}
      {approved ? null : (
        <>
          {me.data ? <RoleRows me={me.data} experience="clinician" /> : null}
          <Rows>
            <ListRow icon="lock-keyhole" title={t('privacy.title')} subtitle={t('privacy.subtitle')} onPress={() => router.push('/settings/privacy')} testID="open-privacy" />
            <ListRow
              icon="log-out"
              title={t('common.signOut')}
              chevron={false}
              testID="sign-out"
              onPress={async () => {
                await signOut();
                resetTo('/welcome');
              }}
            />
          </Rows>
        </>
      )}

      <PhotoSheet me={me.data} visible={picking} onClose={() => setPicking(false)} />
      <Sheet visible={asking} onClose={() => setAsking(false)} title={t('join.withdraw')} testID="withdraw-sheet">
        <Text variant="body" color="textSecondary">{t('join.withdrawBody')}</Text>
        <Button testID="withdraw-confirm" label={t('join.withdraw')} loading={withdraw.isPending} onPress={() => withdraw.mutate()} />
        <Button label={t('common.cancel')} variant="ghost" onPress={() => setAsking(false)} />
      </Sheet>
    </Screen>
  );
}

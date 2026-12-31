import { CREDENTIAL_KINDS, needsRegisterCheck, partsFor, REQUIRED_CREDENTIALS, type Credential, type CredentialKind, type MyProviderProfile, type PaperPart } from '@ghayarly/shared';
import { spacing } from '@ghayarly/tokens';
import { useMutation } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useMyProvider, useSetMyProvider } from '@/features/provider/hooks';
import { papersAvailable, PictureSlot } from '@/features/provider/PictureSlot';
import type { PickedPhoto } from '@/features/wounds/pick';
import { api, errorKey } from '@/lib/api';
import { isValidIsoDate, maskDate } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { Button, Header, LoadingScreen, Notice, Screen, Select, Text, TextField, useSystemStatus } from '@/ui';

/** One paper: what is written on it, and its picture. Opened with `id` (a paper already added), `kind` (one we ask for) or neither (an extra certificate). */
export default function PaperScreen() {
  const { kind, id } = useLocalSearchParams<{ kind?: string; id?: string }>();
  const mine = useMyProvider();
  if (!mine.data) return <Screen><LoadingScreen shape="form" title /></Screen>;
  const existing = mine.data.credentials.find((c) => c.id === id) ?? null;
  return <PaperForm fixed={existing?.kind ?? CREDENTIAL_KINDS.find((k) => k === kind) ?? null} existing={existing} mine={mine.data} />;
}

function PaperForm({ fixed, existing, mine }: { fixed: CredentialKind | null; existing: Credential | null; mine: MyProviderProfile }) {
  const { t } = useI18n();
  const router = useRouter();
  const setMine = useSetMyProvider();
  const demo = useSystemStatus().data?.demoMode;
  const type = mine.profile?.providerType ?? 'DOCTOR';
  const extra = CREDENTIAL_KINDS.filter((k) => !REQUIRED_CREDENTIALS[type].includes(k) && (type === 'DOCTOR' ? !k.startsWith('NURSING') : !['MEDICAL_LICENSE', 'MEDICAL_DEGREE', 'SPECIALTY_BOARD'].includes(k)));
  const [kind, setKind] = useState<CredentialKind | null>(fixed);
  const [saved, setSaved] = useState(existing);
  const [issuer, setIssuer] = useState(saved?.issuer ?? '');
  const [identifier, setIdentifier] = useState(saved?.identifier ?? '');
  const [issuedOn, setIssuedOn] = useState(saved?.issuedOn ?? '');
  const [expiresOn, setExpiresOn] = useState(saved?.expiresOn ?? '');
  const [picked, setPicked] = useState<Partial<Record<PaperPart, PickedPhoto>>>({});
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: async () => {
      const body = { kind: kind!, issuer: issuer.trim(), identifier: identifier.trim(), issuedOn: issuedOn || null, expiresOn: expiresOn || null };
      const same = saved && saved.status !== 'REJECTED' && saved.issuer === body.issuer && saved.identifier === body.identifier && saved.issuedOn === body.issuedOn && saved.expiresOn === body.expiresOn;
      let latest = same ? mine : saved ? await api.provider.updateCredential(saved.id, body) : await api.provider.addCredential(body);
      const id = saved?.id ?? latest.credentials.find((c) => !mine.credentials.some((o) => o.id === c.id))!.id;
      // Remembered at once: if a picture then fails, trying again corrects this paper instead of adding a second one.
      setSaved(latest.credentials.find((c) => c.id === id) ?? null);
      for (const part of partsFor(kind!)) {
        const photo = picked[part];
        if (!photo) continue;
        latest = await api.provider.setPaper(id, part, { imageBase64: photo.base64 });
        setSaved(latest.credentials.find((c) => c.id === id) ?? null);
        setPicked((p) => ({ ...p, [part]: undefined }));
      }
      return latest;
    },
    onSuccess: async (d) => {
      await setMine(d);
      router.back();
    },
    onError: (e) => setError(t(errorKey(e))),
  });
  const remove = useMutation({
    mutationFn: () => api.provider.removeCredential(existing!.id),
    onSuccess: async (d) => {
      await setMine(d);
      router.back();
    },
    onError: (e) => setError(t(errorKey(e))),
  });

  const fileOf = (part: PaperPart) => saved?.files.find((f) => f.part === part)?.id;
  const submit = () => {
    if (!kind || !issuer.trim() || !identifier.trim()) return setError(t('errors.requiredField'));
    if ((issuedOn && !isValidIsoDate(issuedOn)) || (expiresOn && !isValidIsoDate(expiresOn))) return setError(t('errors.invalidDate'));
    if (needsRegisterCheck(kind) && !expiresOn) return setError(t('join.licenceNeedsExpiry'));
    if (papersAvailable() && partsFor(kind).some((p) => !picked[p] && !fileOf(p))) return setError(t('join.needPictures'));
    setError(null);
    save.mutate();
  };
  const number = kind === 'NATIONAL_ID' ? 'join.numberLabel_NATIONAL_ID' : kind && needsRegisterCheck(kind) ? 'join.numberLabel_LICENSE' : 'join.numberLabel_OTHER';

  return (
    <Screen testID="paper-screen" error={error} errorTestID="paper-error" header={<Header back title={t(fixed ? `provider.cred_${fixed}` : 'join.addOther')} />} footer={<Button testID="credential-save" label={t('common.save')} onPress={submit} loading={save.isPending} disabled={remove.isPending} />}>
      {demo ? <Notice tone="demo" body={t('join.demoPapers')} testID="demo-papers" /> : null}
      {saved?.reviewNote ? <Notice tone="warning" title={t('provider.reviewerNote')} body={saved.reviewNote} /> : null}
      {fixed ? null : <Select testID="credential-kind" label={t('provider.credentialKind')} value={kind} onChange={setKind} options={extra.map((k) => ({ value: k, label: t(`provider.cred_${k}`) }))} />}
      {kind ? (
        <View style={{ gap: spacing.md }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
            {partsFor(kind).map((part) => (
              <View key={part} style={{ flexGrow: 1, flexBasis: 150, maxWidth: 360 }}>
                <PictureSlot testID={`picture-${part}`} label={t(kind === 'NATIONAL_ID' ? `join.side_${part}` : 'join.side_ONE')} fileId={fileOf(part)} picked={picked[part]} onPick={(p) => { setPicked((s) => ({ ...s, [part]: p })); setError(null); }} />
              </View>
            ))}
          </View>
          {papersAvailable() ? <Text variant="caption" color="textTertiary">{t('join.photoHint')}</Text> : <Notice tone="info" icon="cloud-upload" body={t('join.browserOnly')} />}
        </View>
      ) : null}
      <TextField testID="credential-identifier" label={t(number)} value={identifier} onChangeText={setIdentifier} autoCapitalize="characters" autoCorrect={false} keyboardType={kind === 'NATIONAL_ID' ? 'number-pad' : 'default'} ltr />
      <TextField testID="credential-issuer" label={t('provider.credentialIssuer')} value={issuer} onChangeText={setIssuer} />
      <TextField testID="credential-issued" label={t('provider.issuedOn')} optional placeholder="YYYY-MM-DD" value={issuedOn} onChangeText={(v) => setIssuedOn(maskDate(v))} keyboardType="number-pad" ltr />
      <TextField testID="credential-expires" label={t('provider.expiresOn')} optional={!kind || !needsRegisterCheck(kind)} placeholder="YYYY-MM-DD" value={expiresOn} onChangeText={(v) => setExpiresOn(maskDate(v))} keyboardType="number-pad" ltr />
      {existing && !REQUIRED_CREDENTIALS[type].includes(existing.kind) ? <Button testID="credential-remove" label={t('join.removePaper')} variant="danger" icon="trash-2" loading={remove.isPending} onPress={() => remove.mutate()} /> : null}
      <Text variant="caption" color="textTertiary">{t('join.privacy')}</Text>
    </Screen>
  );
}

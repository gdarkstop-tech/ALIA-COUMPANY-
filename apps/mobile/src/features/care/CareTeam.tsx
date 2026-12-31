import type { TranslationKey } from '@ghayarly/i18n';
import type { CareTeam, CareTeamMember, ProviderCard } from '@ghayarly/shared';
import { radii, spacing } from '@ghayarly/tokens';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Linking, View } from 'react-native';
import { cairoDay, cairoTime } from '@/features/booking/shared';
import { CARE_KEY } from '@/features/care/hooks';
import { api, ApiError, errorKey } from '@/lib/api';
import { ltr, own } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { Avatar, Button, Checkbox, Icon, LoadingScreen, Notice, PressableScale, RatingLine, Rows, Section, Sheet, Text, TextField, useToast } from '@/ui';

const teamKey = (patientId: string) => [...CARE_KEY, 'team', patientId];
/** Someone the server does not count among the patient's clinicians gets no answer, and the card simply is not there. */
export const useCareTeam = (patientId: string | undefined, enabled = true) =>
  useQuery({ queryKey: teamKey(patientId ?? ''), queryFn: () => api.care.team(patientId!), enabled: Boolean(patientId) && enabled, retry: (n, e) => !(e instanceof ApiError) && n < 2 });

function useTeamAction(patientId: string, message: TranslationKey) {
  const qc = useQueryClient();
  const toast = useToast();
  const { t } = useI18n();
  return {
    onSuccess: async (team?: CareTeam) => {
      if (team) qc.setQueryData(teamKey(patientId), team);
      await qc.invalidateQueries({ queryKey: CARE_KEY });
      toast(t(message));
    },
  };
}

function useVisitLine() {
  const { t, locale } = useI18n();
  return (m: CareTeamMember) =>
    m.visitStatus === 'IN_PROGRESS' ? t('team.visitNow') : t(m.visitStatus === 'COMPLETED' ? 'team.lastVisit' : 'team.nextVisit', { when: `${cairoDay(m.visitAt, locale)} ${cairoTime(m.visitAt, locale)}` });
}

function Person({ name, photoId, line, note, end, testID }: { name: string; photoId: string | null; line?: string; note?: string | null; end?: ReactNode; testID?: string }) {
  return (
    <View testID={testID} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg, paddingVertical: spacing.sm }}>
      <Avatar name={name} photoId={photoId} size={52} />
      <View style={{ flex: 1 }}>
        <Text variant="title3">{name}</Text>
        {line ? <Text variant="footnote" color="textSecondary">{line}</Text> : null}
        {note ? <Text variant="footnote" color="textTertiary">{note}</Text> : null}
      </View>
      {end}
    </View>
  );
}

/** For the doctor: the nurse who comes to this patient now, and the number. For the nurse: the doctor. Never an earlier one. */
export function ColleagueSection({ patientId, enabled = true }: { patientId: string; enabled?: boolean }) {
  const { t, pickL } = useI18n();
  const { colors } = useTheme();
  const line = useVisitLine();
  const q = useCareTeam(patientId, enabled);
  const [choosing, setChoosing] = useState(false);
  const team = q.data;
  if (!team || team.viewer === 'PATIENT') return null;
  const doctor = team.viewer === 'DOCTOR';
  const m = doctor ? team.nurse : team.doctor;
  const rec = team.recommendation;
  return (
    <Section title={t(doctor ? 'team.nurseNow' : 'team.doctorNow')} testID="colleague-section">
      {m ? (
        <Person
          testID="colleague"
          name={pickL(m, 'name')}
          photoId={m.photoId}
          line={line(m)}
          note={m.phone ? ltr(m.phone) : t(doctor ? 'team.nurseNoPhone' : 'team.doctorNoPhone')}
          end={m.phone ? (
            <PressableScale testID="colleague-call" accessibilityRole="button" accessibilityLabel={t('team.callName', { name: own(pickL(m, 'name')) })} onPress={() => void Linking.openURL(`tel:${m.phone}`).catch(() => undefined)} style={{ width: 52, height: 52, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="phone" size={21} color="primary" alive />
            </PressableScale>
          ) : null}
        />
      ) : (
        <Text testID="colleague-none" variant="callout" color="textSecondary">{t(!team.visible ? 'team.hidden' : doctor ? 'team.noNurse' : 'team.noDoctor')}</Text>
      )}
      {doctor && !m ? (
        rec ? (
          <View style={{ gap: spacing.sm }}>
            <Notice testID="recommended" tone="success" icon="user-plus" title={t('team.recommended', { name: own(pickL(rec.nurse, 'name')) })} body={t('team.recommendedBody')} />
            <Button testID="recommend-other" label={t('team.recommendOther')} variant="ghost" size="sm" fullWidth={false} onPress={() => setChoosing(true)} />
          </View>
        ) : (
          <Button testID="recommend-nurse" label={t('team.recommend')} variant="secondary" icon="user-plus" onPress={() => setChoosing(true)} />
        )
      ) : null}
      {doctor ? <RecommendSheet patientId={patientId} visible={choosing} onClose={() => setChoosing(false)} /> : null}
    </Section>
  );
}

/** Approved nurses, one to choose, and a word to the patient about why. */
function RecommendSheet({ patientId, visible, onClose }: { patientId: string; visible: boolean; onClose: () => void }) {
  const { t, pickL } = useI18n();
  const { colors } = useTheme();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [nurse, setNurse] = useState<ProviderCard | null>(null);
  const [note, setNote] = useState('');
  useEffect(() => {
    const h = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(h);
  }, [text]);
  const query = { type: 'NURSE' as const, q: q || undefined, acceptingOnly: 'true' as const };
  const nurses = useQuery({ queryKey: ['providers', query], queryFn: () => api.providers.search(query), enabled: visible });
  const after = useTeamAction(patientId, 'team.sent');
  const send = useMutation({
    mutationFn: () => api.care.recommendNurse(patientId, { nurseUserId: nurse!.userId, note: note.trim() || undefined }),
    onSuccess: async (team) => {
      await after.onSuccess(team);
      setNurse(null);
      setNote('');
      onClose();
    },
  });
  return (
    <Sheet visible={visible} onClose={onClose} title={t('team.recommend')} testID="recommend-sheet">
      <Text variant="footnote" color="textSecondary">{t('team.recommendBody')}</Text>
      <TextField testID="recommend-search" label={t('common.search')} value={text} onChangeText={setText} returnKeyType="search" />
      {nurses.isPending ? <LoadingScreen shape="people" /> : nurses.error ? <Notice tone="danger" body={t(errorKey(nurses.error))} /> : !nurses.data.length ? <Text variant="callout" color="textTertiary">{t('team.noNurses')}</Text> : (
        <View accessibilityRole="radiogroup">
          <Rows>
            {nurses.data.slice(0, 8).map((n) => {
              const name = pickL(n, 'displayName');
              const chosen = nurse?.userId === n.userId;
              return (
                <PressableScale key={n.userId} testID={`recommend-${n.userId}`} accessibilityRole="radio" aria-checked={chosen} accessibilityLabel={name} onPress={() => setNurse(n)} scaleTo={0.99} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md }}>
                  <Avatar name={name} photoId={n.photoId} size={44} />
                  <View style={{ flex: 1 }}>
                    <Text variant="body" weight={chosen ? 'semibold' : 'medium'}>{name}</Text>
                    {n.rating ? <RatingLine average={n.rating.average} count={n.rating.count} /> : <Text variant="footnote" color="textTertiary">{t('common.yearsExperience', { count: n.yearsExperience })}</Text>}
                  </View>
                  {chosen ? <Icon name="circle-check" size={24} color="primary" /> : <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: colors.borderControl }} />}
                </PressableScale>
              );
            })}
          </Rows>
        </View>
      )}
      {nurse ? <TextField testID="recommend-note" label={t('team.note')} hint={t('team.noteHint')} value={note} onChangeText={setNote} multiline maxLength={300} optional /> : null}
      {send.error ? <Notice tone="danger" body={t(send.error instanceof ApiError && send.error.code === 'CLINICIAN_NOT_AVAILABLE' ? 'team.err_CLINICIAN_NOT_AVAILABLE' : errorKey(send.error))} /> : null}
      <Button testID="recommend-send" label={t('team.send')} disabled={!nurse} loading={send.isPending} onPress={() => send.mutate()} />
    </Sheet>
  );
}

/** On the patient's home: the nurse their doctor chose for them, until they book or say no. */
export function RecommendedNurse({ patientId }: { patientId: string | undefined }) {
  const { t, pickL } = useI18n();
  const router = useRouter();
  const rec = useCareTeam(patientId).data?.recommendation;
  const after = useTeamAction(patientId ?? '', 'team.closed');
  const close = useMutation({ mutationFn: (id: string) => api.care.closeRecommendation(id), onSuccess: () => after.onSuccess() });
  if (!rec) return null;
  return (
    <Section title={t('team.forYou', { doctor: own(pickL(rec, 'doctorName')) })} testID="recommended-nurse">
      <Person name={pickL(rec.nurse, 'name')} photoId={rec.nurse.photoId} line={t('roles.NURSE')} note={rec.note} />
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <View style={{ flex: 1 }}><Button testID="recommended-open" label={t('team.seeAndBook')} size="md" onPress={() => router.push({ pathname: '/patient/provider/[id]', params: { id: rec.nurse.userId } })} /></View>
        <Button testID="recommended-close" label={t('team.noThanks')} variant="ghost" size="md" fullWidth={false} loading={close.isPending} onPress={() => close.mutate(rec.id)} />
      </View>
    </Section>
  );
}

/** For the patient: who the app counts as their doctor and nurse now, and whether the two may know of each other. */
export function MyTeamSection({ patientId }: { patientId: string }) {
  const { t, pickL } = useI18n();
  const line = useVisitLine();
  const team = useCareTeam(patientId).data;
  const after = useTeamAction(patientId, 'common.saved');
  const set = useMutation({ mutationFn: (visible: boolean) => api.care.setTeamVisible(patientId, visible), onSuccess: after.onSuccess });
  if (!team) return null;
  const people = [team.doctor && (['DOCTOR', team.doctor] as const), team.nurse && (['NURSE', team.nurse] as const)].filter((x) => x !== null);
  return (
    <Section title={t('team.mine')} testID="my-team">
      {people.length ? (
        <Rows>{people.map(([role, m]) => <Person key={role} testID={`my-${role}`} name={pickL(m, 'name')} photoId={m.photoId} line={t(`roles.${role}`)} note={line(m)} />)}</Rows>
      ) : <Text variant="callout" color="textSecondary">{t('team.mineNone')}</Text>}
      <Checkbox testID="team-visible" checked={team.visible} onChange={(v) => set.mutate(v)} label={t('team.share')}>
        <Text variant="caption" color="textSecondary">{t('team.shareBody')}</Text>
      </Checkbox>
      {set.error ? <Notice tone="danger" body={t(errorKey(set.error))} /> : null}
    </Section>
  );
}

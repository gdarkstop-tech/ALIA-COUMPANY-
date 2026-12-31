import type { Appointment, VisitFailureCategory } from '@ghayarly/shared';
import { VISIT_FAILURE_CATEGORIES } from '@ghayarly/shared';
import { layout, spacing } from '@ghayarly/tokens';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSegments } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { own } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { Button, Chip, Icon, Notice, PressableScale, Rows, Section, Sheet, Text, TextField, useToast } from '@/ui';
import { play, useMotionOn, type Keyframes } from '@/ui/motion/motion';
import { bookingErrorKey, cairoShortDay, cairoTime, isTodayInCairo } from './shared';

const isHome = (a: Appointment) => a.kind === 'NURSE_HOME_VISIT' || a.kind === 'DOCTOR_HOME_VISIT';

/** Visits whose hour has passed and that nobody closed, the latest first. Asked again every minute: the question comes to the clinician. */
export function useAwaitingOutcome(enabled = true) {
  const q = useQuery({ queryKey: ['appointments', 'provider', 'upcoming'], enabled, queryFn: () => api.appointments.mine('upcoming'), refetchInterval: 60_000 });
  return (q.data ?? []).filter((a) => a.awaitsOutcome).reverse();
}

const MISSED = ['SILENT', 'EXCUSED', 'LATE'] as const;
type Why = (typeof MISSED)[number] | 'UNABLE' | VisitFailureCategory;

/** Why it did not happen, in the clinician's words. For a clinic: the patient did not come, or the doctor could not receive them. */
export function MissedSheet({ a, onClose }: { a: Appointment | null; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const [why, setWhy] = useState<Why | null>(null);
  const [text, setText] = useState('');
  const home = Boolean(a && isHome(a));
  const correcting = a?.status === 'COMPLETED';
  const close = () => {
    setWhy(null);
    setText('');
    save.reset();
    onClose();
  };
  const save = useMutation({
    mutationFn: async () => {
      if (!a || !why) return;
      if (home && !correcting) await api.appointments.progress(a.id, 'FAIL', { failureCategory: why as VisitFailureCategory, reason: text.trim() || undefined });
      else if (why === 'UNABLE') await api.appointments.progress(a.id, 'FAIL', { failureCategory: 'PROVIDER_UNABLE', reason: text.trim() || undefined });
      else await api.appointments.progress(a.id, 'NO_SHOW', { reason: text.trim() });
    },
    onSuccess: async () => {
      await Promise.all([qc.invalidateQueries({ queryKey: ['appointments'] }), qc.invalidateQueries({ queryKey: ['appointment', a?.id] }), qc.invalidateQueries({ queryKey: ['dashboard'] })]);
      toast(t(home || why === 'UNABLE' ? 'booking.askFailed' : 'booking.askMissed'));
      close();
    },
  });
  const choices: { value: Why; label: string }[] =
    home && !correcting
      ? VISIT_FAILURE_CATEGORIES.map((c) => ({ value: c, label: t(`booking.fail_${c}`) }))
      : [...MISSED.map((c) => ({ value: c as Why, label: t(`booking.miss_${c}`) })), ...(correcting ? [] : [{ value: 'UNABLE' as const, label: t('booking.miss_UNABLE') }])];
  const mine = why === 'UNABLE' || why === 'PROVIDER_UNABLE';
  // The words are the record: a chosen reason only fills them in.
  const choose = (c: (typeof choices)[number]) => {
    if (!text.trim() || choices.some((x) => x.label === text)) setText(c.value === 'OTHER' ? '' : c.label);
    setWhy(c.value);
  };
  return (
    <Sheet visible={a !== null} onClose={close} testID="missed-sheet" title={t(home ? 'booking.missTitleHome' : 'booking.missTitle')}>
      {a ? <Text variant="callout" color="textSecondary">{t('booking.missBody', { name: own(a.patient.displayName) })}</Text> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {choices.map((c) => <Chip key={c.value} testID={`missed-${c.value}`} label={c.label} selected={why === c.value} onPress={() => choose(c)} />)}
      </View>
      <TextField testID="missed-reason" label={t('booking.reason')} value={text} onChangeText={(v) => { setText(v); if (!why) setWhy(home ? 'OTHER' : 'SILENT'); }} multiline maxLength={500} />
      {mine ? <Notice tone="info" body={t('booking.missRefund')} testID="missed-refund" /> : null}
      {save.error ? <Notice tone="danger" body={t(bookingErrorKey(save.error))} /> : null}
      <Button testID="missed-save" label={t('booking.missSave')} loading={save.isPending} disabled={!why || text.trim().length < 3} onPress={() => save.mutate()} />
    </Sheet>
  );
}

/** One tap for "yes": nothing has to be opened. */
function useDone() {
  const { t } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (a: Appointment) => api.appointments.progress(a.id, 'COMPLETE'),
    onSuccess: async () => {
      await Promise.all([qc.invalidateQueries({ queryKey: ['appointments'] }), qc.invalidateQueries({ queryKey: ['dashboard'] })]);
      toast(t('booking.askDone'));
    },
    onError: (e) => toast(t(bookingErrorKey(e)), 'error'),
  });
}

/** `first`: only one answer on a page is the orange one. `floating`: in the notice, with room for the closing cross. */
function Question({ a, onMissed, testID, first = true, floating = false }: { a: Appointment; onMissed: () => void; testID: string; first?: boolean; floating?: boolean }) {
  const { t, locale } = useI18n();
  const done = useDone();
  const home = isHome(a);
  // On the narrowest phones the words need the room of the marks.
  const marks = useWindowDimensions().width >= 360;
  return (
    <View style={{ gap: spacing.md }}>
      <View style={{ paddingEnd: floating ? 32 : 0 }}>
        <Text variant="title3">{t(home ? 'booking.askTitleHome' : 'booking.askTitle', { name: own(a.patient.displayName) })}</Text>
        <Text variant="footnote" color="textSecondary">{`${isTodayInCairo(a.startsAt) ? '' : `${cairoShortDay(a.startsAt, locale)} · `}${cairoTime(a.startsAt, locale)} · ${t(`booking.kind_${a.kind}`)}`}</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <View style={{ flex: 1 }}><Button testID={`${testID}-yes`} label={t('booking.askYes')} icon={marks ? 'check' : undefined} size="md" variant={first ? 'primary' : 'soft'} loading={done.isPending} onPress={() => done.mutate(a)} /></View>
        <View style={{ flex: 1 }}><Button testID={`${testID}-no`} label={t(home ? 'booking.askNoHome' : 'booking.askNo')} icon={marks ? 'x' : undefined} size="md" variant="secondary" onPress={onMissed} /></View>
      </View>
    </View>
  );
}

const SHOWN = 3;

/** On the clinician's home: every visit still without an answer, before anything else. */
export function OutcomeSection() {
  const { t } = useI18n();
  const waiting = useAwaitingOutcome();
  const [missed, setMissed] = useState<Appointment | null>(null);
  return (
    <>
      {waiting.length ? (
        <Section title={waiting.length > 1 ? t('booking.askSection') : undefined} testID="outcome-section">
          <Rows>
            {waiting.slice(0, SHOWN).map((a, i) => (
              <View key={a.id} style={{ paddingVertical: spacing.md }}>
                <Question a={a} first={!i} testID={`outcome-${i}`} onMissed={() => setMissed(a)} />
              </View>
            ))}
          </Rows>
          {waiting.length > SHOWN ? <Text variant="footnote" color="textSecondary">{t('booking.askMore', { count: waiting.length - SHOWN })}</Text> : null}
        </Section>
      ) : null}
      <MissedSheet a={missed} onClose={() => setMissed(null)} />
    </>
  );
}

const SLIDE: Keyframes = { from: { opacity: 0, transform: [{ translateY: -60 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } };
const LATER = 30 * 60_000;

/**
 * The same question above every other page. It takes its own place and moves the page down, so it never covers anything;
 * "later" keeps it away for half an hour.
 */
export function WithOutcomeNotice({ approved, children }: { approved: boolean; children: ReactNode }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const on = useMotionOn();
  const waiting = useAwaitingOutcome(approved);
  const [until, setUntil] = useState(0);
  const [missed, setMissed] = useState<Appointment | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  const path = (useSegments() as string[]).slice(1).filter((s) => s !== '(tabs)');
  // The home page asks by itself; the visit's own page has the same buttons; nobody is disturbed over a wound photo.
  const quiet = !path.length || path[0] === 'index' || path[0] === 'appointment' || path[0] === 'wound';
  const a = quiet || now < until ? undefined : waiting[0];
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      {a ? (
        <Animated.View key={a.id} testID="outcome-notice" accessibilityRole="alert" style={[{ paddingTop: insets.top + spacing.md, paddingBottom: spacing.md, paddingHorizontal: layout.screenPadding, borderBottomWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.surface }, on ? play(SLIDE, { ms: 420 }) : null]}>
          <View style={{ width: '100%', maxWidth: layout.maxContentWidth, alignSelf: 'center', gap: spacing.xs }}>
            <PressableScale testID="outcome-later" accessibilityRole="button" accessibilityLabel={t('booking.askLater')} onPress={() => { setNow(Date.now()); setUntil(Date.now() + LATER); }} style={{ position: 'absolute', top: -8, end: 0, width: 44, height: 44, alignItems: 'flex-end', paddingEnd: 2, justifyContent: 'center', zIndex: 1 }}>
              <Icon name="x" size={18} color="textSecondary" />
            </PressableScale>
            <Question a={a} floating testID="outcome-notice" onMissed={() => setMissed(a)} />
            {waiting.length > 1 ? <Text variant="footnote" color="textSecondary">{t('booking.askMore', { count: waiting.length - 1 })}</Text> : null}
          </View>
        </Animated.View>
      ) : null}
      {/* The notice already keeps clear of the status bar. */}
      <SafeAreaInsetsContext.Provider value={a ? { ...insets, top: 0 } : insets}>
        <View style={{ flex: 1 }}>{children}</View>
      </SafeAreaInsetsContext.Provider>
      <MissedSheet a={missed} onClose={() => setMissed(null)} />
    </View>
  );
}

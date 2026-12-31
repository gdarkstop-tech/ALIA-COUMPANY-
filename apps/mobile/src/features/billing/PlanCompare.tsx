import type { TranslationKey } from '@ghayarly/i18n';
import type { PlanAllowance, PlanCode, PlanForClient } from '@ghayarly/shared';
import { spacing } from '@ghayarly/tokens';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { View } from 'react-native';
import { useAssistantStatus } from '@/features/assistant/hooks';
import { api, errorKey } from '@/lib/api';
import { formatNumber, money } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { Button, Icon, Notice, PressableScale, Rows, Text, useToast, type IconName } from '@/ui';

/** The visit the fee is shown on. */
const EXAMPLE_VISIT = 40_000;
/** The same rule as `app.service_fee`: whole pounds. */
const feeOf = (bps: number | null) => (bps ? Math.round((EXAMPLE_VISIT * bps) / 1_000_000) * 100 : 0);

type Row = { key: string; icon: IconName; title: TranslationKey; value: (a: PlanAllowance) => string; href: Href };

/** Each thing a plan changes: what the person has now, what this plan gives, and the page where it can be seen. */
export function PlanCompare({ plan, mine }: { plan: PlanForClient; mine: PlanForClient }) {
  const { t, locale, pickL } = useI18n();
  const router = useRouter();
  const ai = useAssistantStatus();
  const yes = (v: boolean) => t(v ? 'plans.included' : 'plans.notIncluded');
  const n = (v: number | null) => (v === null ? t('plans.noLimit') : formatNumber(v, locale));
  const rows: Row[] = [
    { key: 'family_day', icon: 'users', title: 'plans.row_family_day', value: (a) => yes(a.familyDay), href: '/patient/family' },
    { key: 'reminders', icon: 'bell', title: 'plans.row_reminders', value: (a) => n(a.reminders), href: '/patient/reminders' },
    { key: 'weekly', icon: 'calendar-days', title: 'plans.row_weekly', value: (a) => yes(a.weeklySummary), href: '/patient/week' },
    { key: 'wound_report', icon: 'file-text', title: 'plans.row_wound_report', value: (a) => yes(a.woundReport), href: '/patient/wounds' },
    { key: 'fee', icon: 'tag', title: 'plans.row_fee', value: (a) => (feeOf(a.serviceFeeBps) ? money(feeOf(a.serviceFeeBps), locale) : t('plans.noFee')), href: '/patient/care' },
    { key: 'assistant', icon: 'message-circle-question-mark', title: 'plans.row_assistant', value: (a) => t(`plans.assistant_${a.assistant}`), href: '/patient/assistant' },
    { key: 'questions', icon: 'message-circle', title: 'plans.row_questions', value: (a) => n(a.questionsPerWeek), href: '/patient/assistant' },
    { key: 'voice', icon: 'mic', title: 'plans.row_voice', value: (a) => n(a.voiceMinutesPerWeek), href: '/patient/assistant' },
  ];
  const own = plan.code === mine.code;
  return (
    <View style={{ gap: spacing.lg }}>
      <Rows end>
        {rows.map((r) => {
          const now = r.value(mine.allowance);
          const then = r.value(plan.allowance);
          const better = !own && now !== then;
          return (
            <PressableScale key={r.key} testID={`plan-row-${r.key}`} accessibilityRole="link" scaleTo={0.99} onPress={() => router.push(r.href)} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg, paddingVertical: spacing.lg }}>
              <Icon name={r.icon} size={24} color="primary" alive />
              <View style={{ flex: 1, gap: spacing.xs }}>
                <Text variant="callout" color="textSecondary">{t(r.title, { price: money(EXAMPLE_VISIT, locale) })}</Text>
                {own || !better ? (
                  <Text variant="title3" color={better || own ? 'text' : 'textSecondary'}>{own ? then : `${then} · ${t('plans.same')}`}</Text>
                ) : (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.xl, rowGap: spacing.xs }}>
                    <View style={{ minWidth: 96, flexShrink: 1 }}>
                      <Text variant="micro" color="textTertiary">{t('plans.now')}</Text>
                      <Text variant="callout" color="textSecondary">{now}</Text>
                    </View>
                    <View style={{ minWidth: 96, flexShrink: 1 }}>
                      <Text variant="micro" color="textTertiary">{t('plans.with', { plan: pickL(plan, 'name') })}</Text>
                      <Text variant="title3" testID={`plan-value-${r.key}`}>{then}</Text>
                    </View>
                  </View>
                )}
              </View>
              <Icon name="chevron-right" size={18} color="textTertiary" />
            </PressableScale>
          );
        })}
      </Rows>
      {ai.data?.library ? <Text variant="footnote" color="textSecondary" testID="plan-assistant-later">{t('plans.assistantLater')}</Text> : null}
      <View style={{ gap: spacing.xs }}>
        <Text variant="callout" weight="semibold">{t('plans.everyone')}</Text>
        <Text variant="footnote" color="textSecondary">{t('plans.everyoneBody')}</Text>
      </View>
    </View>
  );
}

/** Test version only: the server refuses it anywhere else. */
export function TryPlan({ plan, current }: { plan: PlanForClient; current: PlanCode }) {
  const { t, pickL } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const name = pickL(plan, 'name');
  const go = useMutation({
    mutationFn: () => api.billing.tryPlan(plan.code),
    onSuccess: async () => {
      await Promise.all([qc.invalidateQueries({ queryKey: ['entitlements'] }), qc.invalidateQueries({ queryKey: ['care'] }), qc.invalidateQueries({ queryKey: ['provider'] }), qc.invalidateQueries({ queryKey: ['ai'] })]);
      toast(t('plans.tried', { plan: name }));
    },
  });
  return (
    <Notice tone="demo" testID="plan-try-box" body={t('plans.tryNote')}>
      {go.error ? <Text variant="footnote" color="danger">{t(errorKey(go.error))}</Text> : null}
      {plan.code === current ? (
        <Text variant="callout" weight="semibold">{t('plans.trying', { plan: name })}</Text>
      ) : (
        <Button testID={`plan-try-${plan.code}`} size="md" label={plan.code === 'SILVER' ? t('plans.backToFree') : t('plans.try', { plan: name })} loading={go.isPending} onPress={() => go.mutate()} />
      )}
    </Notice>
  );
}

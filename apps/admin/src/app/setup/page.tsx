'use client';
import type { TranslationKey } from '@ghayarly/i18n';
import { INTEGRATION_GROUPS, type IntegrationCode, type IntegrationReadiness, type IntegrationsOverview, type ReadinessState } from '@ghayarly/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorNotice, useCan } from '@/components/ai';
import { useI18n } from '@/components/Providers';
import { formatDateTime, Shell } from '@/components/Shell';
import { api } from '@/lib/api';

const NAMES: Record<IntegrationCode, string> = {
  ANTHROPIC: 'Anthropic Claude',
  OPENAI: 'OpenAI',
  GEMINI: 'Google Gemini',
  QWEN: 'Qwen',
  KIMI: 'Kimi',
  GROK: 'Grok',
  MEDGEMMA: 'MedGemma',
  PAYMOB: 'Paymob',
  EMAIL: 'E-mail (SMTP)',
  SMS_TWILIO: 'Twilio SMS',
  SMS_VONAGE: 'Vonage SMS',
  OBJECT_STORAGE: 'S3 / KMS',
  APPLE_STOREKIT: 'Apple StoreKit',
  GOOGLE_PLAY: 'Google Play Billing',
  PUSH: 'Push',
};
const TONE: Record<ReadinessState, string> = { NOT_CONFIGURED: 'neutral', CONFIGURED: 'info', VERIFIED: 'success', ERROR: 'danger', DISABLED: 'warning' };
const KEY = ['integrations'];

/**
 * Owner Setup Center (ADR 0024). Readiness of every external service, read-only connection checks
 * and test messages to company recipients. The API never returns a secret value and this page has
 * no field to type one: credentials are set in the server's secret manager.
 */
export default function OwnerSetup() {
  const { t } = useI18n();
  const allowed = useCan()('integrations.manage');
  const q = useQuery({ queryKey: KEY, queryFn: () => api.integrations.overview(), enabled: allowed });
  return (
    <Shell title={t('setupCenter.title')}>
      {!allowed ? (
        <div className="notice info" data-testid="setup-no-permission">{t('setupCenter.noPermission')}</div>
      ) : (
        <div className="stack">
          <div className="notice info" data-testid="setup-note">{t('setupCenter.note')}</div>
          <ErrorNotice error={q.error} />
          {q.isPending ? <div className="skeleton" style={{ height: 240 }} /> : null}
          {q.data ? (
            <>
              <div className="row" style={{ gap: 8 }}>
                <span className="subtle">{t('setupCenter.environment')}</span>
                <span className="badge tone-primary" data-testid="setup-deployment">{t(`setupCenter.dep_${q.data.deployment ?? 'unknown'}`)}</span>
              </div>
              {INTEGRATION_GROUPS.map((g) => (
                <section key={g} className="stack" aria-labelledby={`grp-${g}`}>
                  <h2 id={`grp-${g}`}>{t(`setupCenter.grp_${g}`)}</h2>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 12, alignItems: 'start' }}>
                    {q.data.items.filter((i) => i.group === g).map((i) => <IntegrationCard key={i.code} item={i} recipients={q.data.testRecipients} />)}
                  </div>
                </section>
              ))}
            </>
          ) : null}
        </div>
      )}
    </Shell>
  );
}

function IntegrationCard({ item: i, recipients }: { item: IntegrationReadiness; recipients: IntegrationsOverview['testRecipients'] }) {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: KEY });
  const check = useMutation({ mutationFn: () => api.integrations.check(i.code), onSettled: refresh });
  const list = i.code === 'EMAIL' ? recipients.email : i.group === 'MESSAGING' ? recipients.sms : [];
  const [to, setTo] = useState(list[0]?.id ?? '');
  const send = useMutation({ mutationFn: () => api.integrations.testMessage(i.code, to), onSettled: refresh });
  const c = i.lastCheck;
  return (
    <article className="card stack" data-testid={`setup-${i.code}`} data-state={i.state} aria-label={NAMES[i.code]}>
      <div className="spread">
        <h3>{NAMES[i.code]}</h3>
        <span className="row" style={{ gap: 6 }}>
          {i.mode ? <span className="badge tone-neutral">{t(`opsAdmin.mode_${i.mode}`)}</span> : null}
          <span className={`badge tone-${TONE[i.state]}`} data-testid={`setup-${i.code}-state`}>{t(`setupCenter.st_${i.state}`)}</span>
        </span>
      </div>
      {i.reason ? <p className="muted">{t(`setupCenter.why_${i.reason}` as TranslationKey)}</p> : null}
      {i.actions.connection || c ? (
        <div role="status">
          <div className="subtle">
            {t('setupCenter.lastCheck')}: {c ? `${t(`setupCenter.kind_${c.kind}`)} · ${t(c.ok ? 'setupCenter.passed' : 'setupCenter.failed')} · ${formatDateTime(c.checkedAt, locale)}` : t('setupCenter.never')}
          </div>
          {c ? <div className="subtle" dir="ltr">{c.detail}</div> : null}
          {c && !c.currentKey ? <div className="notice warning">{t('setupCenter.oldKey')}</div> : null}
          {!i.remoteCheck && i.actions.connection ? <div className="subtle">{t('setupCenter.localOnly')}</div> : null}
        </div>
      ) : null}
      <ErrorNotice error={check.error ?? send.error} />
      {i.actions.connection ? (
        <button className="btn btn-sm btn-primary" disabled={check.isPending} onClick={() => check.mutate()} data-testid={`setup-${i.code}-test`}>
          {t(check.isPending ? 'setupCenter.testing' : 'setupCenter.test')}
        </button>
      ) : null}
      {i.actions.testMessage ? (
        <div className="row" style={{ gap: 8, alignItems: 'flex-end' }}>
          <label className="field" style={{ flex: 1 }}>
            <span>{t('setupCenter.recipient')}</span>
            <select className="input" value={to} onChange={(e) => setTo(e.target.value)}>
              {list.map((r) => <option key={r.id} value={r.id}>{r.masked}</option>)}
            </select>
          </label>
          <button className="btn btn-sm btn-secondary" disabled={send.isPending || !to} onClick={() => send.mutate()} data-testid={`setup-${i.code}-send`}>{t('setupCenter.sendTest')}</button>
        </div>
      ) : i.group === 'MESSAGING' && i.actions.connection && !list.length ? (
        <p className="subtle">{t('setupCenter.noRecipients')}</p>
      ) : null}
      <details data-testid={`setup-${i.code}-howto`}>
        <summary style={{ cursor: 'pointer', fontWeight: 600, minHeight: 32 }}>{t('setupCenter.howTo')}</summary>
        <div className="stack" style={{ gap: 10, marginTop: 8 }}>
          <div><strong>{t('setupCenter.account')}</strong><p className="muted">{t(`setupCenter.acct_${i.code}`)}</p></div>
          <div><strong>{t('setupCenter.get')}</strong><p className="muted">{t(`setupCenter.get_${i.code}`)}</p></div>
          {i.envVars.length ? (
            <>
              <div><strong>{t('setupCenter.put')}</strong><p className="muted">{t('setupCenter.putText')}</p></div>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0 }} aria-label={t('setupCenter.vars')}>
                {i.envVars.map((v) => (
                  <li key={v.name} className="spread" style={{ padding: '4px 0' }}>
                    <code className="mono" dir="ltr" style={{ overflowWrap: 'anywhere' }}>{v.name}</code>
                    <span className={`badge tone-${v.set ? 'success' : v.required ? 'warning' : 'neutral'}`}>{t(v.set ? 'setupCenter.set' : v.required ? 'setupCenter.missing' : 'setupCenter.optional')}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      </details>
    </article>
  );
}

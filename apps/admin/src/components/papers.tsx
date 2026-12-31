'use client';
import { paperLevel, REGISTER_LINKS, REGISTER_SOURCES, type ApplicationReview, type CheckLevel, type CredentialKind, type ProviderType, type RegisterSource, type ReviewCheck } from '@ghayarly/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { api, ApiError, apiPath } from '@/lib/api';
import { ErrorNotice } from './ai';
import { useI18n } from './Providers';
import { formatDateTime } from './Shell';

const TONE: Record<CheckLevel, string> = { OK: 'success', LOOK: 'warning', ALERT: 'danger' };
const fileUrl = (id: string) => apiPath(`/v1/provider-files/${id}`);

/**
 * One picture of an application. It opens large, never leaves the console's origin, and every view of a paper is audited
 * by the server. `profile`: the picture patients see, which is not a paper.
 */
export function PaperPicture({ id, name, caption, profile }: { id: string; name: string; caption: string; profile?: boolean }) {
  const src = profile ? apiPath(`/v1/profile-photos/${id}`) : fileUrl(id);
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <figure className="paper">
      <button type="button" className="paper-open" aria-label={t('papers.enlarge', { name })} onClick={() => dialog.current?.showModal()} data-testid="paper-picture">
        <img src={src} alt="" />
      </button>
      <figcaption className="subtle">{caption}</figcaption>
      <dialog ref={dialog} className="paper-dialog" aria-label={name} onClick={(e) => e.target === dialog.current && dialog.current?.close()}>
        <div className="spread">
          <strong>{name}</strong>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => dialog.current?.close()}>{t('papers.close')}</button>
        </div>
        <img src={src} alt={name} loading="lazy" />
      </dialog>
    </figure>
  );
}

function useCheckText() {
  const { t, locale } = useI18n();
  const date = (iso: string) => new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
  return (c: ReviewCheck): string => {
    const [age, years] = (c.detail ?? '').split('/').map(Number);
    if (c.level === 'OK') return t(`papers.ok_${c.code}`, { date: c.code === 'NATIONAL_ID' && c.detail ? date(c.detail) : '', age: age || 0, years: years || 0 });
    switch (c.code) {
      case 'EDITOR':
        return t('papers.bad_EDITOR', { name: c.detail ?? '' });
      case 'SAME_PICTURE':
        return t(c.detail === 'TWICE' ? 'papers.bad_SAME_PICTURE_TWICE' : 'papers.bad_SAME_PICTURE_OTHER_ACCOUNT');
      case 'SAME_NUMBER':
        return t(c.detail === 'APPROVED' ? 'papers.bad_SAME_NUMBER_APPROVED' : 'papers.bad_SAME_NUMBER');
      case 'EXPIRY':
        return c.detail ? t(c.level === 'ALERT' ? 'papers.bad_EXPIRY_PAST' : 'papers.bad_EXPIRY_SOON', { date: date(c.detail) }) : t('papers.bad_EXPIRY_NONE');
      case 'NATIONAL_ID':
        return t(c.detail === 'GENDER' ? 'papers.bad_NATIONAL_ID_GENDER' : 'papers.bad_NATIONAL_ID_NOT_EGYPTIAN_FORMAT');
      case 'EXPERIENCE':
        return t('papers.bad_EXPERIENCE', { age: age || 0, years: years || 0 });
      case 'PICTURE_SIZE':
        return t('papers.bad_PICTURE_SIZE', { size: c.detail ?? '' });
      default:
        return t('papers.bad_AI_MARK');
    }
  };
}

const ORDER: Record<CheckLevel, number> = { ALERT: 0, LOOK: 1, OK: 2 };
export function ChecksCard({ checks }: { checks: ReviewCheck[] }) {
  const { t } = useI18n();
  const text = useCheckText();
  return (
    <div className="card stack" data-testid="review-checks">
      <div>
        <h2>{t('papers.checks')}</h2>
        <p className="subtle">{t('papers.checksNote')}</p>
      </div>
      <ul className="checks">
        {[...checks].sort((a, b) => ORDER[a.level] - ORDER[b.level]).map((c, i) => (
          <li key={i} data-testid={`check-${c.code}`} data-level={c.level}>
            <div className="spread">
              <strong>{t(`papers.check_${c.code}`)}</strong>
              <span className={`badge tone-${TONE[c.level]}`}>{t(`papers.level_${c.level}`)}</span>
            </div>
            <div className="subtle">{c.kind ? `${t(`provider.cred_${c.kind}`)}: ` : ''}{text(c)}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}

const AI_OFF = ['FEATURE_DISABLED', 'AI_ROUTE_DISABLED', 'AI_NO_ELIGIBLE_MODEL', 'AI_BUDGET_NOT_SET', 'AI_BUDGET_EXHAUSTED'] as const;
export function useAiOffText() {
  const { t } = useI18n();
  return (code: string) => t(`papers.aiOff_${AI_OFF.find((c) => c === code) ?? 'OTHER'}`);
}

/** The AI's opinion about the pictures: labelled as such, and with no button that acts on it. */
export function AiCard({ userId, ai, canStart }: { userId: string; ai: ApplicationReview['ai']; canStart: boolean }) {
  const { t, locale } = useI18n();
  const off = useAiOffText();
  const qc = useQueryClient();
  const start = useMutation({ mutationFn: () => api.admin.checkPapersWithAi(userId), onSettled: () => qc.invalidateQueries({ queryKey: ['submission', userId] }) });
  const last = ai.latest;
  const running = last?.status === 'RUNNING';
  const paperName = (label: string) => {
    const [kind, part] = label.split(':') as [string, string | undefined];
    if (kind === 'SELFIE') return t('papers.selfie');
    const side = kind === 'NATIONAL_ID' && part ? ` (${t(part === 'BACK' ? 'papers.back' : 'papers.front')})` : '';
    return `${t(`provider.cred_${kind as CredentialKind}`)}${side}`;
  };
  const error = start.error instanceof ApiError && (start.error.code === 'AI_CHECK_RUNNING' || AI_OFF.some((c) => c === (start.error as ApiError).code)) ? null : start.error;
  return (
    <div className="card stack" data-testid="ai-look">
      <div>
        <h2>{t('papers.ai')}</h2>
        <p className="subtle">{t('papers.aiNote')}</p>
      </div>
      {ai.blocked ? <div className="notice info" data-testid="ai-off">{off(ai.blocked)}</div> : null}
      {running ? <div className="notice info" role="status">{t('papers.aiRunning')}</div> : null}
      {last?.status === 'FAILED' ? <div className="notice warning">{t('papers.aiFailed')}</div> : null}
      {last?.result ? (
        <>
          {last.simulated ? <div className="notice demo" data-testid="ai-simulated">{t('papers.aiSimulated')}</div> : null}
          <ul className="checks">
            {last.result.papers.map((p) => {
              const level = paperLevel(p);
              const found = [
                p.madeOrEdited !== 'NOT_SEEN' && t(`papers.ai_${p.madeOrEdited}`),
                p.looksLike !== 'EXPECTED' && t(`papers.ai_${p.looksLike}`),
                p.matchesTyped === 'NO' && t('papers.ai_NO'),
                !p.readable && t('papers.ai_unreadable'),
                ...p.concerns,
              ].filter((x): x is string => Boolean(x));
              return (
                <li key={p.paper} data-testid={`ai-${p.paper}`}>
                  <div className="spread">
                    <strong>{paperName(p.paper)}</strong>
                    <span className={`badge tone-${TONE[level]}`}>{t(`papers.level_${level}`)}</span>
                  </div>
                  {(found.length ? found : [t('papers.ai_fine')]).map((f, i) => <div key={i} className="subtle" dir="auto">{f}</div>)}
                </li>
              );
            })}
          </ul>
          <p className="subtle">{t('papers.aiBy', { model: last.model, date: formatDateTime(last.finishedAt ?? last.createdAt, locale) })}</p>
        </>
      ) : null}
      <ErrorNotice error={error} />
      {canStart && !ai.blocked && !running ? <button className="btn btn-secondary" disabled={start.isPending} onClick={() => start.mutate()} data-testid="ai-start">{t(last ? 'papers.aiAgain' : 'papers.aiStart')}</button> : null}
    </div>
  );
}

export type RegisterLook = { source: RegisterSource | ''; note: string };
/** Where the licence number was looked up. The database refuses to approve a licence without it. */
export function RegisterCheck({ type, value, onChange }: { type: ProviderType; value: RegisterLook; onChange: (v: RegisterLook) => void }) {
  const { t } = useI18n();
  return (
    <fieldset className="register" data-testid="register-check">
      <legend>{t('papers.registerTitle')}</legend>
      {REGISTER_LINKS[type].map((l) => (
        <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer">{t('papers.registerOpen')}</a>
      ))}
      {REGISTER_LINKS[type].length ? null : <p className="subtle">{t('papers.registerNoOnline')}</p>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
        <label className="field">
          <span>{t('papers.registerWhere')}</span>
          <select className="input" value={value.source} onChange={(e) => onChange({ ...value, source: e.target.value as RegisterSource | '' })} data-testid="register-source">
            <option value="">{t('papers.registerChoose')}</option>
            {REGISTER_SOURCES.map((s) => <option key={s} value={s}>{t(`papers.source_${s}`)}</option>)}
          </select>
        </label>
        <label className="field">
          <span>{t('papers.registerNote')}</span>
          <input className="input" value={value.note} maxLength={300} onChange={(e) => onChange({ ...value, note: e.target.value })} data-testid="register-note" />
        </label>
      </div>
    </fieldset>
  );
}

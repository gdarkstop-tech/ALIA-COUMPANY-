'use client';
import { ApiError } from '@ghayarly/api-client';
import { formatNumber } from '@ghayarly/i18n';
import { ASSISTANT_ACTIONS, ASSISTANT_REPLY_MODES, type AssistantAction, type AssistantReplyAdmin, type AssistantReplyBody } from '@ghayarly/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { AiTabs, ErrorNotice, useCan } from '@/components/ai';
import { useI18n, useToast } from '@/components/Providers';
import { formatDateTime, Shell } from '@/components/Shell';
import { api } from '@/lib/api';

const KEY = ['assistant-replies'];
const EMPTY: AssistantReplyBody = { phrases: [], mode: 'EXACT', replyAr: '', replyEn: '', guidance: '', action: null, active: true, reviewedBy: '' };
const bodyOf = ({ phrases, mode, replyAr, replyEn, guidance, action, active, reviewedBy }: AssistantReplyAdmin): AssistantReplyBody => ({ phrases, mode, replyAr, replyEn, guidance, action, active, reviewedBy });
/** One phrase per Enter or comma, Arabic commas and pasted lines too. */
const split = (text: string) => text.split(/[,،;؛\n]+/).map((x) => x.trim().slice(0, 60)).filter((x) => x.length >= 2);

/** What people say: each word or phrase is one pill. What is still being typed counts too. */
function Phrases({ value, typed, onChange, onType }: { value: string[]; typed: string; onChange: (v: string[]) => void; onType: (v: string) => void }) {
  const { t } = useI18n();
  const add = (text: string) => {
    onChange([...new Set([...value, ...split(text)])].slice(0, 20));
    onType('');
  };
  return (
    <div className="field">
      <label htmlFor="reply-phrases">{t('repliesAdmin.phrases')}</label>
      {value.length ? (
        <div className="row" style={{ gap: 6 }} data-testid="reply-phrases-list">
          {value.map((p) => (
            <button key={p} type="button" className="btn btn-sm btn-soft" dir="auto" aria-label={t('repliesAdmin.removePhrase', { phrase: p })} onClick={() => onChange(value.filter((x) => x !== p))}>
              {p} <span aria-hidden="true">×</span>
            </button>
          ))}
        </div>
      ) : null}
      <input
        id="reply-phrases" className="input" dir="auto" data-testid="reply-phrases" value={typed} placeholder={t('repliesAdmin.phrasesPlaceholder')} aria-describedby="reply-phrases-hint"
        onChange={(e) => (/[,،;؛\n]/.test(e.target.value) ? add(e.target.value) : onType(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            add(typed);
          } else if (e.key === 'Backspace' && !typed && value.length) onChange(value.slice(0, -1));
        }}
      />
      <span className="subtle" id="reply-phrases-hint">{t('repliesAdmin.phrasesHint')}</span>
    </div>
  );
}

function Editor({ initial, onDone }: { initial: AssistantReplyAdmin | null; onDone: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const box = useRef<HTMLElement>(null);
  const [f, setF] = useState<AssistantReplyBody>(initial ? bodyOf(initial) : EMPTY);
  const [typed, setTyped] = useState('');
  const set = (v: Partial<AssistantReplyBody>) => setF((x) => ({ ...x, ...v }));
  const phrases = [...new Set([...f.phrases, ...split(typed)])];
  const save = useMutation({
    mutationFn: () => (initial ? api.assistantReplies.update(initial.id, { ...f, phrases }) : api.assistantReplies.create({ ...f, phrases })),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: KEY });
      toast(t('repliesAdmin.saved'));
      onDone();
    },
  });
  // The form opens above a long list: bring it, and the cursor, to the person who asked for it.
  useEffect(() => {
    box.current?.scrollIntoView({ block: 'nearest' });
    box.current?.querySelector('input')?.focus({ preventScroll: true });
  }, []);
  const exact = f.mode === 'EXACT';
  const needsClinician = save.error instanceof ApiError && save.error.code === 'REPLY_NEEDS_CLINICIAN';
  const ready = phrases.length > 0 && ((exact ? f.replyAr : f.guidance)?.trim().length ?? 0) >= 2;
  return (
    <section ref={box} className="card" data-testid="reply-editor">
      <form className="stack" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <h2>{t(initial ? 'repliesAdmin.editTitle' : 'repliesAdmin.newTitle')}</h2>
        <Phrases value={f.phrases} typed={typed} onChange={(v) => set({ phrases: v })} onType={setTyped} />
        <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: 6 }}>
          <legend style={{ fontWeight: 600, padding: 0, marginBottom: 6 }}>{t('repliesAdmin.how')}</legend>
          {ASSISTANT_REPLY_MODES.map((m) => (
            <label key={m} className="row" style={{ gap: 8, minHeight: 32, flexWrap: 'nowrap', alignItems: 'baseline' }}>
              <input type="radio" name="reply-mode" style={{ accentColor: 'var(--navy, #0A1D3D)' }} checked={f.mode === m} onChange={() => set({ mode: m })} data-testid={`reply-mode-${m}`} />
              <span>{t(`repliesAdmin.mode_${m}`)} <span className="subtle">{t(`repliesAdmin.modeHint_${m}`)}</span></span>
            </label>
          ))}
        </fieldset>
        {exact ? (
          <>
            <div className="field"><label htmlFor="reply-ar">{t('repliesAdmin.replyAr')}</label><textarea id="reply-ar" className="input" dir="rtl" rows={4} maxLength={1500} value={f.replyAr ?? ''} data-testid="reply-ar" onChange={(e) => set({ replyAr: e.target.value })} /></div>
            <div className="field"><label htmlFor="reply-en">{t('repliesAdmin.replyEn')}</label><textarea id="reply-en" className="input" dir="ltr" rows={2} maxLength={1500} value={f.replyEn ?? ''} data-testid="reply-en" onChange={(e) => set({ replyEn: e.target.value })} /></div>
            <div className="field">
              <label htmlFor="reply-action">{t('repliesAdmin.action')}</label>
              <select id="reply-action" className="input" value={f.action ?? ''} data-testid="reply-action" onChange={(e) => set({ action: (e.target.value || null) as AssistantAction | null })}>
                <option value="">{t('repliesAdmin.noAction')}</option>
                {ASSISTANT_ACTIONS.map((a) => <option key={a} value={a}>{t(`assistant.action_${a}`)}</option>)}
              </select>
            </div>
          </>
        ) : (
          <div className="field"><label htmlFor="reply-guidance">{t('repliesAdmin.guidance')}</label><textarea id="reply-guidance" className="input" dir="auto" rows={4} maxLength={600} value={f.guidance ?? ''} placeholder={t('repliesAdmin.guidancePlaceholder')} data-testid="reply-guidance" onChange={(e) => set({ guidance: e.target.value })} /></div>
        )}
        {needsClinician || f.reviewedBy ? (
          <div className="notice warning">
            <div className="field" style={{ flex: 1 }}>
              <label htmlFor="reply-reviewed">{t('repliesAdmin.reviewedBy')}</label>
              <span className="subtle">{t('repliesAdmin.reviewedByHint')}</span>
              <input id="reply-reviewed" className="input" dir="auto" maxLength={120} value={f.reviewedBy ?? ''} data-testid="reply-reviewed" onChange={(e) => set({ reviewedBy: e.target.value })} />
            </div>
          </div>
        ) : null}
        <div className="row">
          <button className="btn btn-primary" type="submit" disabled={!ready || save.isPending} data-testid="reply-save">{t('aiAdmin.save')}</button>
          <button className="btn btn-secondary" type="button" onClick={onDone}>{t('common.cancel')}</button>
        </div>
        <ErrorNotice error={needsClinician ? null : save.error} />
      </form>
    </section>
  );
}

function ReplyCard({ r, onEdit }: { r: AssistantReplyAdmin; onEdit: () => void }) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const [asking, setAsking] = useState(false);
  const refresh = () => void qc.invalidateQueries({ queryKey: KEY });
  const toggle = useMutation({ mutationFn: () => api.assistantReplies.update(r.id, { ...bodyOf(r), active: !r.active }), onSuccess: refresh });
  const remove = useMutation({ mutationFn: () => api.assistantReplies.remove(r.id), onSuccess: () => { refresh(); toast(t('repliesAdmin.deleted')); } });
  return (
    <li className="card stack" data-testid="reply-card" style={{ gap: 10 }}>
      <div className="spread" style={{ alignItems: 'flex-start' }}>
        <strong dir="auto" style={{ flex: 1, minWidth: 0 }}>{r.phrases.join(locale === 'ar' ? '، ' : ', ')}</strong>
        <span className={`badge tone-${r.active ? 'success' : 'neutral'}`} data-testid="reply-state">{t(r.active ? 'repliesAdmin.on' : 'repliesAdmin.off')}</span>
      </div>
      <p dir="auto" style={{ margin: 0, whiteSpace: 'pre-line' }}>{r.mode === 'EXACT' ? r.replyAr : r.guidance}</p>
      <div className="subtle">
        {t(`repliesAdmin.mode_${r.mode}`)}
        {r.action ? ` · ${t('repliesAdmin.withButton', { page: t(`assistant.action_${r.action}`) })}` : ''}
        {r.reviewedBy ? ` · ${t('repliesAdmin.readBy', { name: r.reviewedBy })}` : ''}
        {r.mode === 'EXACT' ? ` · ${r.uses ? t('repliesAdmin.used', { count: formatNumber(r.uses, locale), when: formatDateTime(r.lastUsedAt!, locale) }) : t('repliesAdmin.notUsed')}` : ''}
      </div>
      {asking ? (
        <div className="row" role="group" aria-label={t('repliesAdmin.deleteAsk')}>
          <span>{t('repliesAdmin.deleteAsk')}</span>
          <button className="btn btn-sm btn-danger" disabled={remove.isPending} onClick={() => remove.mutate()} data-testid="reply-delete-confirm">{t('repliesAdmin.delete')}</button>
          <button className="btn btn-sm btn-secondary" onClick={() => setAsking(false)}>{t('common.cancel')}</button>
        </div>
      ) : (
        <div className="row">
          <button className="btn btn-sm btn-secondary" onClick={onEdit} data-testid="reply-edit">{t('aiAdmin.edit')}</button>
          <button className="btn btn-sm btn-secondary" disabled={toggle.isPending} onClick={() => toggle.mutate()} data-testid="reply-toggle">{t(r.active ? 'repliesAdmin.turnOff' : 'repliesAdmin.turnOn')}</button>
          <button className="btn btn-sm btn-ghost" onClick={() => setAsking(true)} data-testid="reply-delete">{t('repliesAdmin.delete')}</button>
        </div>
      )}
      <ErrorNotice error={toggle.error ?? remove.error} />
    </li>
  );
}

/** Type what a patient would type; see what they would get. Nothing is sent or counted. */
function TryIt() {
  const { t } = useI18n();
  const [message, setMessage] = useState('');
  const test = useMutation({ mutationFn: (m: string) => api.assistantReplies.test(m) });
  const r = test.data;
  return (
    <section className="card" data-testid="reply-try">
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if (message.trim()) test.mutate(message.trim()); }}>
        <h2>{t('repliesAdmin.tryTitle')}</h2>
        <div className="field">
          <label htmlFor="reply-try-message">{t('repliesAdmin.tryLabel')}</label>
          <input id="reply-try-message" className="input" dir="auto" maxLength={500} value={message} placeholder={t('repliesAdmin.tryPlaceholder')} data-testid="reply-try-message" onChange={(e) => setMessage(e.target.value)} />
        </div>
        <div><button className="btn btn-secondary" type="submit" disabled={!message.trim() || test.isPending} data-testid="reply-try-send">{t('repliesAdmin.trySend')}</button></div>
        {r ? (
          <div className={`notice ${r.result === 'EMERGENCY' ? 'danger' : r.result === 'NONE' ? 'info' : 'success'}`} role="status" data-testid="reply-try-result" data-result={r.result}>
            <div>
              <strong>{t(`repliesAdmin.try_${r.result}`, { phrase: r.phrase ?? '' })}</strong>
              {r.text ? <div dir="auto" style={{ whiteSpace: 'pre-line', marginTop: 4 }}>{r.text}</div> : null}
            </div>
          </div>
        ) : null}
        <ErrorNotice error={test.error} />
      </form>
    </section>
  );
}

/** Words the app's team wrote for the assistant: somebody says this, it answers that (ADR 0045). */
export default function RepliesPage() {
  const { t, locale } = useI18n();
  const allowed = useCan()('ai.config.manage');
  const list = useQuery({ queryKey: KEY, queryFn: () => api.assistantReplies.list(), enabled: allowed });
  const [editing, setEditing] = useState<AssistantReplyAdmin | 'new' | null>(null);
  return (
    <Shell title={t('aiAdmin.nav')}>
      <AiTabs />
      {!allowed ? <div className="notice info">{t('finance.noPermission')}</div> : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: 16, alignItems: 'start' }}>
          <div className="stack" style={{ gridColumn: 'span 1' }}>
            <p className="muted" style={{ margin: 0 }}>{t('repliesAdmin.intro')}</p>
            {editing ? <Editor key={editing === 'new' ? 'new' : editing.id} initial={editing === 'new' ? null : editing} onDone={() => setEditing(null)} /> : <div><button className="btn btn-primary" onClick={() => setEditing('new')} data-testid="reply-new">{t('repliesAdmin.new')}</button></div>}
            <ErrorNotice error={list.error} />
            {list.data && !list.data.length && !editing ? <div className="empty" data-testid="reply-empty">{t('repliesAdmin.empty')}</div> : null}
            <ul className="stack" style={{ listStyle: 'none', padding: 0, margin: 0 }} data-testid="reply-list">
              {(list.data ?? []).filter((r) => editing === null || editing === 'new' || r.id !== editing.id).map((r) => <ReplyCard key={r.id} r={r} onEdit={() => setEditing(r)} />)}
            </ul>
          </div>
          <div className="stack">
            <TryIt />
            <section className="card">
              <h2>{t('repliesAdmin.orderTitle')}</h2>
              <ol style={{ margin: '10px 0 0', paddingInlineStart: 22, display: 'grid', gap: 6, listStyleType: locale === 'ar' ? 'arabic-indic' : 'decimal' }}>
                {(['1', '2', '3', '4'] as const).map((n) => <li key={n}>{t(`repliesAdmin.order_${n}`)}</li>)}
              </ol>
            </section>
          </div>
        </div>
      )}
    </Shell>
  );
}

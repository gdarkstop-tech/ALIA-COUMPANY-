'use client';
import { PROMOTION_BODY_MAX, PROMOTION_KINDS, PROMOTION_PAGES, PROMOTION_PLACEMENTS, PROMOTION_TITLE_MAX, type AdminPromotion, type PromotionBody, type PromotionKind, type PromotionPlacement, type PromotionState } from '@ghayarly/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorNotice, useCan } from '@/components/ai';
import { useI18n, useToast } from '@/components/Providers';
import { formatDateTime, Shell } from '@/components/Shell';
import { api } from '@/lib/api';

const TONE: Record<PromotionState, string> = { LIVE: 'success', SCHEDULED: 'info', WAITING_APPROVAL: 'warning', TARGET_UNAVAILABLE: 'danger', PAUSED: 'neutral', ENDED: 'neutral' };

type Draft = { id: string | null; placement: PromotionPlacement; kind: PromotionKind; target: string; titleAr: string; titleEn: string; bodyAr: string; bodyEn: string; priority: string; startsAt: string; endsAt: string };
const EMPTY: Draft = { id: null, placement: 'PATIENT_HOME', kind: 'PAGE', target: 'DOCTORS', titleAr: '', titleEn: '', bodyAr: '', bodyEn: '', priority: '0', startsAt: '', endsAt: '' };

/** ISO instant ⇄ the value of a datetime-local field, in the reader's own time zone. */
const toField = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const toIso = (field: string) => (field ? new Date(field).toISOString() : null);

const draftOf = (p: AdminPromotion): Draft => ({
  id: p.id, placement: p.placement, kind: p.kind, target: p.target, titleAr: p.ownTitle ? p.titleAr : '', titleEn: p.ownTitle ? p.titleEn : '',
  bodyAr: p.bodyAr, bodyEn: p.bodyEn, priority: String(p.priority), startsAt: toField(p.startsAt), endsAt: toField(p.endsAt),
});

/** Ads inside the app (ADR 0030). Written here, approved here by whoever may approve product text. Never aimed at a person. */
export default function Ads() {
  const { t, locale } = useI18n();
  const can = useCan();
  const toast = useToast();
  const qc = useQueryClient();
  const mayWrite = can('ads.manage');
  const mayApprove = can('catalog.content.approve');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['ads'], queryFn: () => api.ops.promotions(), enabled: mayWrite || mayApprove });
  const done = async () => {
    setDraft(null);
    setRemoving(null);
    toast(t('adsAdmin.saved'));
    await qc.invalidateQueries({ queryKey: ['ads'] });
  };
  const save = useMutation({
    mutationFn: (d: Draft) => {
      const { id, priority, startsAt, endsAt, titleAr, titleEn, ...rest } = d;
      const body: PromotionBody = { ...rest, titleAr: titleAr.trim() || null, titleEn: titleEn.trim() || null, priority: Number(priority) || 0, endsAt: toIso(endsAt), ...(startsAt ? { startsAt: toIso(startsAt)! } : {}) };
      return id ? api.ops.updatePromotion(id, body) : api.ops.createPromotion({ ...body, active: true });
    },
    onSuccess: done,
  });
  const act = useMutation({ mutationFn: (run: () => Promise<unknown>) => run(), onSuccess: done });
  const targetName = (p: AdminPromotion) => {
    if (p.provider) return locale === 'ar' ? p.provider.displayNameAr : p.provider.displayNameEn;
    if (p.product) return locale === 'ar' ? p.product.nameAr : p.product.nameEn;
    return p.page ? t(`adsAdmin.page_${p.page}`) : '—';
  };
  const rows = q.data ?? [];
  return (
    <Shell title={t('adsAdmin.title')} actions={mayWrite && !draft ? <button className="btn btn-primary" onClick={() => { save.reset(); setDraft(EMPTY); }} data-testid="ad-new">{t('adsAdmin.create')}</button> : null}>
      <div className="stack">
        <p className="muted">{t('adsAdmin.note')}</p>
        {!mayWrite && !mayApprove ? <div className="notice info">{t('adsAdmin.noPermission')}</div> : null}
        {draft ? <AdForm draft={draft} onChange={setDraft} onCancel={() => setDraft(null)} onSave={() => save.mutate(draft)} pending={save.isPending} error={save.error} /> : null}
        <ErrorNotice error={q.error ?? act.error} />
        <div className="card tight" style={{ overflowX: 'auto' }} tabIndex={0} role="region" aria-label={t('adsAdmin.title')} data-testid="ads-table">
          {q.isLoading ? <div className="skeleton" style={{ height: 160 }} /> : null}
          {q.data && !rows.length ? <div className="empty">{t('adsAdmin.none')}</div> : null}
          {rows.length ? (
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">{t('adsAdmin.colAd')}</th>
                  <th scope="col">{t('adsAdmin.placement')}</th>
                  <th scope="col">{t('adsAdmin.target')}</th>
                  <th scope="col">{t('adsAdmin.colDates')}</th>
                  <th scope="col">{t('adsAdmin.colState')}</th>
                  <th scope="col">{t('adsAdmin.colActions')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id} data-testid="ad-row">
                    <td style={{ minWidth: 240 }}>
                      <strong lang="ar" dir="rtl">{p.titleAr}</strong>
                      <div lang="ar" dir="rtl">{p.bodyAr}</div>
                      <div className="subtle" lang="en" dir="ltr">{`${p.titleEn}: ${p.bodyEn}`}</div>
                      {p.isDemo ? <span className="badge tone-demo">{t('adsAdmin.demo')}</span> : null}
                    </td>
                    <td>{t(`adsAdmin.place_${p.placement}`)}</td>
                    <td><div className="subtle">{t(`adsAdmin.kind_${p.kind}`)}</div>{targetName(p)}</td>
                    <td><div>{formatDateTime(p.startsAt, locale)}</div><div className="subtle">{p.endsAt ? formatDateTime(p.endsAt, locale) : t('adsAdmin.noEnd')}</div></td>
                    <td><span className={`badge tone-${TONE[p.state]}`} data-testid="ad-state">{t(`adsAdmin.state_${p.state}`)}</span></td>
                    <td>
                      <div className="row" style={{ gap: 6 }}>
                        {mayApprove && !p.approvedAt ? <button className="btn btn-sm btn-secondary" disabled={act.isPending} onClick={() => act.mutate(() => api.ops.approvePromotion(p.id))} data-testid="ad-approve">{t('adsAdmin.approve')}</button> : null}
                        {mayWrite && removing !== p.id ? (
                          <>
                            <button className="btn btn-sm btn-secondary" disabled={act.isPending} onClick={() => act.mutate(() => api.ops.updatePromotion(p.id, { active: !p.active }))} data-testid="ad-pause">{t(p.active ? 'adsAdmin.pause' : 'adsAdmin.resume')}</button>
                            <button className="btn btn-sm btn-ghost" onClick={() => { save.reset(); setDraft(draftOf(p)); }} data-testid="ad-edit">{t('adsAdmin.edit')}</button>
                            <button className="btn btn-sm btn-ghost" onClick={() => setRemoving(p.id)} data-testid="ad-delete">{t('adsAdmin.delete')}</button>
                          </>
                        ) : null}
                        {removing === p.id ? (
                          <>
                            <span>{t('adsAdmin.deleteAsk')}</span>
                            <button className="btn btn-sm btn-danger" disabled={act.isPending} onClick={() => act.mutate(() => api.ops.deletePromotion(p.id))} data-testid="ad-delete-confirm">{t('adsAdmin.delete')}</button>
                            <button className="btn btn-sm btn-ghost" onClick={() => setRemoving(null)}>{t('opsAdmin.cancel')}</button>
                          </>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </div>
      </div>
    </Shell>
  );
}

function AdForm({ draft, onChange, onCancel, onSave, pending, error }: { draft: Draft; onChange: (d: Draft) => void; onCancel: () => void; onSave: () => void; pending: boolean; error: unknown }) {
  const { t, locale } = useI18n();
  const targets = useQuery({ queryKey: ['ad-targets'], queryFn: () => api.ops.promotionTargets() });
  const set = (part: Partial<Draft>) => onChange({ ...draft, ...part });
  const options: { value: string; label: string }[] =
    draft.kind === 'PAGE'
      ? PROMOTION_PAGES.map((p) => ({ value: p, label: t(`adsAdmin.page_${p}`) }))
      : draft.kind === 'PROVIDER'
        ? (targets.data?.providers ?? []).map((p) => ({ value: p.userId, label: locale === 'ar' ? p.displayNameAr : p.displayNameEn }))
        : (targets.data?.products ?? []).map((p) => ({ value: p.id, label: locale === 'ar' ? p.nameAr : p.nameEn }));
  // An ad whose clinician or product is no longer available keeps its target until another one is chosen.
  const known = !draft.target || options.some((o) => o.value === draft.target);
  const titleNeeded = draft.kind === 'PAGE' || Boolean(draft.titleAr.trim() || draft.titleEn.trim());
  const text = (key: 'titleAr' | 'titleEn' | 'bodyAr' | 'bodyEn', max: number, required: boolean) => {
    const ar = key.endsWith('Ar');
    return (
      <label className="field">
        <span>{t(`adsAdmin.${key}`)}</span>
        <input className="input" lang={ar ? 'ar' : 'en'} dir={ar ? 'rtl' : 'ltr'} value={draft[key]} onChange={(e) => set({ [key]: e.target.value })} minLength={3} maxLength={max} required={required} data-testid={`ad-${key}`} />
      </label>
    );
  };
  const columns = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 16 } as const;
  return (
    <form className="card stack" data-testid="ad-form" onSubmit={(e) => { e.preventDefault(); onSave(); }}>
      <h2>{t(draft.id ? 'adsAdmin.edit' : 'adsAdmin.create')}</h2>
      <div style={columns}>
        <label className="field">
          <span>{t('adsAdmin.placement')}</span>
          <select className="input" value={draft.placement} onChange={(e) => set({ placement: e.target.value as PromotionPlacement })} data-testid="ad-placement">
            {PROMOTION_PLACEMENTS.map((p) => <option key={p} value={p}>{t(`adsAdmin.place_${p}`)}</option>)}
          </select>
        </label>
        <label className="field">
          <span>{t('adsAdmin.kind')}</span>
          <select className="input" value={draft.kind} onChange={(e) => { const kind = e.target.value as PromotionKind; set({ kind, target: kind === 'PAGE' ? PROMOTION_PAGES[0] : '' }); }} data-testid="ad-kind">
            {PROMOTION_KINDS.map((k) => <option key={k} value={k}>{t(`adsAdmin.kind_${k}`)}</option>)}
          </select>
        </label>
        <label className="field">
          <span>{t('adsAdmin.target')}</span>
          <select className="input" value={draft.target} onChange={(e) => set({ target: e.target.value })} required data-testid="ad-target">
            {draft.kind === 'PAGE' ? null : <option value="">{t('adsAdmin.choose')}</option>}
            {known || targets.isPending ? null : <option value={draft.target}>{t('adsAdmin.state_TARGET_UNAVAILABLE')}</option>}
            {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
      </div>
      {draft.kind === 'PAGE' ? null : <p className="subtle">{t('adsAdmin.titleHint')}</p>}
      <div style={columns}>
        {text('titleAr', PROMOTION_TITLE_MAX, titleNeeded)}
        {text('titleEn', PROMOTION_TITLE_MAX, titleNeeded)}
        {text('bodyAr', PROMOTION_BODY_MAX, true)}
        {text('bodyEn', PROMOTION_BODY_MAX, true)}
      </div>
      <div style={columns}>
        <label className="field"><span>{t('adsAdmin.startsAt')}</span><input className="input" type="datetime-local" value={draft.startsAt} onChange={(e) => set({ startsAt: e.target.value })} data-testid="ad-starts" /></label>
        <label className="field"><span>{t('adsAdmin.endsAt')}</span><input className="input" type="datetime-local" value={draft.endsAt} min={draft.startsAt || undefined} onChange={(e) => set({ endsAt: e.target.value })} data-testid="ad-ends" /></label>
        <label className="field"><span>{t('adsAdmin.priority')}</span><input className="input" type="number" min={0} max={100} step={1} value={draft.priority} onChange={(e) => set({ priority: e.target.value })} data-testid="ad-priority" /></label>
      </div>
      <p className="subtle">{t('adsAdmin.approvalHint')}</p>
      <ErrorNotice error={error ?? targets.error} />
      <div className="row">
        <button className="btn btn-primary" type="submit" disabled={pending} data-testid="ad-save">{t('adsAdmin.save')}</button>
        <button className="btn btn-secondary" type="button" onClick={onCancel}>{t('opsAdmin.cancel')}</button>
      </div>
    </form>
  );
}

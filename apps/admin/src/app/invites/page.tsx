'use client';
import { PROVIDER_TYPES, type CreatedInvite, type InviteStatus, type ProviderType } from '@ghayarly/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { ErrorNotice, useCan } from '@/components/ai';
import { useI18n, useToast } from '@/components/Providers';
import { formatDateTime, Shell, StatusBadge } from '@/components/Shell';
import { api } from '@/lib/api';

const TONE: Record<InviteStatus, string> = { ACTIVE: 'success', USED: 'neutral', EXPIRED: 'neutral', REVOKED: 'danger' };
const KEY = ['invites'];

/** Invite codes (ADR 0031): the first gate for doctors and nurses. The code is shown once; the server keeps only its hash. */
export default function Invites() {
  const { t, locale } = useI18n();
  const mayManage = useCan()('provider.invites.manage');
  const toast = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [made, setMade] = useState<CreatedInvite | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const q = useQuery({ queryKey: KEY, queryFn: () => api.admin.invites(), enabled: mayManage });
  const revoke = useMutation({
    mutationFn: (id: string) => api.admin.revokeInvite(id),
    onSuccess: async () => {
      setAsking(null);
      await qc.invalidateQueries({ queryKey: KEY });
    },
  });
  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    toast(t('invites.copied'));
  };
  const rows = q.data ?? [];
  return (
    <Shell title={t('invites.title')} actions={mayManage && !open && !made ? <button className="btn btn-primary" onClick={() => setOpen(true)} data-testid="invite-new">{t('invites.create')}</button> : null}>
      <div className="stack">
        <p className="muted">{t('invites.note')}</p>
        {!mayManage ? <div className="notice info">{t('errors.forbidden')}</div> : null}
        {open ? (
          <InviteForm
            onCancel={() => setOpen(false)}
            onMade={async (invite) => {
              setOpen(false);
              setMade(invite);
              await qc.invalidateQueries({ queryKey: KEY });
            }}
          />
        ) : null}
        {made ? (
          <div className="card stack" role="status" data-testid="invite-made">
            <div>
              <h2>{t('invites.madeTitle')}</h2>
              <p className="muted">{`${t(`invites.type_${made.providerType}`)}${locale === 'ar' ? '، ' : ', '}${made.place}`}</p>
            </div>
            <div className="invite-code" dir="ltr" data-testid="invite-code">{made.code}</div>
            <p>{t('invites.madeNote')}</p>
            <div className="row">
              <button className="btn btn-primary" onClick={() => void copy(made.code)}>{t('invites.copy')}</button>
              <button className="btn btn-secondary" onClick={() => void copy(t(`invites.message_${made.providerType}`, { code: made.code, date: formatDateTime(made.expiresAt, locale) }))}>{t('invites.copyMessage')}</button>
              <button className="btn btn-ghost" onClick={() => setMade(null)} data-testid="invite-done">{t('invites.done')}</button>
            </div>
          </div>
        ) : null}
        <ErrorNotice error={q.error ?? revoke.error} />
        {mayManage ? (
          <div className="card tight" style={{ overflowX: 'auto' }} tabIndex={0} role="region" aria-label={t('invites.title')}>
            {q.isLoading ? <div className="skeleton" style={{ height: 160 }} /> : null}
            {q.data && !rows.length ? <div className="empty">{t('invites.none')}</div> : null}
            {rows.length ? (
              <table className="table" data-testid="invites-table">
                <thead>
                  <tr>
                    <th scope="col">{t('invites.colCode')}</th>
                    <th scope="col">{t('invites.colPeople')}</th>
                    <th scope="col">{t('invites.colUses')}</th>
                    <th scope="col">{t('invites.colUntil')}</th>
                    <th scope="col">{t('invites.colState')}</th>
                    <th scope="col">{t('adsAdmin.colActions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} data-testid="invite-row">
                      <td>
                        <strong>{r.place}</strong>
                        <div className="subtle">{t(`invites.type_${r.providerType}`)} <span className="mono" dir="ltr">{`••••-••${r.hint}`}</span></div>
                      </td>
                      <td>
                        {r.people.length ? (
                          r.people.map((p) => (
                            <div key={p.userId} className="row" style={{ gap: 8 }}>
                              {p.status ? <Link href={`/verification/${encodeURIComponent(p.userId)}`}>{p.name}</Link> : <span>{p.name}</span>}
                              {p.status ? <StatusBadge status={p.status} /> : <span className="subtle">{t('invites.noProfile')}</span>}
                            </div>
                          ))
                        ) : (
                          <span className="subtle">{t('invites.nobody')}</span>
                        )}
                      </td>
                      <td>{t('invites.uses', { n: r.usedCount, max: r.maxUses })}</td>
                      <td>{formatDateTime(r.expiresAt, locale)}</td>
                      <td><span className={`badge tone-${TONE[r.status]}`} data-testid="invite-state">{t(`invites.state_${r.status}`)}</span></td>
                      <td>
                        {r.status === 'ACTIVE' && asking !== r.id ? <button className="btn btn-sm btn-ghost" onClick={() => setAsking(r.id)} data-testid="invite-revoke">{t('invites.revoke')}</button> : null}
                        {asking === r.id ? (
                          <div className="row" style={{ gap: 6 }}>
                            <span>{t('invites.revokeAsk')}</span>
                            <button className="btn btn-sm btn-danger" disabled={revoke.isPending} onClick={() => revoke.mutate(r.id)} data-testid="invite-revoke-yes">{t('invites.revokeYes')}</button>
                            <button className="btn btn-sm btn-ghost" onClick={() => setAsking(null)}>{t('invites.revokeNo')}</button>
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
          </div>
        ) : null}
      </div>
    </Shell>
  );
}

function InviteForm({ onCancel, onMade }: { onCancel: () => void; onMade: (invite: CreatedInvite) => void }) {
  const { t } = useI18n();
  const [type, setType] = useState<ProviderType>('DOCTOR');
  const [place, setPlace] = useState('');
  const [maxUses, setMaxUses] = useState('1');
  const [days, setDays] = useState('14');
  const make = useMutation({ mutationFn: () => api.admin.createInvite({ providerType: type, place: place.trim(), maxUses: Number(maxUses), days: Number(days) }), onSuccess: onMade });
  return (
    <form className="card stack" data-testid="invite-form" onSubmit={(e) => { e.preventDefault(); make.mutate(); }}>
      <h2>{t('invites.create')}</h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
        <label className="field">
          <span>{t('invites.type')}</span>
          <select className="input" value={type} onChange={(e) => setType(e.target.value as ProviderType)} data-testid="invite-type">
            {PROVIDER_TYPES.map((p) => <option key={p} value={p}>{t(`invites.type_${p}`)}</option>)}
          </select>
        </label>
        <label className="field"><span>{t('invites.place')}</span><input className="input" value={place} onChange={(e) => setPlace(e.target.value)} required minLength={2} maxLength={120} data-testid="invite-place" /></label>
        <label className="field"><span>{t('invites.maxUses')}</span><input className="input" type="number" min={1} max={200} step={1} required value={maxUses} onChange={(e) => setMaxUses(e.target.value)} data-testid="invite-uses" /></label>
        <label className="field"><span>{t('invites.days')}</span><input className="input" type="number" min={1} max={90} step={1} required value={days} onChange={(e) => setDays(e.target.value)} data-testid="invite-days" /></label>
      </div>
      <ErrorNotice error={make.error} />
      <div className="row">
        <button className="btn btn-primary" type="submit" disabled={make.isPending} data-testid="invite-make">{t('invites.make')}</button>
        <button className="btn btn-secondary" type="button" onClick={onCancel}>{t('common.cancel')}</button>
      </div>
    </form>
  );
}

'use client';
import { hasPermission, isStaff, type Permission } from '@ghayarly/shared';
import type { IconGlyph } from '@ghayarly/tokens';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { api, ApiError } from '@/lib/api';
import { authClient } from '@/lib/auth-client';
import { BrandLockup, Icon } from './brand';
import { useI18n } from './Providers';

type NavKey = 'admin.overview' | 'admin.verification' | 'invites.nav' | 'admin.users' | 'admin.audit' | 'admin.features' | 'admin.security' | 'catalog.nav' | 'aiAdmin.nav' | 'woundAdmin.nav' | 'finance.nav' | 'rewardsAdmin.nav' | 'opsAdmin.nav' | 'adsAdmin.nav' | 'setupCenter.nav';
// `permissions`: shown when the account holds ANY of them (the API and the database enforce each action).
const NAV: { href: string; key: NavKey; icon: IconGlyph; permissions?: Permission[] }[] = [
  { href: '/', key: 'admin.overview', icon: 'house', permissions: ['provider.verification.review'] },
  { href: '/verification', key: 'admin.verification', icon: 'badge-check', permissions: ['provider.verification.review'] },
  { href: '/invites', key: 'invites.nav', icon: 'user-plus', permissions: ['provider.invites.manage'] },
  // Operations Center: care sections need ops.read; commerce sections need orders.manage / payments.read.
  { href: '/ops', key: 'opsAdmin.nav', icon: 'calendar-days', permissions: ['ops.read', 'orders.manage', 'payments.read'] },
  { href: '/catalog', key: 'catalog.nav', icon: 'shopping-bag', permissions: ['catalog.tetrasol.manage', 'catalog.content.approve'] },
  { href: '/ads', key: 'adsAdmin.nav', icon: 'megaphone', permissions: ['ads.manage', 'catalog.content.approve'] },
  { href: '/users', key: 'admin.users', icon: 'users', permissions: ['users.read'] },
  { href: '/audit', key: 'admin.audit', icon: 'history', permissions: ['audit.read'] },
  // Counts for registry readers; photos only through the research and presentation duties (ADR 0015).
  { href: '/wounds', key: 'woundAdmin.nav', icon: 'bandage', permissions: ['wound.registry.read', 'wound.research.access', 'wound.research.review', 'wound.presentation.manage'] },
  { href: '/finance', key: 'finance.nav', icon: 'wallet', permissions: ['finance.read'] },
  { href: '/rewards', key: 'rewardsAdmin.nav', icon: 'gift', permissions: ['finance.read'] },
  { href: '/ai', key: 'aiAdmin.nav', icon: 'message-circle-question-mark', permissions: ['ai.config.manage', 'ai.usage.read', 'ai.eval.manage', 'ai.clinical.review', 'ai.safety.review', 'knowledge.manage', 'catalog.tetrasol.manage'] },
  // ADMIN-only (the API and the database both enforce the ADMIN role).
  { href: '/features', key: 'admin.features', icon: 'sliders-horizontal', permissions: ['users.roles.grant'] },
  { href: '/setup', key: 'setupCenter.nav', icon: 'settings', permissions: ['integrations.manage'] },
  { href: '/security', key: 'admin.security', icon: 'lock' },
];

export function useMe() {
  return useQuery({ queryKey: ['me'], queryFn: () => api.me.get() });
}

export function Shell({ children, title, actions }: { children: ReactNode; title: string; actions?: ReactNode }) {
  const { t, locale, setLocale } = useI18n();
  const pathname = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const me = useMe();
  const status = useQuery({ queryKey: ['status'], queryFn: () => api.system.status() });
  const unauthenticated = me.error instanceof ApiError && me.error.status === 401;

  useEffect(() => {
    if (unauthenticated) router.replace('/login');
  }, [unauthenticated, router]);

  if (me.isPending || unauthenticated) {
    return (
      <div className="login-wrap">
        <div className="skeleton" style={{ width: 220 }} />
      </div>
    );
  }
  if (me.error) return <div className="login-wrap"><div className="notice danger">{String(me.error.message)}</div></div>;
  const roles = me.data.roles;
  if (!isStaff(roles)) {
    return (
      <div className="login-wrap">
        <div className="card login-card stack" data-testid="no-access">
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => setLocale(locale === 'ar' ? 'en' : 'ar')}>{locale === 'ar' ? 'English' : 'العربية'}</button>
          </div>
          <div className="login-brand"><BrandLockup width={190} /></div>
          <h2>{t('admin.noAccessTitle')}</h2>
          <p className="muted" style={{ margin: 0 }}>{t('admin.noPermission', { name: me.data.profile.displayName })}</p>
          <button className="btn btn-primary btn-block" data-testid="no-access-switch" onClick={async () => { await authClient.signOut(); qc.clear(); router.replace('/login'); }}>{t('admin.useOwnerAccount')}</button>
          {/* On the test link the app is at the root of the same address. */}
          {process.env.NEXT_PUBLIC_BASE_PATH ? <a className="btn btn-secondary btn-block" href="/">{t('admin.openApp')}</a> : null}
        </div>
      </div>
    );
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <BrandLockup width={132} onNavy testId="admin-brand" />
        </div>
        {NAV.filter((n) => !n.permissions || n.permissions.some((p) => hasPermission(roles, p))).map((n) => (
          <Link key={n.href} href={n.href} className={`nav-item ${(n.href === '/' ? pathname === '/' : pathname.startsWith(n.href)) ? 'active' : ''}`} data-testid={`nav-${n.href.replace('/', '') || 'overview'}`}>
            <Icon name={n.icon} />
            {t(n.key)}
          </Link>
        ))}
        <div className="sidebar-foot">
          <div>{me.data.profile.displayName}</div>
          <div className="row" style={{ gap: 6 }}>
            {roles.map((r) => (
              <span key={r} className="badge tone-primary">{t(`roles.${r}`)}</span>
            ))}
          </div>
          <div className="row">
            <button className="btn btn-sm btn-secondary" onClick={() => setLocale(locale === 'ar' ? 'en' : 'ar')} data-testid="admin-locale">
              {locale === 'ar' ? 'English' : 'العربية'}
            </button>
            <button className="btn btn-sm btn-ghost" style={{ color: 'inherit' }} onClick={async () => { await authClient.signOut(); router.replace('/login'); }} data-testid="admin-sign-out">
              {t('common.signOut')}
            </button>
          </div>
        </div>
      </aside>
      <main className="main">
        {status.data?.demoMode ? <div className="notice demo" style={{ marginBottom: 16 }} data-testid="admin-demo-banner">{t('app.demoModeBanner')}</div> : null}
        {!me.data.user.twoFactorEnabled ? (
          <div className="notice warning spread" style={{ marginBottom: 16 }} data-testid="mfa-warning">
            <span>{t('admin.mfaNotEnrolled')}</span>
            <Link href="/security" className="btn btn-sm btn-secondary">{t('admin.enableMfa')}</Link>
          </div>
        ) : null}
        <div className="topbar">
          <h1>{title}</h1>
          {actions}
        </div>
        {children}
      </main>
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const { t } = useI18n();
  const tone = status === 'APPROVED' ? 'success' : status === 'REJECTED' || status === 'SUSPENDED' ? 'danger' : status === 'CHANGES_REQUESTED' ? 'warning' : status === 'DRAFT' ? 'neutral' : 'info';
  return <span className={`badge tone-${tone}`} data-testid="status-badge">{t(`provider.status_${status as 'DRAFT'}`)}</span>;
}

/** A calendar date (YYYY-MM-DD) without a time of day. */
export function formatDate(date: string, locale: string) {
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
}

export function formatDateTime(iso: string | null | undefined, locale: string) {
  if (!iso) return '—';
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
}

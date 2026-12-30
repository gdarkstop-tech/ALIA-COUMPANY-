/**
 * Role model.
 *
 * Anyone may use the app as a PATIENT. DOCTOR and NURSE need an invite code first and then the
 * company's approval, and one account holds only one of the two (ADR 0031).
 * Internal roles are granted only by an ADMIN and are enforced again by PostgreSQL RLS —
 * this module is the shared vocabulary, never the security boundary on its own.
 */
export const ROLES = [
  'PATIENT',
  'DOCTOR',
  'NURSE',
  'ADMIN',
  'CLINICAL_REVIEWER',
  'SUPPORT',
  'TRUST_AND_SAFETY',
  'COMMERCE_MANAGER',
  'WOUND_RESEARCHER',
  'PRESENTATION_APPROVER',
] as const;
export type Role = (typeof ROLES)[number];

export const SELF_SELECTABLE_ROLES = ['PATIENT', 'DOCTOR', 'NURSE'] as const satisfies readonly Role[];
export type SelfSelectableRole = (typeof SELF_SELECTABLE_ROLES)[number];

export const CLINICIAN_ROLES = ['DOCTOR', 'NURSE'] as const satisfies readonly Role[];
export const STAFF_ROLES = [
  'ADMIN',
  'CLINICAL_REVIEWER',
  'SUPPORT',
  'TRUST_AND_SAFETY',
  'COMMERCE_MANAGER',
  'WOUND_RESEARCHER',
  'PRESENTATION_APPROVER',
] as const satisfies readonly Role[];
export type StaffRole = (typeof STAFF_ROLES)[number];

/** Roles for which multi-factor authentication is mandatory in production. */
export const MFA_REQUIRED_ROLES: readonly Role[] = [...CLINICIAN_ROLES, ...STAFF_ROLES];

export const PERMISSIONS = [
  'provider.verification.review',
  'provider.verification.decide',
  'provider.capacity.manage_any',
  /** Create and cancel the invite codes doctors and nurses need before they can apply. */
  'provider.invites.manage',
  'catalog.tetrasol.manage',
  'catalog.services.manage',
  'audit.read',
  'users.read',
  'users.roles.grant',
  'safety.reports.read',
  /** Approve customer-facing medical product text (separately from editing it). */
  'catalog.content.approve',
  /** Register company-owned brands the store may sell. */
  'catalog.brands.manage',
  /** Suspend / block / reactivate accounts and restrict clinician bookings. */
  'users.status.manage',
  'users.appeals.decide',
  /** AI providers, model routing, prices, quotas and budgets. */
  'ai.config.manage',
  'ai.usage.read',
  /** Write evaluation cases and run evaluations (spends company AI budget). */
  'ai.eval.manage',
  /** Approve sending patient data to an AI provider (DPA / privacy terms on file). */
  'ai.data.approve',
  /** Clinically review evaluation cases and answers; approve a model for a medical route. */
  'ai.clinical.review',
  /** Work the queue of reported AI answers (content access is audited). */
  'ai.safety.review',
  /** Write and edit medical knowledge articles (a clinical reviewer approves them). */
  'knowledge.manage',
  /** Wound registry counts and status (aggregates only — never a patient photo). */
  'wound.registry.read',
  /** Clinical quality review of research items (de-identified copies). */
  'wound.research.review',
  /** Build, freeze and use consented, de-identified research datasets; product-outcome analytics. */
  'wound.research.access',
  /** Prepare and approve presentation cases (a second approver signs each case). */
  'wound.presentation.manage',
  /** Finance Center: AI costs, budgets, verified revenue sources (aggregates; no health content). */
  'finance.read',
  /** Record provider invoices for cost reconciliation. Moves no money. */
  'finance.manage',
  /** Operations center: appointments, schedules, home visits, notification deliveries, incidents (no clinical records). */
  'ops.read',
  /** Operational actions: retry a delivery, cancel or escalate on someone's behalf (audited). */
  'ops.manage',
  /** TetraSol order fulfilment (picking, shipping, delivery, cancellations). */
  'orders.manage',
  /** Payment states and reconciliation. */
  'payments.read',
  /** Approve and issue refunds through the payment provider. */
  'payments.refund',
  /** Owner Setup Center: integration readiness and safe connection tests (never secret values). */
  'integrations.manage',
  /** Write, schedule and pause ads. Their text goes live only after `catalog.content.approve`. */
  'ads.manage',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/**
 * Least-privilege matrix for internal operations. Note what is *absent*: no staff role has
 * blanket read access to patient medical records. Clinical access is granted only through
 * patient consent / active care relationships (Milestone 3).
 */
export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  PATIENT: [],
  DOCTOR: [],
  NURSE: [],
  ADMIN: [
    'provider.verification.review',
    'provider.verification.decide',
    'provider.capacity.manage_any',
    'provider.invites.manage',
    'catalog.tetrasol.manage',
    'catalog.services.manage',
    'audit.read',
    'users.read',
    'users.roles.grant',
    'catalog.content.approve',
    'catalog.brands.manage',
    'users.status.manage',
    'users.appeals.decide',
    'ai.config.manage',
    'ai.usage.read',
    'ai.eval.manage',
    'ai.data.approve',
    'knowledge.manage',
    'wound.registry.read',
    'finance.read',
    'finance.manage',
    'ops.read',
    'ops.manage',
    'orders.manage',
    'payments.read',
    'payments.refund',
    'integrations.manage',
    'ads.manage',
  ],
  // Clinical reviewers approve medical product text and AI models for medical routes; commerce
  // managers can edit product text but never approve it.
  CLINICAL_REVIEWER: [
    'provider.verification.review',
    'provider.verification.decide',
    'catalog.content.approve',
    'ai.clinical.review',
    'ai.safety.review',
    'knowledge.manage',
    'wound.registry.read',
    'wound.research.review',
  ],
  SUPPORT: ['users.read', 'provider.verification.review'],
  TRUST_AND_SAFETY: ['audit.read', 'safety.reports.read', 'users.read', 'users.status.manage', 'users.appeals.decide', 'ai.safety.review'],
  // Commerce staff fulfil orders and see payment states — never appointments or clinical records.
  COMMERCE_MANAGER: ['catalog.tetrasol.manage', 'orders.manage', 'payments.read', 'ads.manage'],
  // Wound registry duties are separate from administration: research staff see de-identified copies
  // only; presentation approvers see one eligible case at a time. Neither sees the vault.
  WOUND_RESEARCHER: ['wound.registry.read', 'wound.research.access'],
  PRESENTATION_APPROVER: ['wound.registry.read', 'wound.presentation.manage'],
};

export function permissionsFor(roles: readonly Role[]): Set<Permission> {
  const out = new Set<Permission>();
  for (const role of roles) for (const p of ROLE_PERMISSIONS[role]) out.add(p);
  return out;
}

export function hasPermission(roles: readonly Role[], permission: Permission): boolean {
  return roles.some((r) => ROLE_PERMISSIONS[r].includes(permission));
}

export function isStaff(roles: readonly Role[]): boolean {
  return roles.some((r) => (STAFF_ROLES as readonly Role[]).includes(r));
}

export function requiresMfa(roles: readonly Role[]): boolean {
  return roles.some((r) => MFA_REQUIRED_ROLES.includes(r));
}

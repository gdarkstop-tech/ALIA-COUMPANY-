import { BRAND_NAME_EN, assignRoleBody, normalizeInviteCode, PROFILE_PHOTO_MAX_BYTES, profilePhotoBody, requiresMfa, updateMeBody, type MemberKind, type Membership, type MeResponse, type Role, type SelfContactField } from '@ghayarly/shared';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Tx } from '../../db/client';
import { patients, userProfiles, userRoles } from '../../db/schema';
import { audit } from '../../lib/audit';
import { AppError, forbidden, fromPgError, notFound, unprocessable } from '../../lib/errors';
import { inContext, requirePrincipal, type Principal } from '../../lib/principal';
import { processProfilePhoto } from '../../lib/profile-photo';
import { sessionKey } from '../../lib/rateLimitKey';
import { parse } from '../../lib/validate';
import { WoundImageError } from '../../lib/wound-images';
import { inviteHash } from '../admission/routes';

async function ensureProfile(tx: Tx, principal: Principal) {
  const [existing] = await tx.select().from(userProfiles).where(eq(userProfiles.userId, principal.userId));
  if (existing) return existing;
  const [created] = await tx
    .insert(userProfiles)
    .values({ userId: principal.userId, displayName: principal.user.name.slice(0, 80) || `${BRAND_NAME_EN} user` })
    .returning();
  return created!;
}

/** Required details missing from the patient's own profile (none until that profile exists). */
async function missingContactFields(tx: Tx, principal: Principal, roles: Role[]): Promise<SelfContactField[]> {
  if (!roles.includes('PATIENT')) return [];
  const [self] = await tx.select({ governorate: patients.governorate, city: patients.city, phone: patients.phone }).from(patients).where(eq(patients.linkedUserId, principal.userId));
  if (!self) return [];
  return [...(self.governorate ? [] : ['GOVERNORATE' as const]), ...(self.city?.trim() ? [] : ['CITY' as const]), ...(self.phone ? [] : ['PHONE' as const])];
}

async function photoIdOf(tx: Tx, userId: string): Promise<string | null> {
  return (await tx.execute<{ id: string }>(sql`select id from app.profile_photos where user_id = ${userId}`)).rows[0]?.id ?? null;
}

export async function meRoutes(app: FastifyInstance) {
  const { env } = app.services;

  const join = async (request: FastifyRequest, principal: Principal, role: 'DOCTOR' | 'NURSE', typed: string | undefined) => {
    const code = typed ? normalizeInviteCode(typed) : null;
    if (!typed) throw unprocessable('INVITE_REQUIRED', 'Doctors and nurses join with an invite code');
    try {
      if (!code) throw unprocessable('INVITE_INVALID', 'This code is not valid');
      await inContext(request, principal, async (tx) => {
        await ensureProfile(tx, principal);
        await tx.execute(sql`select app.clinician_join(${role}::app.provider_type, ${inviteHash(env.BETTER_AUTH_SECRET, code)})`);
      });
    } catch (e) {
      // Recorded on its own, because the refused attempt itself was rolled back. The typed code is never written down.
      const reason = e instanceof AppError ? e.code : fromPgError(e)?.code;
      if (reason) await inContext(request, principal, (tx) => audit(tx, { actorUserId: principal.userId, action: 'clinician.invite.refused', entityType: 'user', entityId: principal.userId, requestId: request.id, metadata: { role, reason } }));
      throw e;
    }
  };

  type Loaded = { profile: Awaited<ReturnType<typeof ensureProfile>>; missing: SelfContactField[]; photoId: string | null };
  const load = async (tx: Tx, principal: Principal, roles: Role[], profile?: Loaded['profile']): Promise<Loaded> => ({
    profile: profile ?? (await ensureProfile(tx, principal)),
    missing: await missingContactFields(tx, principal, roles),
    photoId: await photoIdOf(tx, principal.userId),
  });

  const toResponse = (principal: Principal, { profile, missing, photoId }: Loaded, roles: Role[]): MeResponse => ({
    user: principal.user,
    roles,
    profile: {
      displayName: profile.displayName,
      locale: profile.locale,
      activeRole: profile.activeRole,
      assistantName: profile.assistantName,
      onboardingCompletedAt: profile.onboardingCompletedAt,
      photoId,
      missingContactFields: missing,
    },
    mfa: { required: requiresMfa(roles), enrolled: principal.user.twoFactorEnabled, enforcement: env.MFA_ENFORCEMENT },
    account: principal.account,
    demoMode: env.DEMO_MODE,
  });

  app.get('/me', async (request) => {
    const principal = await requirePrincipal(request);
    return toResponse(principal, await inContext(request, principal, (tx) => load(tx, principal, principal.roles)), principal.roles);
  });

  /** How long this person has been with us, and what waits for them (ADR 0041). */
  app.get('/me/membership', async (request): Promise<Membership> => {
    const principal = await requirePrincipal(request);
    return inContext(request, principal, async (tx) => {
      const m = (await tx.execute<{ kind: MemberKind; since: string; years: number; next_on: string; said: number | null; now: number | null }>(
        sql`select kind::text, since::text, years, (since + make_interval(years => years + 1))::date::text as next_on, experience_said as said, experience_now as now from app.membership()`,
      )).rows[0]!;
      const offers = await tx.execute<{ name_ar: string; name_en: string; kind: 'PERCENT' | 'FIXED_AMOUNT'; value: number; scope: string; min_years: number; ends_at: string | null }>(
        sql`select name_ar, name_en, kind::text, value, scope::text, min_years, ends_at::text from app.membership_offers()`,
      );
      return {
        kind: m.kind,
        since: m.since,
        years: m.years,
        nextOn: m.next_on,
        experience: m.said === null || m.now === null ? null : { said: m.said, now: m.now },
        offers: offers.rows.map((o) => ({ nameAr: o.name_ar, nameEn: o.name_en, kind: o.kind, value: o.value, wholeStore: o.scope === 'ALL', minYears: o.min_years, endsAt: o.ends_at && new Date(o.ends_at).toISOString(), open: m.years >= o.min_years })),
      };
    });
  });

  app.patch('/me', async (request) => {
    const principal = await requirePrincipal(request);
    const body = parse(updateMeBody, request.body);
    if (body.activeRole && !principal.roles.includes(body.activeRole)) throw forbidden('ROLE_NOT_HELD', 'You do not hold that role');
    const loaded = await inContext(request, principal, async (tx) => {
      await ensureProfile(tx, principal);
      const [updated] = await tx
        .update(userProfiles)
        .set({
          ...(body.displayName !== undefined ? { displayName: body.displayName } : {}),
          ...(body.locale !== undefined ? { locale: body.locale } : {}),
          ...(body.activeRole !== undefined ? { activeRole: body.activeRole } : {}),
          ...(body.assistantName !== undefined ? { assistantName: body.assistantName } : {}),
        })
        .where(eq(userProfiles.userId, principal.userId))
        .returning();
      return load(tx, principal, principal.roles, updated!);
    });
    return toResponse(principal, loaded, principal.roles);
  });

  /**
   * Choosing how to use the app. PATIENT is free; DOCTOR and NURSE need an invite code from the company, once
   * (ADR 0031). The database refuses any other way in; the code only opens the application, never the work itself.
   */
  app.post('/me/roles', { config: { rateLimit: { max: 10, timeWindow: '15 minutes', keyGenerator: sessionKey } } }, async (request) => {
    const principal = await requirePrincipal(request);
    const { role, code } = parse(assignRoleBody, request.body);
    if (role !== 'PATIENT' && !principal.roles.includes(role)) await join(request, principal, role, code);
    const roles = await inContext(request, principal, async (tx) => {
      await ensureProfile(tx, principal);
      if (role === 'PATIENT') await tx.insert(userRoles).values({ userId: principal.userId, role, grantedByUserId: principal.userId }).onConflictDoNothing();
      await tx.update(userProfiles).set({ activeRole: role }).where(eq(userProfiles.userId, principal.userId));
      await audit(tx, { actorUserId: principal.userId, action: 'user.role.chosen', entityType: 'user', entityId: principal.userId, requestId: request.id, metadata: { role } });
      const rows = await tx.select({ role: userRoles.role }).from(userRoles).where(and(eq(userRoles.userId, principal.userId), isNull(userRoles.revokedAt)));
      return rows.map((r) => r.role);
    });
    return toResponse({ ...principal, roles }, await inContext(request, principal, (tx) => load(tx, principal, roles)), roles);
  });

  app.post('/me/onboarding/complete', async (request) => {
    const principal = await requirePrincipal(request);
    await inContext(request, principal, async (tx) => {
      await ensureProfile(tx, principal);
      // Patients: governorate, city / area and mobile number are required on their own profile.
      if (principal.roles.includes('PATIENT')) {
        const [self] = await tx.select({ id: patients.id }).from(patients).where(eq(patients.linkedUserId, principal.userId));
        const missing = await missingContactFields(tx, principal, principal.roles);
        if (!self || missing.length) throw new AppError(422, 'PROFILE_INCOMPLETE', 'Governorate, city / area and mobile number are required', { missing: self ? missing : ['GOVERNORATE', 'CITY', 'PHONE'] });
      }
      await tx.update(userProfiles).set({ onboardingCompletedAt: new Date().toISOString() }).where(eq(userProfiles.userId, principal.userId));
    });
    return { ok: true };
  });

  // ---------------------------------------------------------------- profile photo (ADR 0028)
  app.put(
    '/me/photo',
    { bodyLimit: Math.ceil(PROFILE_PHOTO_MAX_BYTES * 1.4), config: { rateLimit: { max: 10, timeWindow: '10 minutes', keyGenerator: sessionKey } } },
    async (request) => {
      const principal = await requirePrincipal(request);
      const { imageBase64 } = parse(profilePhotoBody, request.body);
      let photo: ReturnType<typeof processProfilePhoto>;
      try {
        photo = processProfilePhoto(Buffer.from(imageBase64, 'base64'));
      } catch (e) {
        if (e instanceof WoundImageError) throw unprocessable(e.code, 'Use a JPEG or PNG photo, up to 6 MB and at least 64 pixels wide');
        throw e;
      }
      const photoId = await inContext(request, principal, async (tx) => {
        const row = (
          await tx.execute<{ id: string }>(sql`
            insert into app.profile_photos (user_id, bytes, sha256, side) values (${principal.userId}, ${photo.bytes}, ${photo.sha256}, ${photo.side})
            on conflict (user_id) do update set id = gen_random_uuid(), bytes = excluded.bytes, sha256 = excluded.sha256, side = excluded.side, created_at = clock_timestamp()
            returning id`)
        ).rows[0]!;
        await audit(tx, { actorUserId: principal.userId, action: 'user.photo.updated', entityType: 'user', entityId: principal.userId, requestId: request.id, metadata: { side: photo.side, bytes: photo.bytes.length } });
        return row.id;
      });
      return { photoId };
    },
  );

  app.delete('/me/photo', async (request) => {
    const principal = await requirePrincipal(request);
    await inContext(request, principal, async (tx) => {
      const gone = await tx.execute(sql`delete from app.profile_photos where user_id = ${principal.userId} returning id`);
      if (gone.rows.length) await audit(tx, { actorUserId: principal.userId, action: 'user.photo.removed', entityType: 'user', entityId: principal.userId, requestId: request.id });
    });
    return { photoId: null };
  });

  /** Signed-in people only; RLS returns the viewer's own photo or an approved clinician's, anything else is a 404. */
  app.get('/profile-photos/:id', async (request, reply) => {
    const principal = await requirePrincipal(request);
    const { id } = parse(z.object({ id: z.string().uuid() }), request.params);
    const row = await inContext(request, principal, async (tx) => (await tx.execute<{ bytes: Buffer; sha256: string }>(sql`select bytes, sha256 from app.profile_photos where id = ${id}::uuid`)).rows[0]);
    if (!row) throw notFound('Photo');
    const etag = `"${row.sha256}"`;
    reply
      .header('content-type', 'image/jpeg')
      .header('etag', etag)
      .header('cache-control', 'private, max-age=3600')
      .header('content-security-policy', "default-src 'none'; sandbox")
      .header('cross-origin-resource-policy', 'cross-origin')
      .header('content-disposition', 'inline');
    if (request.headers['if-none-match'] === etag) return reply.status(304).send();
    return reply.send(row.bytes);
  });
}

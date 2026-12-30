import { createHmac, randomInt } from 'node:crypto';
import {
  createInviteBody,
  formatInviteCode,
  INVITE_ALPHABET,
  INVITE_LENGTH,
  hasPermission,
  PAPER_MAX_BYTES,
  PAPER_PARTS,
  paperBody,
  partsFor,
  submitApplicationBody,
  type ClinicianInvite,
  type CreatedInvite,
  type InviteStatus,
  type MyProviderProfile,
  type ProviderType,
  type VerificationStatus,
} from '@ghayarly/shared';
import { eq, sql, type SQL } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { withContext, type Tx } from '../../db/client';
import { providerCredentials, providerProfiles } from '../../db/schema';
import { audit } from '../../lib/audit';
import { notFound, unprocessable } from '../../lib/errors';
import { processPaper, type ProcessedPaper } from '../../lib/paper-images';
import { contextFor, enforceMfa, inContext, requirePermission, requirePrincipal, requireRole } from '../../lib/principal';
import { sessionKey } from '../../lib/rateLimitKey';
import { parse } from '../../lib/validate';
import { WoundImageError } from '../../lib/wound-images';
import { loadMine } from '../providers/routes';
import { startAiCheck } from './ai-check';

/** Codes are kept only as an HMAC under a server secret: a copy of the database does not contain a usable code. */
export const inviteHash = (secret: string, code: string) => createHmac('sha256', secret).update(`dmw-invite|${code}`).digest('hex');
const newCode = () => Array.from({ length: INVITE_LENGTH }, () => INVITE_ALPHABET[randomInt(INVITE_ALPHABET.length)]!).join('');

type InviteRow = {
  id: string; code_hint: string; provider_type: ProviderType; place: string; max_uses: number; used_count: number;
  expires_at: string; created_at: string; revoked_at: string | null; status: InviteStatus;
  people: { userId: string; name: string; status: VerificationStatus | null; usedAt: string }[];
};
async function loadInvites(tx: Tx, where: SQL): Promise<ClinicianInvite[]> {
  const { rows } = await tx.execute<InviteRow>(sql`
    select i.id, i.code_hint, i.provider_type, i.place, i.max_uses, i.used_count, i.expires_at, i.created_at, i.revoked_at,
           case when i.revoked_at is not null then 'REVOKED' when i.used_count >= i.max_uses then 'USED' when i.expires_at <= now() then 'EXPIRED' else 'ACTIVE' end as status,
           coalesce((select jsonb_agg(jsonb_build_object('userId', u.user_id, 'name', coalesce(p.display_name_ar, n.display_name, ''), 'status', p.verification_status, 'usedAt', u.used_at) order by u.used_at desc)
                     from app.clinician_invite_uses u
                     left join app.provider_profiles p on p.user_id = u.user_id
                     left join app.user_profiles n on n.user_id = u.user_id
                     where u.invite_id = i.id), '[]'::jsonb) as people
    from app.clinician_invites i where ${where} order by i.created_at desc limit 300`);
  return rows.map((r) => ({
    id: r.id,
    hint: r.code_hint,
    providerType: r.provider_type,
    place: r.place,
    maxUses: r.max_uses,
    usedCount: r.used_count,
    expiresAt: new Date(r.expires_at).toISOString(),
    createdAt: new Date(r.created_at).toISOString(),
    status: r.status,
    people: r.people.map((p) => ({ ...p, usedAt: new Date(p.usedAt).toISOString() })),
  }));
}

function readPaper(request: FastifyRequest): ProcessedPaper {
  const { imageBase64 } = parse(paperBody, request.body);
  try {
    return processPaper(Buffer.from(imageBase64, 'base64'));
  } catch (e) {
    if (e instanceof WoundImageError) throw unprocessable(e.code, 'This picture cannot be used');
    throw e;
  }
}
const insertFile = (tx: Tx, userId: string, credentialId: string | null, part: string, p: ProcessedPaper) =>
  tx.execute(sql`
    insert into app.provider_files (provider_user_id, credential_id, part, bytes, width, height, sha256, original_sha256, signals)
    values (${userId}, ${credentialId}::uuid, ${part}::app.provider_file_part, ${p.bytes}, ${p.width}, ${p.height}, ${p.sha256}, ${p.originalSha256},
            array(select jsonb_array_elements_text(${JSON.stringify(p.signals)}::jsonb)))`);

/** Joining as a doctor or a nurse (ADR 0031): invite codes, papers, the application itself. The reviewer's side is in modules/admin. */
export async function admissionRoutes(app: FastifyInstance) {
  const { env } = app.services;
  const upload = { bodyLimit: Math.ceil(PAPER_MAX_BYTES * 1.4), config: { rateLimit: { max: 40, timeWindow: '10 minutes', keyGenerator: sessionKey } } };
  const idParam = z.object({ id: z.string().uuid() });

  // ------------------------------------------------------------ invite codes (owner)
  app.get('/admin/invites', async (request): Promise<ClinicianInvite[]> => {
    const principal = await requirePermission(request, 'provider.invites.manage');
    return inContext(request, principal, (tx) => loadInvites(tx, sql`true`));
  });

  app.post('/admin/invites', { config: { rateLimit: { max: 60, timeWindow: '1 hour', keyGenerator: sessionKey } } }, async (request, reply): Promise<CreatedInvite> => {
    const principal = await requirePermission(request, 'provider.invites.manage');
    const body = parse(createInviteBody, request.body);
    const code = newCode();
    const invite = await inContext(request, principal, async (tx) => {
      const { id } = (
        await tx.execute<{ id: string }>(sql`select app.clinician_invite_create(${inviteHash(env.BETTER_AUTH_SECRET, code)}, ${code.slice(-2)}, ${body.providerType}::app.provider_type, ${body.place}, ${body.maxUses}, ${body.days}) as id`)
      ).rows[0]!;
      return (await loadInvites(tx, sql`i.id = ${id}::uuid`))[0]!;
    });
    reply.status(201).header('cache-control', 'no-store');
    return { ...invite, code: formatInviteCode(code) };
  });

  app.post('/admin/invites/:id/revoke', async (request): Promise<ClinicianInvite> => {
    const principal = await requirePermission(request, 'provider.invites.manage');
    const { id } = parse(idParam, request.params);
    return inContext(request, principal, async (tx) => {
      await tx.execute(sql`select app.clinician_invite_revoke(${id}::uuid)`);
      return (await loadInvites(tx, sql`i.id = ${id}::uuid`))[0]!;
    });
  });

  // ------------------------------------------------------------ papers (the applicant)
  app.put('/provider/me/credentials/:id/files/:part', upload, async (request): Promise<MyProviderProfile> => {
    const principal = await requireRole(request, 'DOCTOR', 'NURSE');
    const { id, part } = parse(idParam.extend({ part: z.enum(PAPER_PARTS) }), request.params);
    // Look before doing the costly picture work.
    await inContext(request, principal, async (tx) => {
      const [c] = await tx.select({ owner: providerCredentials.providerUserId, kind: providerCredentials.kind }).from(providerCredentials).where(eq(providerCredentials.id, id));
      if (!c || c.owner !== principal.userId) throw notFound('Credential');
      if (!partsFor(c.kind).includes(part)) throw unprocessable('INVALID_VALUE', 'This paper has one picture');
    });
    const paper = readPaper(request);
    return inContext(request, principal, async (tx) => {
      await tx.execute(sql`delete from app.provider_files where credential_id = ${id}::uuid and part = ${part}::app.provider_file_part`);
      await insertFile(tx, principal.userId, id, part, paper);
      return loadMine(tx, principal);
    });
  });

  /** A number to hold up in the picture, so an old picture of someone else is not enough. */
  app.post('/provider/me/selfie-code', { config: { rateLimit: { max: 20, timeWindow: '10 minutes', keyGenerator: sessionKey } } }, async (request) => {
    const principal = await requireRole(request, 'DOCTOR', 'NURSE');
    return inContext(request, principal, async (tx) => {
      const r = (await tx.execute<{ code: string; expires_at: string }>(sql`select * from app.selfie_code_new()`)).rows[0]!;
      return { code: r.code, expiresAt: new Date(r.expires_at).toISOString() };
    });
  });

  app.put('/provider/me/selfie', upload, async (request): Promise<MyProviderProfile> => {
    const principal = await requireRole(request, 'DOCTOR', 'NURSE');
    const paper = readPaper(request);
    return inContext(request, principal, async (tx) => {
      const [p] = await tx.select({ id: providerProfiles.userId }).from(providerProfiles).where(eq(providerProfiles.userId, principal.userId));
      if (!p) throw unprocessable('PROFILE_REQUIRED', 'Create your professional profile first');
      await tx.execute(sql`delete from app.provider_files where provider_user_id = ${principal.userId} and part = 'SELFIE'`);
      await insertFile(tx, principal.userId, null, 'SELFIE', paper);
      return loadMine(tx, principal);
    });
  });

  /** Pictures of papers: their owner, and staff who decide. Never cached; every look by staff is recorded. */
  app.get('/provider-files/:id', async (request, reply) => {
    const principal = await requirePrincipal(request);
    const { id } = parse(idParam, request.params);
    const file = await inContext(request, principal, async (tx) => {
      const row = (await tx.execute<{ bytes: Buffer; owner: string; part: string }>(sql`select bytes, provider_user_id as owner, part from app.provider_files where id = ${id}::uuid`)).rows[0];
      if (!row) throw notFound('Picture');
      if (row.owner !== principal.userId) {
        enforceMfa(request, principal);
        if (!hasPermission(principal.roles, 'provider.verification.decide')) throw notFound('Picture');
        await audit(tx, { actorUserId: principal.userId, action: 'admin.provider_file.viewed', entityType: 'provider', entityId: row.owner, requestId: request.id, metadata: { file: id, part: row.part } });
      }
      return row;
    });
    return reply
      .header('content-type', 'image/jpeg')
      .header('cache-control', 'private, no-store')
      .header('content-security-policy', "default-src 'none'; sandbox")
      .header('cross-origin-resource-policy', 'cross-origin')
      .header('content-disposition', 'inline')
      .send(file.bytes);
  });

  // ------------------------------------------------------------ the application
  const setStatus = async (request: FastifyRequest, set: Partial<typeof providerProfiles.$inferInsert>) => {
    const principal = await requireRole(request, 'DOCTOR', 'NURSE');
    return inContext(request, principal, async (tx) => {
      const updated = await tx.update(providerProfiles).set(set).where(eq(providerProfiles.userId, principal.userId)).returning({ id: providerProfiles.userId });
      if (!updated.length) throw unprocessable('PROFILE_REQUIRED', 'Create your professional profile first');
      return loadMine(tx, principal);
    });
  };
  app.post('/provider/me/submit', async (request) => {
    await requireRole(request, 'DOCTOR', 'NURSE');
    const parsed = submitApplicationBody.safeParse(request.body ?? {});
    if (!parsed.success) throw unprocessable('DECLARATION_REQUIRED', 'Confirm that the papers are yours');
    return setStatus(request, { verificationStatus: 'SUBMITTED', declaredAt: new Date().toISOString() });
  });
  /** Takes the application back while nobody has started on it, to correct something. */
  app.post('/provider/me/withdraw', (request) => setStatus(request, { verificationStatus: 'DRAFT' }));

  // ------------------------------------------------------------ AI second look (the reviewer)
  app.post('/admin/providers/:userId/ai-check', { config: { rateLimit: { max: 20, timeWindow: '1 hour', keyGenerator: sessionKey } } }, async (request, reply) => {
    const principal = await requirePermission(request, 'provider.verification.decide');
    const { userId } = parse(z.object({ userId: z.string().min(1).max(64) }), request.params);
    await startAiCheck(app, contextFor(request, principal), userId, request.id);
    return reply.status(202).send({ ok: true });
  });
}

/** Deletes pictures that are no longer needed (rules in app.provider_files_purge). */
export const runPaperPurge = (app: FastifyInstance): Promise<number> =>
  withContext(app.services.db, { userId: null, demoMode: app.services.env.DEMO_MODE }, async (tx) => (await tx.execute<{ n: number }>(sql`select app.provider_files_purge() as n`)).rows[0]!.n);

export function startPaperPurge(app: FastifyInstance) {
  let last = 0;
  const timer = setInterval(() => {
    if (app.backgroundResting() || Date.now() - last < 6 * 3_600_000) return;
    last = Date.now();
    runPaperPurge(app).catch((err) => app.log.warn({ err: (err as Error).message }, 'paper purge failed'));
  }, 5 * 60_000);
  timer.unref();
  app.addHook('onClose', async () => clearInterval(timer));
}

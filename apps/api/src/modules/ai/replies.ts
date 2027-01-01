/**
 * Replies the app's team writes for the assistant (/v1/admin/ai/replies, migration 0054, ADR 0045). Who may write them, and
 * which one a message gets, is decided by the database. Words about treatment need the name of the clinician who read them.
 */
import { assistantReplyBody, assistantReplyTestBody, type AssistantReplyAdmin, type AssistantReplyBody, type AssistantReplyTest } from '@ghayarly/shared';
import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Tx } from '../../db/client';
import { audit } from '../../lib/audit';
import { fromPgError, notFound, unprocessable } from '../../lib/errors';
import { inContext, requirePermission } from '../../lib/principal';
import { parse } from '../../lib/validate';
import { looksLikeEmergency, needsClinicianSoon, replyLocale } from './safety';
import { seeSomeone } from './library';
import { soundsTreatment } from './scope';

type Row = { id: string; phrases: string[]; mode: AssistantReplyBody['mode']; reply_ar: string | null; reply_en: string | null; guidance: string | null; action: AssistantReplyBody['action']; active: boolean; reviewed_by: string | null; uses: number; last_used_at: string | null; updated_at: string };
const iso = (v: string) => new Date(v).toISOString();
const dto = (r: Row): AssistantReplyAdmin => ({
  id: r.id, phrases: r.phrases, mode: r.mode, replyAr: r.reply_ar, replyEn: r.reply_en, guidance: r.guidance, action: r.action, active: r.active, reviewedBy: r.reviewed_by,
  uses: r.uses, lastUsedAt: r.last_used_at ? iso(r.last_used_at) : null, updatedAt: iso(r.updated_at),
});
const idParam = z.object({ id: z.string().uuid() });

/** Only what the chosen way of answering uses is kept. */
function words(input: unknown): AssistantReplyBody {
  const b = parse(assistantReplyBody, input);
  const exact = b.mode === 'EXACT';
  const kept = { ...b, phrases: [...new Set(b.phrases)], replyAr: exact ? b.replyAr : null, replyEn: exact ? b.replyEn : null, action: exact ? b.action : null, guidance: exact ? null : b.guidance };
  if (soundsTreatment([kept.replyAr, kept.replyEn, kept.guidance].filter(Boolean).join('\n')) && (kept.reviewedBy?.length ?? 0) < 3) {
    throw unprocessable('REPLY_NEEDS_CLINICIAN', 'These words tell somebody how to treat something. Write the name of the doctor or nurse who read them.');
  }
  return kept;
}
const fields = (b: AssistantReplyBody, userId: string) => ({
  phrases: sql`array[${sql.join(b.phrases.map((p) => sql`${p}`), sql`, `)}]::text[]`, mode: sql`${b.mode}`, reply_ar: sql`${b.replyAr}`, reply_en: sql`${b.replyEn}`, guidance: sql`${b.guidance}`,
  action: sql`${b.action}`, active: sql`${b.active}`, reviewed_by: sql`${b.reviewedBy}`, updated_by_user_id: sql`${userId}`,
});
const wrote = (b: AssistantReplyBody) => ({ phrases: b.phrases, mode: b.mode, replyAr: b.replyAr, replyEn: b.replyEn, guidance: b.guidance, action: b.action, active: b.active, reviewedBy: b.reviewedBy });

async function db<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    throw fromPgError(e) ?? e;
  }
}
const one = async (tx: Tx, query: ReturnType<typeof sql>) => {
  const [r] = (await tx.execute<Row>(query)).rows;
  if (!r) throw notFound('Reply');
  return dto(r);
};

export async function adminAssistantReplyRoutes(app: FastifyInstance) {
  app.get('/', async (request): Promise<AssistantReplyAdmin[]> => {
    const principal = await requirePermission(request, 'ai.config.manage');
    return inContext(request, principal, async (tx) => (await tx.execute<Row>(sql`select * from app.assistant_replies order by created_at desc`)).rows.map(dto));
  });

  app.post('/', async (request, reply) => {
    const principal = await requirePermission(request, 'ai.config.manage');
    const b = words(request.body);
    const f = fields(b, principal.userId);
    const made = await db(() => inContext(request, principal, async (tx) => {
      const r = await one(tx, sql`insert into app.assistant_replies (${sql.raw(Object.keys(f).join(', '))}) values (${sql.join(Object.values(f), sql`, `)}) returning *`);
      await audit(tx, { actorUserId: principal.userId, action: 'assistant.reply_created', entityType: 'assistant_reply', entityId: r.id, requestId: request.id, metadata: wrote(b) });
      return r;
    }));
    return reply.status(201).send(made);
  });

  app.put('/:id', async (request): Promise<AssistantReplyAdmin> => {
    const principal = await requirePermission(request, 'ai.config.manage');
    const { id } = parse(idParam, request.params);
    const b = words(request.body);
    return db(() => inContext(request, principal, async (tx) => {
      const set = sql.join(Object.entries(fields(b, principal.userId)).map(([k, v]) => sql`${sql.raw(k)} = ${v}`), sql`, `);
      const r = await one(tx, sql`update app.assistant_replies set ${set}, updated_at = now() where id = ${id}::uuid returning *`);
      await audit(tx, { actorUserId: principal.userId, action: 'assistant.reply_changed', entityType: 'assistant_reply', entityId: id, requestId: request.id, metadata: wrote(b) });
      return r;
    }));
  });

  app.delete('/:id', async (request) => {
    const principal = await requirePermission(request, 'ai.config.manage');
    const { id } = parse(idParam, request.params);
    return inContext(request, principal, async (tx) => {
      const gone = await one(tx, sql`delete from app.assistant_replies where id = ${id}::uuid returning *`);
      await audit(tx, { actorUserId: principal.userId, action: 'assistant.reply_deleted', entityType: 'assistant_reply', entityId: id, requestId: request.id, metadata: wrote(gone) });
      return { ok: true };
    });
  });

  /** What a message would get, without sending it: nothing is stored or counted. */
  app.post('/test', async (request): Promise<AssistantReplyTest> => {
    const principal = await requirePermission(request, 'ai.config.manage');
    const { message } = parse(assistantReplyTestBody, request.body);
    if (looksLikeEmergency(message)) return { result: 'EMERGENCY', replyId: null, phrase: null, text: null };
    return inContext(request, principal, async (tx) => {
      const [r] = (await tx.execute<Pick<Row, 'id' | 'mode' | 'reply_ar' | 'reply_en' | 'guidance'> & { phrase: string }>(sql`select * from app.assistant_reply_for(${message})`)).rows;
      if (!r) return { result: 'NONE', replyId: null, phrase: null, text: null };
      const locale = replyLocale(message, 'ar');
      const said = locale === 'en' ? (r.reply_en ?? r.reply_ar) : r.reply_ar;
      return { result: r.mode === 'EXACT' ? 'REPLY' : 'GUIDE', replyId: r.id, phrase: r.phrase, text: r.mode === 'GUIDE' ? r.guidance : [needsClinicianSoon(message) ? seeSomeone(locale) : null, said].filter(Boolean).join('\n\n') };
    });
  });
}

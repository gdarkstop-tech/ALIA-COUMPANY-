import { PAPER_CHECK_JSON_SCHEMA, paperCheckResultSchema, type AiPaperCheck, type PaperCheckResult } from '@ghayarly/shared';
import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { withContext, type RequestContext, type Tx } from '../../db/client';
import { AiProviderError, configuredProviders, type AiEffort, type AiProviderCode, type AiRequest } from '../../integrations/ai';
import { endUserRefFor, PAPER_CHECK_POLICY } from '../ai/safety';

const providersArray = (list: AiProviderCode[]) => sql`array[${sql.join(list.map((p) => sql`${p}`), sql`, `)}]::app.ai_provider[]`;

/** Why the AI look cannot be used right now (switched off, no key, no approval to send personal data, no budget), or null. */
export async function aiCheckBlocked(app: FastifyInstance, tx: Tx): Promise<string | null> {
  const configured = configuredProviders(app.services.ai);
  return (await tx.execute<{ reason: string | null }>(sql`select app.provider_ai_check_blocked(${configured.length ? providersArray(configured) : sql`'{}'::app.ai_provider[]`}) as reason`)).rows[0]!.reason;
}

type Row = { id: string; status: AiPaperCheck['status']; provider: AiProviderCode; model_id: string; created_at: string; finished_at: string | null; error: string | null; result: PaperCheckResult | null };
export async function latestAiCheck(tx: Tx, userId: string): Promise<AiPaperCheck | null> {
  // A run interrupted by a restart would stay RUNNING for ever: after ten minutes it counts as failed.
  const row = (
    await tx.execute<Row>(sql`
      select id, provider, model_id, created_at, finished_at, result,
             case when status = 'RUNNING' and created_at < now() - interval '10 minutes' then 'FAILED' else status end as status,
             case when status = 'RUNNING' and created_at < now() - interval '10 minutes' then 'INTERRUPTED' else error end as error
      from app.provider_ai_checks where provider_user_id = ${userId} order by created_at desc limit 1`)
  ).rows[0];
  return row
    ? { id: row.id, status: row.status, simulated: row.provider === 'SIMULATED', model: row.model_id, createdAt: new Date(row.created_at).toISOString(), finishedAt: row.finished_at ? new Date(row.finished_at).toISOString() : null, error: row.error, result: row.result }
    : null;
}

type Paper = { label: string; typed: string; bytes: Buffer };
export function paperCheckRequest(papers: Paper[]): Pick<AiRequest, 'system' | 'messages' | 'attachments' | 'jsonSchema'> {
  return {
    system: PAPER_CHECK_POLICY,
    messages: [{ role: 'user', content: `The pictures, in the order attached, with what the applicant typed about each:\n${papers.map((p, i) => `${i + 1}. ${p.label} — ${p.typed}`).join('\n')}` }],
    attachments: papers.map((p, i) => ({ contentType: 'image/jpeg' as const, data: p.bytes, filename: `paper-${i + 1}.jpg` })),
    jsonSchema: { name: 'paper_check', schema: PAPER_CHECK_JSON_SCHEMA as unknown as Record<string, unknown> },
  };
}

/** The model's output is untrusted: only the papers that were sent, only the fields and values of the schema. */
export function parsePaperCheck(text: string, labels: string[]): PaperCheckResult | null {
  try {
    const r = paperCheckResultSchema.safeParse(JSON.parse(text));
    if (!r.success) return null;
    const papers = labels.map((label) => r.data.papers.find((p) => p.paper === label));
    return papers.every((p) => p !== undefined) ? { papers } : null;
  } catch {
    return null;
  }
}

/** Reserves the check (rules, budget, one at a time) as the reviewer, then runs it in the background. Progress is read from the review page. */
export async function startAiCheck(app: FastifyInstance, ctx: RequestContext, userId: string, requestId: string): Promise<void> {
  const { db, ai, env } = app.services;
  const configured = configuredProviders(ai);
  const { start, papers } = await withContext(db, ctx, async (tx) => {
    const start = (
      await tx.execute<{ check_id: string; provider: AiProviderCode; model_id: string; effort: AiEffort; max_output_tokens: number }>(
        sql`select * from app.provider_ai_check_start(${userId}, ${configured.length ? providersArray(configured) : sql`'{}'::app.ai_provider[]`})`,
      )
    ).rows[0]!;
    const rows = (
      await tx.execute<{ label: string; typed: string; bytes: Buffer }>(sql`
        select coalesce(c.kind::text || ':', '') || f.part::text as label, f.bytes,
               case when c.id is null then 'the applicant holding their ID card and a paper with the number ' || coalesce(f.selfie_code, '')
                    else concat_ws('; ', 'name: ' || p.display_name_ar || ' / ' || p.display_name_en, 'number: ' || c.identifier, 'issued by: ' || c.issuer,
                                   'issued on: ' || c.issued_on, 'valid until: ' || c.expires_on) end as typed
        from app.provider_files f
        join app.provider_profiles p on p.user_id = f.provider_user_id
        left join app.provider_credentials c on c.id = f.credential_id
        where f.provider_user_id = ${userId} order by c.created_at nulls last, f.part limit 12`)
    ).rows;
    return { start, papers: rows };
  });

  const finish = (result: PaperCheckResult | null, error: string | null, served: string | null, usage = { inputTokens: 0, outputTokens: 0 }) =>
    withContext(db, ctx, (tx) =>
      tx.execute(sql`select app.provider_ai_check_finish(${start.check_id}::uuid, ${result ? JSON.stringify(result) : null}::jsonb, ${error}, ${served}, ${usage.inputTokens}, ${usage.outputTokens})`),
    );
  const run = async () => {
    try {
      const r = await ai[start.provider].complete({
        ...paperCheckRequest(papers),
        model: start.model_id,
        maxOutputTokens: start.max_output_tokens,
        effort: start.effort,
        requestId,
        endUserRef: endUserRefFor(env.BETTER_AUTH_SECRET, ctx.userId ?? 'staff'),
      });
      const result = r.outcome === 'ANSWERED' ? parsePaperCheck(r.text, papers.map((p) => p.label)) : null;
      await finish(result, result ? null : r.outcome === 'ANSWERED' ? 'INVALID_OUTPUT' : r.outcome, r.servedModel, r.usage);
    } catch (e) {
      app.log.warn({ provider: start.provider, kind: e instanceof AiProviderError ? e.kind : 'UNKNOWN' }, 'paper check failed');
      await finish(null, e instanceof AiProviderError ? e.kind : 'UNKNOWN', null).catch(() => undefined);
    }
  };
  void run();
}

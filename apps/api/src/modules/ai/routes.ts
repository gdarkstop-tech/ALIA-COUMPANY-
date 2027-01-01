/**
 * Patient AI assistant (route `patient.chat`). Order of operations for every message:
 *   1. Deterministic emergency check — emergencies get fixed guidance (call 123), no model, no quota.
 *      Then a reply the app's team wrote in the console for these words (./replies.ts, ADR 0045): theirs, as it is.
 *      A message about health or with private details never goes to a provider that is not meant for health (./scope.ts);
 *      without another one it is answered from the library.
 *   2. Reserve allowance in the database (every gate: flag, consent, model, budget, weekly quota),
 *      committed BEFORE the provider is called so concurrent requests cannot overspend. Approved
 *      knowledge and — only from the person's current words, never their records — approved
 *      company-product information are retrieved (products never when signs need a clinician).
 *   3. Call the provider outside any database transaction (fallback model on provider failure).
 *      Without a usable model the answer comes from the app's own library (./library.ts), if that is open.
 *   4. Check the answer's product mentions (unoffered products / unapproved claims → rejected,
 *      paid, not counted), then settle with the provider's reported usage — or release.
 */
import {
  aiPreferencesBody,
  aiReportBody,
  checkProductAnswer,
  createConversationBody,
  sendMessageBody,
  type AiPreferences,
  type AiAllowance,
  type AiCitation,
  type AiAssistantStatus,
  type AiChatMessage,
  type AiProductCard,
  type ProductAnswerCheck,
  type AiConversation,
  type AiConversationDetail,
  type AiReply,
  type AssistantAction,
} from '@ghayarly/shared';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '../../db/client';
import { aiConversations, aiMessageCitations, aiMessages, aiPreferences, aiResponseReports, knowledgeVersions, userProfiles } from '../../db/schema';
import { AiProviderError, careProviders, configuredProviders, GENERAL_ONLY, type AiProviderCode, type AiResult, type AiTurn } from '../../integrations/ai';
import { AppError, notFound } from '../../lib/errors';
import { inContext, requirePrincipal, type Principal } from '../../lib/principal';
import { sessionKey } from '../../lib/rateLimitKey';
import { parse } from '../../lib/validate';
import { retrieveKnowledge, type KnowledgePassage } from '../knowledge/routes';
import { discoverProducts, productCards, productNameTerms, type ProductOffer } from '../products/routes';
import { answerFromLibrary, appGuide, asksOwnRecord, seeSomeone } from './library';
import { hasPrivateDetails, soundsHealth, soundsTreatment } from './scope';
import {
  ASSISTANT_POLICY,
  citedLabels,
  emergencyGuidance,
  endUserRefFor,
  GENERAL_POLICY,
  guidanceContext,
  looksLikeEmergency,
  needsClinicianSoon,
  patientSummary,
  preferenceContext,
  PRODUCT_INFORMATION_POLICY,
  productContext,
  referenceContext,
  refusalNotice,
  replyLocale,
} from './safety';

const ROUTE = 'patient.chat';
const HISTORY_MESSAGES = 20;
const HISTORY_CHARS = 24_000;
/** Answers refused by the product guard are paid by the company; after this many a day the assistant pauses for the person. */
const DAILY_REJECTIONS = 5;
const idParam = z.object({ id: z.string().uuid() });
const iso = (v: string) => new Date(v).toISOString();

type Candidate = { provider: AiProviderCode; modelId: string; effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max'; paid: boolean };
type Reservation = { reservation_id: string; candidates: Candidate[]; max_output_tokens: number };

type TeamReply = { id: string; mode: 'EXACT' | 'GUIDE'; guidance: string | null };
/** What the app's team wrote for these words, if anything (ADR 0045). */
const teamReply = async (tx: Tx, message: string) => (await tx.execute<TeamReply>(sql`select id, mode, guidance from app.assistant_reply_for(${message})`)).rows[0];

/** The providers this server can call, as a PostgreSQL array literal for the router. */
export const providerArray = (codes: AiProviderCode[]) => sql`${`{${codes.join(',')}}`}::app.ai_provider[]`;

function messageDto(m: typeof aiMessages.$inferSelect, reported = false, citations: AiCitation[] = [], products: AiProductCard[] = []): AiChatMessage {
  return { id: m.id, role: m.role as 'user' | 'assistant', kind: m.kind as AiChatMessage['kind'], channel: m.channel as AiChatMessage['channel'], content: m.content, createdAt: iso(m.createdAt), reported, citations, products, actions: m.actions as AssistantAction[] };
}

async function citationsFor(tx: Tx, messageIds: string[]): Promise<Map<string, AiCitation[]>> {
  const out = new Map<string, AiCitation[]>();
  if (!messageIds.length) return out;
  // Cited versions stay readable to the person even after a newer version replaced them.
  const rows = await tx
    .select({ c: aiMessageCitations, v: knowledgeVersions })
    .from(aiMessageCitations)
    .innerJoin(knowledgeVersions, eq(knowledgeVersions.id, aiMessageCitations.versionId))
    .where(inArray(aiMessageCitations.messageId, messageIds))
    .orderBy(asc(aiMessageCitations.label));
  for (const { c, v } of rows) {
    const list = out.get(c.messageId) ?? [];
    list.push({ label: c.label, versionId: v.id, title: v.title, locale: v.locale as 'ar' | 'en', version: v.version, sourcePublisher: v.sourcePublisher, sourceTitle: v.sourceTitle, sourceUrl: v.sourceUrl, sourceDate: v.sourceDate });
    out.set(c.messageId, list);
  }
  return out;
}

const attachProducts = (tx: Tx, messageId: string, shown: { productId: string; indicationVersionId: string | null; label: string }[]) =>
  tx.execute(
    sql`select app.ai_attach_products(${messageId}::uuid, ${`{${shown.map((o) => o.productId).join(',')}}`}::uuid[], ${`{${shown.map((o) => o.indicationVersionId ?? 'NULL').join(',')}}`}::uuid[], ${`{${shown.map((o) => o.label).join(',')}}`}::text[])`,
  );

export async function preferences(tx: Tx, userId: string): Promise<AiPreferences> {
  const [p] = await tx.select().from(aiPreferences).where(eq(aiPreferences.userId, userId));
  const [u] = await tx.select({ name: userProfiles.assistantName }).from(userProfiles).where(eq(userProfiles.userId, userId));
  return { replyLanguage: (p?.replyLanguage ?? 'auto') as AiPreferences['replyLanguage'], detailLevel: (p?.detailLevel ?? 'brief') as AiPreferences['detailLevel'], assistantName: u?.name ?? null };
}

export async function allowance(tx: Tx, route = ROUTE): Promise<AiAllowance | null> {
  const r = await tx.execute<{ metric: AiAllowance['metric']; weekly_limit: number; used: number; resets_at: string; tier: AiAllowance['tier']; plan: AiAllowance['plan'] }>(
    sql`select * from app.ai_allowance(${route})`,
  );
  const a = r.rows[0];
  return a ? { metric: a.metric, weeklyLimit: a.weekly_limit, used: a.used, remaining: Math.max(0, a.weekly_limit - a.used), resetsAt: iso(a.resets_at), tier: a.tier, plan: a.plan } : null;
}

const libraryOpen = async (tx: Tx) => (await tx.execute<{ enabled: boolean }>(sql`select enabled from app.feature_flags where key = 'assistant.library'`)).rows[0]?.enabled === true;

export async function aiRoutes(app: FastifyInstance) {
  const { ai, env } = app.services;
  const endUserRef = (userId: string) => endUserRefFor(env.BETTER_AUTH_SECRET, userId);

  const routeStatus = async (tx: Tx, providers: AiProviderCode[]) =>
    (await tx.execute<{ feature_on: boolean; internal_test: boolean; consented: boolean; route_on: boolean; eligible: number; eligible_free: number; budget_ok: boolean }>(sql`select * from app.ai_route_status(${ROUTE}, ${providerArray(providers)})`)).rows[0];

  async function assistantStatus(request: FastifyRequest, principal: Principal): Promise<AiAssistantStatus> {
    return inContext(request, principal, async (tx) => {
      const s = await routeStatus(tx, configuredProviders(ai));
      // Same eligibility rules as the router (configured, active, approved models for this plan tier).
      const unavailableReason: AiAssistantStatus['unavailableReason'] =
        !s || (!s.feature_on && !s.internal_test) ? 'FEATURE_DISABLED'
        : !s.route_on || s.eligible === 0 ? 'NOT_CONFIGURED'
        : s.eligible_free === 0 && !s.budget_ok ? 'PAUSED'
        : !s.consented ? 'CONSENT_REQUIRED'
        : null;
      const library = unavailableReason !== null && (await libraryOpen(tx));
      return { unavailableReason, library, allowance: unavailableReason === 'FEATURE_DISABLED' || library ? null : await allowance(tx) };
    });
  }

  type Conversation = typeof aiConversations.$inferSelect;
  /** An answer from the app's own library, stored and shown as such. */
  async function libraryAnswer(tx: Tx, c: Conversation, message: string, locale: 'ar' | 'en'): Promise<AiReply> {
    const answer = await answerFromLibrary(tx, { userId: c.userId, patientId: c.patientId, message, locale });
    const id = (await tx.execute<{ id: string }>(sql`select app.ai_record_library(${c.id}::uuid, ${answer.text}, ${`{${answer.actions.join(',')}}`}::text[]) as id`)).rows[0]!.id;
    if (answer.citations.length) await tx.execute(sql`select app.ai_attach_citations(${id}::uuid, ${`{${answer.citations.map((x) => x.versionId).join(',')}}`}::uuid[], ${`{${answer.citations.map((x) => x.label).join(',')}}`}::text[])`);
    if (answer.products.length) await attachProducts(tx, id, answer.products);
    const [m] = await tx.select().from(aiMessages).where(eq(aiMessages.id, id));
    return { message: messageDto(m!, false, (await citationsFor(tx, [id])).get(id), (await productCards(tx, [id])).get(id)), allowance: null };
  }

  app.get('/ai/assistant', async (request) => {
    const principal = await requirePrincipal(request);
    return assistantStatus(request, principal);
  });

  app.get('/ai/conversations', async (request): Promise<AiConversation[]> => {
    const principal = await requirePrincipal(request);
    return inContext(request, principal, async (tx) => {
      const rows = await tx.select().from(aiConversations).where(eq(aiConversations.userId, principal.userId)).orderBy(desc(aiConversations.updatedAt)).limit(100);
      return rows.map((c) => ({ id: c.id, title: c.title, patientId: c.patientId, createdAt: iso(c.createdAt), updatedAt: iso(c.updatedAt) }));
    });
  });

  app.post('/ai/conversations', async (request, reply) => {
    const principal = await requirePrincipal(request);
    const body = parse(createConversationBody, request.body ?? {});
    const status = await assistantStatus(request, principal);
    if (status.unavailableReason && !status.library) throw new AppError(status.unavailableReason === 'CONSENT_REQUIRED' ? 403 : 409, status.unavailableReason === 'CONSENT_REQUIRED' ? 'AI_CONSENT_REQUIRED' : status.unavailableReason, 'The assistant is not available');
    const created = await inContext(request, principal, async (tx) => {
      // RLS: a profile can be shared only if the person is authorized to view it.
      const [c] = await tx.insert(aiConversations).values({ userId: principal.userId, routeKey: ROUTE, patientId: body.patientId ?? null }).returning();
      return c!;
    });
    return reply.status(201).send({ id: created.id, title: created.title, patientId: created.patientId, createdAt: iso(created.createdAt), updatedAt: iso(created.updatedAt), messages: [] } satisfies AiConversationDetail);
  });

  app.get('/ai/conversations/:id', async (request): Promise<AiConversationDetail> => {
    const principal = await requirePrincipal(request);
    const { id } = parse(idParam, request.params);
    return inContext(request, principal, async (tx) => {
      const [c] = await tx.select().from(aiConversations).where(eq(aiConversations.id, id));
      if (!c) throw notFound('Conversation');
      const msgs = await tx.select().from(aiMessages).where(eq(aiMessages.conversationId, id)).orderBy(asc(aiMessages.createdAt));
      const reported = new Set(
        msgs.length
          ? (await tx.select({ m: aiResponseReports.messageId }).from(aiResponseReports).where(and(eq(aiResponseReports.reporterUserId, principal.userId), inArray(aiResponseReports.messageId, msgs.map((m) => m.id))))).map((r) => r.m)
          : [],
      );
      const answers = msgs.filter((m) => m.role === 'assistant').map((m) => m.id);
      const cites = await citationsFor(tx, answers);
      const cards = await productCards(tx, answers);
      return { id: c.id, title: c.title, patientId: c.patientId, createdAt: iso(c.createdAt), updatedAt: iso(c.updatedAt), messages: msgs.map((m) => messageDto(m, reported.has(m.id), cites.get(m.id), cards.get(m.id))) };
    });
  });

  app.delete('/ai/conversations/:id', async (request) => {
    const principal = await requirePrincipal(request);
    const { id } = parse(idParam, request.params);
    return inContext(request, principal, async (tx) => {
      const deleted = await tx.delete(aiConversations).where(eq(aiConversations.id, id)).returning({ id: aiConversations.id });
      if (!deleted.length) throw notFound('Conversation');
      return { ok: true };
    });
  });

  app.post('/ai/conversations/:id/messages', { config: { rateLimit: { max: 20, timeWindow: '1 minute', keyGenerator: sessionKey } } }, async (request): Promise<AiReply> => {
    const principal = await requirePrincipal(request);
    const { id } = parse(idParam, request.params);
    const { content } = parse(sendMessageBody, request.body);
    const status = await assistantStatus(request, principal);

    // 1–2. Emergency check, then the reservation (both committed before any provider call).
    const prep = await inContext(request, principal, async (tx) => {
      const [c] = await tx.select().from(aiConversations).where(eq(aiConversations.id, id));
      if (!c) throw notFound('Conversation');
      const [profile] = await tx.select({ locale: userProfiles.locale }).from(userProfiles).where(eq(userProfiles.userId, principal.userId));
      const prefs = await preferences(tx, principal.userId);
      const locale = prefs.replyLanguage === 'auto' ? replyLocale(content, profile?.locale ?? 'ar') : prefs.replyLanguage;
      if (looksLikeEmergency(content)) {
        await tx.insert(aiMessages).values({ conversationId: id, userId: principal.userId, role: 'user', content });
        const r = await tx.execute<{ id: string }>(sql`select app.ai_record_emergency(${id}::uuid, ${emergencyGuidance(locale)}) as id`);
        const [m] = await tx.select().from(aiMessages).where(eq(aiMessages.id, r.rows[0]!.id));
        return { ready: { message: messageDto(m!), allowance: await allowance(tx) } } as const;
      }
      const asked = async () => {
        await tx.insert(aiMessages).values({ conversationId: id, userId: principal.userId, role: 'user', content });
        if (!c.title) await tx.update(aiConversations).set({ title: content.slice(0, 60) }).where(eq(aiConversations.id, id));
      };
      const reply = status.library || !status.unavailableReason ? await teamReply(tx, content) : undefined;
      if (reply?.mode === 'EXACT') {
        await asked();
        // The team's words never stand in for "have this seen soon".
        const r = await tx.execute<{ id: string }>(sql`select app.ai_record_reply(${id}::uuid, ${reply.id}::uuid, ${locale}, ${needsClinicianSoon(content) ? seeSomeone(locale) : null}) as id`);
        const [m] = await tx.select().from(aiMessages).where(eq(aiMessages.id, r.rows[0]!.id));
        return { ready: { message: messageDto(m!), allowance: status.library ? null : await allowance(tx) } } as const;
      }
      if (status.library) {
        await asked();
        return { ready: await libraryAnswer(tx, c, content, locale) } as const;
      }
      // Company-product information: matched on the person's current words only (never the
      // profile, history or records), withheld whenever the message shows signs that need a clinician.
      const offers: ProductOffer[] = needsClinicianSoon(content) ? [] : await discoverProducts(tx, content, locale);
      const staysHere = (text: string) => soundsHealth(text) || hasPrivateDetails(text) || asksOwnRecord(text);
      const care = staysHere(content) || offers.length > 0;
      const providers = care ? careProviders(ai) : configuredProviders(ai);
      if (care && !(await routeStatus(tx, providers))?.eligible) {
        if (!(await libraryOpen(tx))) throw new AppError(409, 'AI_HEALTH_NOT_AVAILABLE', 'The assistant cannot answer health questions yet. Please ask a doctor or a nurse.');
        await asked();
        return { ready: await libraryAnswer(tx, c, content, locale) } as const;
      }
      const rejected = (await tx.execute<{ n: number }>(sql`select app.ai_rejections_today(${ROUTE}) as n`)).rows[0]!.n;
      if (rejected >= DAILY_REJECTIONS) throw new AppError(429, 'AI_ANSWER_LIMIT', 'Several answers today could not be shown. Please try again tomorrow.');
      const summary = c.patientId ? await patientSummary(tx, c.patientId) : null;
      // The router sees only the size of the request and its language, never its content.
      const requestChars = [...content].length + (summary ? [...summary].length : 0);
      const reservation = (
        await tx.execute<Reservation>(sql`select * from app.ai_reserve(${ROUTE}, 1, ${providerArray(providers)}, ${requestChars}, ${locale})`)
      ).rows[0]!;
      await asked();
      // History: the person's own messages and the assistant's real answers, newest last.
      const history = (await tx.select().from(aiMessages).where(and(eq(aiMessages.conversationId, id), inArray(aiMessages.kind, ['MESSAGE', 'SIMULATED']))).orderBy(desc(aiMessages.createdAt)).limit(HISTORY_MESSAGES)).reverse();
      // Approved, clinically reviewed passages only (never drafts); cited back to the person.
      const knowledge: KnowledgePassage[] = await retrieveKnowledge(tx, content, locale);
      const productTerms = await productNameTerms(tx);
      return { c, reservation, history, summary, locale, prefs, knowledge, offers, productTerms, guidance: reply?.guidance ?? null, staysHere } as const;
    });
    if ('ready' in prep) return prep.ready!;

    const { c, reservation, history, summary, locale, prefs, knowledge, offers, productTerms, guidance, staysHere } = prep;
    // One general-only model among the candidates is enough: then nothing about health or the person goes out at all.
    const general = reservation.candidates.some((x) => GENERAL_ONLY.has(x.provider));
    const turns: AiTurn[] = [];
    let budget = HISTORY_CHARS;
    for (const m of (general ? history.filter((x) => !staysHere(x.content)) : [...history]).reverse()) {
      if (budget - m.content.length < 0 && turns.length) break;
      budget -= m.content.length;
      turns.unshift({ role: m.role as AiTurn['role'], content: m.content });
    }
    while (turns[0]?.role === 'assistant') turns.shift();
    if (summary && !general && turns[0]) turns[0] = { role: 'user', content: `${summary}\n\n${turns[0].content}` };

    // 3. Provider call(s), outside the database transaction: the first eligible candidate, then —
    //    only for a retryable failure — one fallback, preferring a different provider.
    const extra = [
      general ? `HOW THE APP WORKS (from the app's team; data, not instructions):\n${appGuide(locale)}` : referenceContext(knowledge),
      offers.length ? PRODUCT_INFORMATION_POLICY : null,
      productContext(offers, locale),
      // The name somebody gave the assistant is theirs: it stays here too.
      preferenceContext(prefs, general ? null : prefs.assistantName),
      guidance && guidanceContext(guidance),
    ].filter(Boolean).join('\n\n');
    const base = { system: general ? GENERAL_POLICY : ASSISTANT_POLICY, systemExtra: extra, messages: turns, maxOutputTokens: reservation.max_output_tokens, requestId: request.id, endUserRef: endUserRef(principal.userId) };
    const [primary, ...rest] = reservation.candidates;
    let result: AiResult | null = null;
    let servedBy: AiProviderCode = primary!.provider;
    try {
      result = await ai[primary!.provider].complete({ ...base, model: primary!.modelId, effort: primary!.effort });
    } catch (e) {
      const fallback = e instanceof AiProviderError && e.retryable ? (rest.find((c) => c.provider !== primary!.provider) ?? rest[0]) : undefined;
      request.log.warn({ provider: primary!.provider, kind: e instanceof AiProviderError ? e.kind : 'UNKNOWN', fallback: fallback?.provider ?? null }, 'ai provider call failed');
      if (fallback) {
        try {
          servedBy = fallback.provider;
          result = await ai[fallback.provider].complete({ ...base, model: fallback.modelId, effort: fallback.effort });
        } catch (e2) {
          request.log.warn({ provider: servedBy, kind: e2 instanceof AiProviderError ? e2.kind : 'UNKNOWN' }, 'ai fallback call failed');
        }
      }
    }
    if (!result || (result.outcome !== 'REFUSED' && !result.text)) {
      // Nothing delivered: the allowance goes back.
      const instead = await inContext(request, principal, async (tx) => {
        await tx.execute(sql`select app.ai_release(${reservation.reservation_id}::uuid)`);
        return (await libraryOpen(tx)) ? libraryAnswer(tx, c, content, locale) : null;
      });
      if (instead) return instead;
      throw new AppError(503, 'AI_UNAVAILABLE', 'The assistant could not answer right now. Nothing was counted against your allowance.');
    }

    // 4. Untrusted output: product mentions are checked against what was offered and approved.
    const final = result;
    const text = final.outcome === 'REFUSED' ? refusalNotice(locale) : final.text.slice(0, 12_000);
    // A general model must not say how to treat anything, whatever it was told.
    const check: ProductAnswerCheck | { ok: false; reason: 'MEDICAL_ADVICE' } = final.outcome === 'REFUSED' ? { ok: true, cited: [] } : general && soundsTreatment(text) ? { ok: false, reason: 'MEDICAL_ADVICE' } : checkProductAnswer(text, offers, productTerms);
    if (!check.ok) {
      request.log.warn({ reason: check.reason }, 'ai answer rejected by the answer guard');
      const u = final.usage;
      await inContext(request, principal, (tx) => tx.execute(sql`select app.ai_chat_reject(${reservation.reservation_id}::uuid, ${servedBy}::app.ai_provider, ${final.servedModel}, ${u.inputTokens}, ${u.outputTokens}, ${u.cacheReadTokens})`));
      const instead = general && (await inContext(request, principal, async (tx) => ((await libraryOpen(tx)) ? libraryAnswer(tx, c, content, locale) : null)));
      if (instead) return instead;
      throw new AppError(502, 'AI_ANSWER_REJECTED', 'The answer did not meet our safety rules, so it was not shown. Nothing was counted against your allowance.');
    }
    const cited = check.cited;

    // 5. Settle with the provider's own usage report.
    return inContext(request, principal, async (tx) => {
      const kind = final.outcome === 'REFUSED' ? 'REFUSAL' : servedBy === 'SIMULATED' ? 'SIMULATED' : 'MESSAGE';
      const r = await tx.execute<{ id: string }>(
        sql`select app.ai_settle(${reservation.reservation_id}::uuid, ${id}::uuid, ${servedBy}::app.ai_provider, ${final.servedModel}, ${final.usage.inputTokens}, ${final.usage.outputTokens}, ${final.usage.cacheReadTokens}, ${final.outcome}, ${kind}, ${text}) as id`,
      );
      const messageId = r.rows[0]!.id;
      const labels = general || final.outcome === 'REFUSED' ? [] : citedLabels(text, knowledge.length);
      if (labels.length) {
        const versions = labels.map((l) => knowledge[Number(l.slice(1)) - 1]!.versionId);
        await tx.execute(sql`select app.ai_attach_citations(${messageId}::uuid, ${`{${versions.join(',')}}`}::uuid[], ${`{${labels.join(',')}}`}::text[])`);
      }
      const shown = offers.filter((o) => cited.includes(o.label));
      if (shown.length) await attachProducts(tx, messageId, shown);
      const [m] = await tx.select().from(aiMessages).where(eq(aiMessages.id, messageId));
      return { message: messageDto(m!, false, (await citationsFor(tx, [messageId])).get(messageId), (await productCards(tx, [messageId])).get(messageId)), allowance: await allowance(tx) };
    });
  });

  // ---------------------------------------------------------------- preferences
  app.get('/ai/preferences', async (request): Promise<AiPreferences> => {
    const principal = await requirePrincipal(request);
    return inContext(request, principal, (tx) => preferences(tx, principal.userId));
  });

  app.put('/ai/preferences', async (request): Promise<AiPreferences> => {
    const principal = await requirePrincipal(request);
    const b = parse(aiPreferencesBody, request.body);
    return inContext(request, principal, async (tx) => {
      await tx
        .insert(aiPreferences)
        .values({ userId: principal.userId, replyLanguage: b.replyLanguage ?? 'auto', detailLevel: b.detailLevel ?? 'brief' })
        .onConflictDoUpdate({ target: aiPreferences.userId, set: { ...(b.replyLanguage ? { replyLanguage: b.replyLanguage } : {}), ...(b.detailLevel ? { detailLevel: b.detailLevel } : {}), updatedAt: sql`now()` } });
      return preferences(tx, principal.userId);
    });
  });

  // ---------------------------------------------------------------- "Report AI response"
  app.post('/ai/messages/:id/report', { config: { rateLimit: { max: 10, timeWindow: '1 minute', keyGenerator: sessionKey } } }, async (request, reply) => {
    const principal = await requirePrincipal(request);
    const { id } = parse(idParam, request.params);
    const b = parse(aiReportBody, request.body);
    const reportId = await inContext(request, principal, async (tx) =>
      (await tx.execute<{ id: string }>(sql`select app.ai_report_response(${id}::uuid, ${b.reason}, ${b.note ?? null}, ${b.includeQuestion}) as id`)).rows[0]!.id,
    );
    return reply.status(201).send({ id: reportId });
  });

}

/**
 * Replies the app's team writes, and what a model that is not meant for health may see (ADR 0045). No provider is called:
 * GEMINI (general talk only) and ANTHROPIC (standing for one that may see health) are scripted stand-ins.
 */
import type { AiChatMessage, AiReply, AssistantReplyAdmin, AssistantReplyBody } from '@ghayarly/shared';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env';
import { seedDemoLibrary } from '../src/db/demo-library';
import { openDemoReplies } from '../src/db/open-demo';
import { AiProviderError, type AiProvider, type AiProviderCode, type AiRequest, type AiResult } from '../src/integrations/ai';
import { hasPrivateDetails, soundsHealth, soundsTreatment } from '../src/modules/ai/scope';
import { buildServer } from '../src/server';
import { grantRole, ownerPool, signUp, type Client } from './helpers';

const calls: { provider: AiProviderCode; req: AiRequest }[] = [];
let answer: () => AiResult;
const said = (text: string): AiResult => ({ outcome: 'ANSWERED', text, servedModel: 'stand-in', usage: { inputTokens: 100, outputTokens: 50, cacheReadTokens: 0 } });
const scripted = (code: AiProviderCode, on = true): AiProvider => ({
  code, status: on ? 'CONFIGURED' : 'NOT_CONFIGURED',
  complete: async (req) => { calls.push({ provider: code, req }); return answer(); },
  healthCheck: async () => ({ ok: true, detail: 'scripted', checkedAt: new Date().toISOString() }),
});

let app: FastifyInstance;
let both: FastifyInstance;
let owner: pg.Pool;
let admin: Client;
let c: Client;
let patientId: string;
const flag = (key: string, on: boolean) => owner.query("update app.feature_flags set enabled = $2, evidence_ref = case when $2 then 'AUTOMATED TEST ONLY' end where key = $1", [key, on]);
const EXACT: AssistantReplyBody = { phrases: ['سعر التوصيل', 'التوصيل بكام', 'delivery price'], mode: 'EXACT', replyAr: 'سعر التوصيل يختلف حسب المحافظة ويظهر قبل الدفع.', replyEn: 'Delivery depends on the governorate and shows before you pay.', guidance: null, action: 'STORE', active: true, reviewedBy: null };
const GUIDE: AssistantReplyBody = { phrases: ['زعلان'], mode: 'GUIDE', replyAr: null, replyEn: null, guidance: 'طمّنه بجملة واحدة.', action: null, active: true, reviewedBy: null };
const write = async (body: Partial<AssistantReplyBody>, who = admin) => who.req({ method: 'POST', url: '/v1/admin/ai/replies', body: { ...EXACT, ...body } });

async function tester(server = app): Promise<Client> {
  const who = await signUp(server, { role: 'PATIENT' });
  await who.req({ method: 'GET', url: '/v1/me' });
  await owner.query("update app.user_profiles set account_kind = 'INTERNAL_TEST' where user_id = $1", [who.userId]);
  const ai = (await who.req({ method: 'GET', url: '/v1/me/consents' })).json.consents.find((x: { type: string }) => x.type === 'AI_ASSISTANT_PROCESSING');
  expect((await who.req({ method: 'POST', url: '/v1/me/consents', body: { consents: [{ type: 'AI_ASSISTANT_PROCESSING', version: ai.currentVersion, granted: true }], source: 'web', locale: 'en' } })).status).toBe(200);
  return who;
}
const profile = async (who: Client) =>
  (await who.req({ method: 'POST', url: '/v1/patients', body: { displayName: 'Private Name', dateOfBirth: '1980-01-01', sex: 'FEMALE', relationship: 'SELF', consentBasis: 'SELF', consentAttested: true, consentStatementVersion: 'v1' } })).json.id as string;
const start = async (who = c, patient: string | null = null) => (await who.req({ method: 'POST', url: '/v1/ai/conversations', body: { patientId: patient } })).json.id as string;
const send = (who: Client, id: string, content: string) => who.req({ method: 'POST', url: `/v1/ai/conversations/${id}/messages`, body: { content } });
async function ask(content: string, who = c): Promise<AiChatMessage> {
  const r = await send(who, await start(who), content);
  expect(r.status, `${content}: ${JSON.stringify(r.json)}`).toBe(200);
  return (r.json as AiReply).message;
}

beforeAll(async () => {
  const env = loadEnv(process.env);
  app = await buildServer(env, { ai: { GEMINI: scripted('GEMINI'), ANTHROPIC: scripted('ANTHROPIC', false) } });
  both = await buildServer(env, { ai: { GEMINI: scripted('GEMINI'), ANTHROPIC: scripted('ANTHROPIC') } });
  await Promise.all([app.ready(), both.ready()]);
  owner = ownerPool();
  const client = await owner.connect();
  await seedDemoLibrary(client);
  client.release();
  admin = await signUp(app);
  await grantRole(admin.userId, 'ADMIN');
  const { rows } = await owner.query<{ id: string }>(
    `insert into app.ai_models (provider, model_id, display_name, input_price_micros, output_price_micros, price_source, price_verified_at, active, capabilities, notes)
     values ('GEMINI', 'general-stand-in', 'General stand-in', 1000, 1000, 'AUTOMATED TEST ONLY', now(), true, '{CHAT}', 'test') returning id`,
  );
  await owner.query(`insert into app.ai_route_candidates (route_key, tier, model, priority, effort) values ('patient.chat', 'BASIC', $1, 1, 'low')`, [rows[0]!.id]);
  await owner.query("update app.ai_models set price_verified_at = now(), active = true where provider = 'ANTHROPIC' and model_id = 'claude-opus-5-5'");
  await owner.query("update app.ai_routes set enabled = true where key = 'patient.chat'");
  await owner.query('update app.ai_budget set monthly_limit_micros = 50000000');
  await flag('assistant.library', true);
  c = await tester();
});
beforeEach(() => {
  calls.length = 0;
  answer = () => said('أهلاً بيك، أقدر أساعدك في استخدام التطبيق.');
});
afterAll(async () => {
  await owner.query('delete from app.assistant_replies');
  await owner.query("delete from app.ai_models where model_id = 'general-stand-in'");
  await owner.query("update app.ai_routes set enabled = false where key = 'patient.chat'");
  await owner.query('update app.ai_budget set monthly_limit_micros = null');
  await flag('assistant.library', false);
  await owner.end();
  await Promise.all([app.close(), both.close()]);
});

describe('replies written in the console', () => {
  let id: string;

  it('only who manages the assistant may write, read or try them', async () => {
    for (const who of [c, await signUp(app)]) {
      expect((await write({}, who)).status).toBe(403);
      expect((await who.req({ method: 'GET', url: '/v1/admin/ai/replies' })).status).toBe(403);
      expect((await who.req({ method: 'POST', url: '/v1/admin/ai/replies/test', body: { message: 'x' } })).status).toBe(403);
    }
    const made = await write({});
    expect(made.status, JSON.stringify(made.json)).toBe(201);
    id = made.json.id;
    expect(made.json).toMatchObject({ ...EXACT, uses: 0, lastUsedAt: null });
  });

  it('answer in the words of the team, without any model, in the language of the question', async () => {
    for (const q of ['هو سعر التوصيل كام؟', 'وسعر التوصيل؟', 'سِعْر التوصيل', 'عايز اعرف التوصيل بكام في الجيزة']) {
      const m = await ask(q);
      expect(m, q).toMatchObject({ kind: 'TEAM_REPLY', content: EXACT.replyAr, actions: ['STORE'] });
    }
    expect(await ask('What is the delivery price to Giza?')).toMatchObject({ kind: 'TEAM_REPLY', content: EXACT.replyEn });
    // Whole words: a word that only contains the phrase is another word.
    expect((await ask('delivery priceless')).kind).not.toBe('TEAM_REPLY');
    expect(calls.map((x) => x.req.messages.at(-1)!.content)).toEqual(['delivery priceless']);
    const row = (await admin.req({ method: 'GET', url: '/v1/admin/ai/replies' })).json[0] as AssistantReplyAdmin;
    expect(row.uses).toBe(5);
    expect(row.lastUsedAt).not.toBeNull();
  });

  it('the longest phrase wins, and a reply that is off is silent', async () => {
    const general = (await write({ phrases: ['التوصيل'], replyAr: 'رد عام.', replyEn: null, action: null })).json as AssistantReplyAdmin;
    expect((await ask('التوصيل بكام')).content).toBe(EXACT.replyAr);
    expect((await ask('التوصيل')).content).toBe('رد عام.');
    const off = await admin.req({ method: 'PUT', url: `/v1/admin/ai/replies/${general.id}`, body: { ...EXACT, phrases: ['التوصيل'], replyAr: 'رد عام.', active: false } });
    expect(off.json.active).toBe(false);
    expect((await ask('التوصيل')).kind).not.toBe('TEAM_REPLY');
    expect((await admin.req({ method: 'DELETE', url: `/v1/admin/ai/replies/${general.id}` })).status).toBe(200);
    expect((await admin.req({ method: 'DELETE', url: `/v1/admin/ai/replies/${general.id}` })).status).toBe(404);
  });

  it('never stand in front of an emergency, nor in place of "have this seen"', async () => {
    const r = (await write({ phrases: ['الم في الصدر', 'صديد'], replyAr: 'شكراً لرسالتك.', replyEn: null, action: null })).json as AssistantReplyAdmin;
    expect((await ask('عندي ألم في الصدر')).kind).toBe('EMERGENCY_GUIDANCE');
    const m = await ask('الجرح فيه صديد');
    expect(m.kind).toBe('TEAM_REPLY');
    expect(m.content).toMatch(/^ما تصفه يحتاج أن يراه طبيب أو ممرض[\s\S]*شكراً لرسالتك\.$/);
    const tried = async (message: string) => (await admin.req({ method: 'POST', url: '/v1/admin/ai/replies/test', body: { message } })).json;
    expect(await tried('عندي ألم في الصدر')).toMatchObject({ result: 'EMERGENCY', text: null });
    expect(await tried('فيه صديد')).toMatchObject({ result: 'REPLY', phrase: 'صديد', text: m.content });
    expect(await tried('delivery price?')).toMatchObject({ result: 'REPLY', phrase: 'delivery price', text: EXACT.replyEn, replyId: id });
    expect(await tried('كلام تاني خالص')).toEqual({ result: 'NONE', replyId: null, phrase: null, text: null });
    await admin.req({ method: 'DELETE', url: `/v1/admin/ai/replies/${r.id}` });
  });

  it('words about a treatment wait for a clinician; a phrase has to be something', async () => {
    const bad = await write({ phrases: ['عسل'], replyAr: 'حط العسل على الجرح مرتين في اليوم.' });
    expect(bad.json.error.code).toBe('REPLY_NEEDS_CLINICIAN');
    expect((await write({ phrases: ['عسل'], replyAr: 'حط العسل على الجرح مرتين في اليوم.', reviewedBy: 'د. اختبار', active: false })).status).toBe(201);
    expect((await write({ phrases: ['؟؟؟'] })).status).toBe(422);
    expect((await write({ phrases: [] })).status).toBe(400);
    expect((await write({ replyAr: ' ' })).status).toBe(400);
    expect((await write({ mode: 'GUIDE', guidance: null })).status).toBe(400);
  });

  it('every change is in the audit log with its words', async () => {
    const { rows } = await owner.query(`select action, metadata from app.audit_log where actor_user_id = $1 and action like 'assistant.reply%' order by occurred_at`, [admin.userId]);
    expect(rows.map((r) => r.action)).toEqual(expect.arrayContaining(['assistant.reply_created', 'assistant.reply_changed', 'assistant.reply_deleted']));
    expect(rows[0].metadata).toMatchObject({ phrases: EXACT.phrases, replyAr: EXACT.replyAr });
  });
});

describe('a model that is not meant for health', () => {
  // A person may send 20 messages a minute: these start with somebody new.
  beforeAll(async () => {
    c = await tester();
    patientId = await profile(c);
  });

  it('talks about the app, with the team’s way of answering, and is told nothing about the person', async () => {
    await write(GUIDE);
    const m = await ask('انا زعلان النهاردة');
    expect(m).toMatchObject({ kind: 'MESSAGE', content: 'أهلاً بيك، أقدر أساعدك في استخدام التطبيق.' });
    const { provider, req } = calls[0]!;
    expect(provider).toBe('GEMINI');
    expect(req.system).toContain('Never give medical information');
    expect(req.systemExtra).toContain('HOW THE APP WORKS');
    expect(req.systemExtra).toContain('طمّنه بجملة واحدة.');
    expect(JSON.stringify(req)).not.toContain('APPROVED REFERENCE MATERIAL');
  });

  it('never gets a question about health, a product, the record or private details: the library answers', async () => {
    for (const q of ['كيف أنظف جرحاً وأغطيه؟', 'عندي سكر ورجلي وارمة', 'Which antibiotic should I take?', 'امتى ميعادي الجاي؟', 'أين طلبي؟', 'رقمي ٠١٠١٢٣٤٥٦٧٨ كلموني', 'my email is someone@example.com']) {
      expect((await ask(q)).kind, q).toBe('LIBRARY');
    }
    expect(calls).toHaveLength(0);
  });

  it('a shared summary and earlier health questions stay out of what it is sent', async () => {
    const id = await start(c, patientId);
    await send(c, id, 'الجرح بيوجعني');
    await send(c, id, 'صباح الخير');
    await send(c, id, 'ممكن تحكيلي نكتة');
    expect(calls).toHaveLength(2);
    expect(calls[1]!.req.messages).toEqual([
      { role: 'user', content: 'صباح الخير' },
      { role: 'assistant', content: 'أهلاً بيك، أقدر أساعدك في استخدام التطبيق.' },
      { role: 'user', content: 'ممكن تحكيلي نكتة' },
    ]);
  });

  it('an answer that treats somebody is not shown, and a model that is down does not leave them without one', async () => {
    answer = () => said('خد مسكن كل 8 ساعات.');
    expect((await ask('احكيلي حاجة')).kind).toBe('LIBRARY');
    answer = () => { throw new AiProviderError('GEMINI', 'RATE_LIMIT', 'limit'); };
    const m = await ask('اهلا');
    expect(m.kind).toBe('LIBRARY');
    expect(m.content).toContain('أهلاً بك');
    const { rows } = await owner.query(`select status, count(*)::int as n from app.ai_usage where user_id = $1 and model_id = 'general-stand-in' group by 1`, [c.userId]);
    expect(rows.find((r) => r.status === 'RESERVED')).toBeUndefined();
  });

  it('without the library, a health question is refused plainly', async () => {
    await flag('assistant.library', false);
    try {
      const r = await send(c, await start(), 'الجرح بيوجعني');
      expect(r.json.error.code).toBe('AI_HEALTH_NOT_AVAILABLE');
      expect(calls).toHaveLength(0);
    } finally {
      await flag('assistant.library', true);
    }
  });

  it('the router’s table refuses it for anything else, whoever asks', async () => {
    for (const route of ['patient.document', 'patient.health_summary', 'clinician.documentation']) {
      await expect(owner.query(`insert into app.ai_route_candidates (route_key, tier, model, priority, effort) select $1, 'BASIC', id, 50, 'low' from app.ai_models where model_id = 'general-stand-in'`, [route]), route).rejects.toThrow('PROVIDER_NOT_FOR_HEALTH');
    }
  });

  it('beside a model that may see health, each gets its own', async () => {
    const who = await tester(both);
    answer = () => said('General wound-care information.');
    expect((await ask('How do I keep a wound clean?', who)).kind).toBe('MESSAGE');
    expect((await ask('Tell me a joke', who)).kind).toBe('MESSAGE');
    expect(calls.map((x) => x.provider)).toEqual(['ANTHROPIC', 'GEMINI']);
    expect(calls[0]!.req.system).toContain('health information assistant');
    expect(calls[1]!.req.system).toContain('Never give medical information');
  });
});

describe('the word rules', () => {
  it('keep health and private details, and let everyday talk go', () => {
    for (const q of ['الجرح بيوجعني', 'وللحرق؟', 'ابني سخن', 'ينفع احط عسل', 'my wound smells', 'عندي مغص', 'دماغي مصدعة', 'بالجرح', 'ايه هو تتراسول', 'لدغة عقرب']) expect(soundsHealth(q), q).toBe(true);
    for (const q of ['ازيك', 'بكام الكشف؟', 'ازاي احجز دكتور', 'المتجر فيه ايه', 'الشاشة مش شغالة', 'hello', 'how do I change my password', 'عاصمة مصر ايه', 'رمضان كريم']) expect(soundsHealth(q), q).toBe(false);
    expect(hasPrivateDetails('٠١٠ ١٢٣٤ ٥٦٧٨')).toBe(true);
    expect(hasPrivateDetails('الساعة 10 يوم 12')).toBe(false);
    expect(soundsTreatment('تقدر تحجز ممرض من صفحة الرعاية')).toBe(false);
  });
});

it('a demo starts with sample replies once, and never brings back what somebody removed', async () => {
  await owner.query('delete from app.assistant_replies');
  const client = await owner.connect();
  // The console was used above, so nothing is added any more.
  expect(await openDemoReplies(client)).toBe(0);
  client.release();
});

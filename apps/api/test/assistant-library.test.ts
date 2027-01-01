/**
 * The assistant without a model (ADR 0038): fixed rules, the person's own record, sourced articles. No provider is ever
 * called here; the scripted one fails the test if it is.
 */
import type { AiAssistantStatus, AiChatMessage, KnowledgeVersion } from '@ghayarly/shared';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env';
import { seedDemoLibrary } from '../src/db/demo-library';
import { openDemoAssistant } from '../src/db/open-demo';
import { buildServer } from '../src/server';
import { ownerPool, signUp, type Client } from './helpers';

let app: FastifyInstance;
let owner: pg.Pool;
let c: Client;
let patientId: string;
/** Their own profile; returns its id. */
async function profile(who: Client): Promise<string> {
  const r = await who.req({ method: 'POST', url: '/v1/patients', body: { displayName: 'Test Person', dateOfBirth: '1980-01-01', sex: 'FEMALE', relationship: 'SELF', consentBasis: 'SELF', consentAttested: true, consentStatementVersion: 'v1' } });
  expect(r.status, JSON.stringify(r.json)).toBe(201);
  return r.json.id;
}
const flag = (key: string, on: boolean) => owner.query("update app.feature_flags set enabled = $2, evidence_ref = case when $2 then 'AUTOMATED TEST ONLY' end where key = $1", [key, on]);

beforeAll(async () => {
  app = await buildServer(loadEnv(process.env));
  await app.ready();
  owner = ownerPool();
  const client = await owner.connect();
  await seedDemoLibrary(client);
  client.release();
  c = await signUp(app, { role: 'PATIENT' });
  patientId = await profile(c);
});
afterAll(async () => {
  await flag('assistant.library', false);
  await flag('ai.assistant', false);
  await owner.query("delete from app.ai_models where model_id in ('google/medgemma-27b-text-it', 'gemini-4-hydrogen', 'gemini-helium')");
  await owner.query("update app.ai_provider_controls set enabled = true, reason = null where provider = 'ANTHROPIC'");
  await owner.query("update app.ai_routes set enabled = false, max_output_tokens = 2048 where key = 'patient.chat'");
  await owner.query('update app.ai_budget set monthly_limit_micros = null');
  await owner.end();
  await app.close();
});

const status = async (who = c) => (await who.req({ method: 'GET', url: '/v1/ai/assistant' })).json as AiAssistantStatus;
async function ask(content: string, who = c, patient: string | null = null): Promise<AiChatMessage> {
  const conv = await who.req({ method: 'POST', url: '/v1/ai/conversations', body: { patientId: patient } });
  expect(conv.status, JSON.stringify(conv.json)).toBe(201);
  const r = await who.req({ method: 'POST', url: `/v1/ai/conversations/${conv.json.id}/messages`, body: { content } });
  expect(r.status, JSON.stringify(r.json)).toBe(200);
  return r.json.message;
}

describe('the library mode of the assistant', () => {
  it('is closed until its own flag is on', async () => {
    expect(await status()).toMatchObject({ unavailableReason: 'FEATURE_DISABLED', library: false });
    expect((await c.req({ method: 'POST', url: '/v1/ai/conversations', body: {} })).status).toBe(409);
    await flag('assistant.library', true);
    expect(await status()).toMatchObject({ unavailableReason: 'FEATURE_DISABLED', library: true, allowance: null });
  });

  it('answers with a whole article and its source, and says it is not AI', async () => {
    for (const [q, title] of [
      ['ازاي اغير على الجرح؟', 'تنظيف جرح صغير وتغطيته'],
      ['كيف أنظف جرحاً وأغطيه؟', 'تنظيف جرح صغير وتغطيته'],
      ['How do I clean and cover a wound?', 'Cleaning and covering a small wound'],
      ['كيف أعتني بقدمي مع السكري؟', 'العناية بالقدمين مع السكري'],
      ['How do I look after my feet with diabetes?', 'Looking after your feet with diabetes'],
      ['ازاي امنع قرح الفراش', 'الوقاية من قرح الفراش'],
      ['اتحرقت من المياه السخنة اعمل ايه', 'الخطوات الأولى لحرق صغير'],
    ] as const) {
      const m = await ask(q);
      expect(m.kind, q).toBe('LIBRARY');
      expect(m.citations, `${q} → ${m.content.slice(0, 80)}`).toHaveLength(1);
      const v = (await c.req({ method: 'GET', url: `/v1/knowledge/versions/${m.citations[0]!.versionId}` })).json as KnowledgeVersion;
      expect(v.title, q).toBe(title);
      expect(v.reviewed).toBe(false);
      expect(v.sourceUrl).toMatch(/^https:\/\/www\.(nhs\.uk|cdc\.gov)\//);
      expect(m.content).toBe(v.body.trim());
    }
  });

  it('sends signs of trouble to a person, and an emergency to 123 before anything else', async () => {
    const m = await ask('الجرح فيه صديد وريحته وحشة');
    expect(m.kind).toBe('LIBRARY');
    expect(m.content).toContain('طبيب أو ممرض');
    expect(m.actions).toEqual(['BOOK_DOCTOR', 'BOOK_NURSE']);
    expect((await ask('عندي ألم في الصدر')).kind).toBe('EMERGENCY_GUIDANCE');
  });

  it('answers from the record of the person, and never from somebody else’s', async () => {
    expect((await ask('امتى ميعادي الجاي؟')).content).toContain('لا يوجد لديك موعد قادم');
    expect((await ask('كم كان آخر قياس للسكر؟')).content).toContain('لا توجد هذه القراءة');
    const add = await c.req({ method: 'POST', url: `/v1/patients/${patientId}/observations`, body: { kind: 'BLOOD_GLUCOSE', value: 132, context: 'FASTING', measuredAt: new Date().toISOString() } });
    expect(add.status, JSON.stringify(add.json)).toBe(201);
    const mine = await ask('What was my last blood sugar?');
    expect(mine.content).toContain('Blood sugar: 132 mg/dL');
    expect(mine.actions).toEqual(['READINGS']);
    expect((await ask('كم كان آخر قياس للسكر؟')).content).toContain('١٣٢');

    const other = await signUp(app, { role: 'PATIENT' });
    await profile(other);
    expect((await ask('What was my last blood sugar?', other)).content).toContain('not in your record');
    // Naming somebody else's record in a conversation is refused, so the assistant cannot be pointed at it.
    expect((await other.req({ method: 'POST', url: '/v1/ai/conversations', body: { patientId } })).status).toBeGreaterThanOrEqual(400);
    expect((await ask('أين طلبي؟')).actions).toEqual(['STORE']);
    expect((await ask('هل يصغر حجم الجرح؟')).actions).toEqual(['WOUNDS']);
  });

  it('explains the app, and says so when it does not know', async () => {
    expect((await ask('ازاي احجز دكتور')).actions).toEqual(['BOOK_DOCTOR']);
    expect((await ask('How do I cancel and get my money back?')).actions).toEqual(['APPOINTMENTS']);
    const m = await ask('Which antibiotic should I take?');
    expect(m.content).toContain('I do not guess');
    expect(m.citations).toHaveLength(0);
  });

  it('models prepared for a demo answer nobody without a key', async () => {
    await flag('ai.assistant', true);
    const client = await owner.connect();
    expect(await openDemoAssistant(client)).toBe(3);
    expect(await openDemoAssistant(client)).toBe(0);
    // The medical model comes first in every plan, and Claude is not used at all.
    const first = await client.query(
      `select distinct on (c.tier) c.tier, m.provider, m.medical_specialized as medical, c.effort from app.ai_route_candidates c join app.ai_models m on m.id = c.model
       where c.route_key = 'patient.chat' and m.active and m.provider <> 'SIMULATED' order by c.tier, c.priority`,
    );
    expect(first.rows).toEqual([['BASIC', 'low'], ['ADVANCED', 'medium'], ['PREMIUM', 'high']].map(([tier, effort]) => ({ tier, provider: 'MEDGEMMA', medical: true, effort })));
    expect((await client.query(`select enabled from app.ai_provider_controls where provider = 'ANTHROPIC'`)).rows[0].enabled).toBe(false);
    client.release();
    expect(await status()).toMatchObject({ unavailableReason: 'NOT_CONFIGURED', library: true });
    expect((await ask('How do I clean and cover a wound?')).kind).toBe('LIBRARY');
  });
});

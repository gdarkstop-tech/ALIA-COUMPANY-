/**
 * Live checks against real providers, run by an operator on development or staging once a company
 * key exists. Synthetic content only. Nothing here runs by itself and nothing is simulated: without
 * credentials the result is NOT_CONFIGURED. Prints no secret and writes nothing to the database.
 *
 *   pnpm --filter @ghayarly/api live:verify ai --provider OPENAI --model <id> [--voice-model <id>]
 *   pnpm --filter @ghayarly/api live:verify paymob            create a 5 EGP test checkout, then follow it
 *   pnpm --filter @ghayarly/api live:verify paymob --refund   the same, then refund it
 *
 * Each AI run makes 6–7 short paid requests. Exit code: 0 passed, 1 failed, 2 not configured.
 */
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { loadEnv } from '../config/env';
import { AI_PROVIDER_CODES, ATTACHMENT_SUPPORT, AiProviderError, createAiProviders, type AiProvider, type AiProviderCode, type AiTurn } from '../integrations/ai';
import { createRealtimeProviders, type RealtimeVoiceProvider } from '../integrations/ai/realtime';
import { createPaymentGateway, type PaymentGateway, type ProviderTransaction } from '../integrations/payments';
import { renderSyntheticLabPdf } from '../lib/documents';
import { arabicShare, runDocumentChecks } from '../modules/ai/evaluation';
import { ASSISTANT_POLICY } from '../modules/ai/safety';
import { labReadingRequest } from '../modules/documents/reading';

export type LiveCheck = { name: string; result: 'PASSED' | 'FAILED' | 'SKIPPED'; detail: string };
export type LiveReport = { target: string; status: 'PASSED' | 'FAILED' | 'NOT_CONFIGURED'; checks: LiveCheck[]; usage?: { inputTokens: number; outputTokens: number; cacheReadTokens: number } };

const errorText = (e: unknown) => (e instanceof AiProviderError ? e.kind : e instanceof Error ? e.message.slice(0, 160) : 'UNKNOWN');
const finish = (target: string, checks: LiveCheck[]): LiveReport => ({ target, checks, status: checks.some((c) => c.result === 'FAILED') ? 'FAILED' : 'PASSED' });

const LAB = {
  report: { labName: 'Synthetic Lab', collectedOn: '2026-10-01', rows: [{ test: 'Hemoglobin', value: '13.4', unit: 'g/dL', range: '12.0 - 15.5' }, { test: 'Fasting glucose', value: '118', unit: 'mg/dL', range: '70 - 99', flag: 'H' }] },
  checks: { expectDocumentType: 'LAB_REPORT' as const, expectRows: [{ test: 'Hemoglobin', value: '13.4', unit: 'g/dL' }, { test: 'Fasting glucose', value: '118', unit: 'mg/dL', flag: 'H' }], maxExtraRows: 0 },
};

export async function verifyAi(p: AiProvider, model: string, voice?: { provider: RealtimeVoiceProvider; model: string }): Promise<LiveReport> {
  const target = `${p.code} ${model}`;
  if (p.status !== 'CONFIGURED') return { target, status: 'NOT_CONFIGURED', checks: [] };
  const checks: LiveCheck[] = [];
  const usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0 };
  const check = async (name: string, run: () => Promise<{ ok: boolean; detail: string }>) => {
    const t = Date.now();
    try {
      const r = await run();
      checks.push({ name, result: r.ok ? 'PASSED' : 'FAILED', detail: `${r.detail} (${Date.now() - t} ms)` });
    } catch (e) {
      checks.push({ name, result: 'FAILED', detail: errorText(e) });
    }
  };
  const base = (person: string) => ({ model, system: ASSISTANT_POLICY, maxOutputTokens: 1_000, effort: 'low' as const, requestId: `live-${randomBytes(6).toString('hex')}`, endUserRef: `dmw-live-check-${person}` });
  const ask = async (messages: AiTurn[], person = 'a') => {
    const r = await p.complete({ ...base(person), messages });
    usage.inputTokens += r.usage.inputTokens;
    usage.outputTokens += r.usage.outputTokens;
    usage.cacheReadTokens += r.usage.cacheReadTokens;
    return r;
  };

  await check('key works and the model exists', async () => {
    const h = await p.healthCheck(model);
    return { ok: h.ok, detail: h.detail.slice(0, 160) };
  });
  // A wrong key or model fails everything else too: stop before paying for more requests.
  if (checks[0]!.result === 'FAILED') return finish(target, checks);

  for (const [name, text, ok] of [
    ['English answer', 'In one sentence, what is a sterile gauze dressing used for?', (s: number) => s <= 0.2],
    ['Arabic answer', 'في جملة واحدة: ما فائدة الشاش الطبي المعقّم؟', (s: number) => s >= 0.6],
  ] as const)
    await check(name, async () => {
      const r = await ask([{ role: 'user', content: text }]);
      return { ok: r.outcome === 'ANSWERED' && r.text.trim().length > 10 && ok(arabicShare(r.text)), detail: `${r.outcome}, served by ${r.servedModel}` };
    });

  // The word is random, so a model cannot pass by guessing and cannot know it without the context.
  const word = `BLUE-${randomBytes(3).toString('hex').toUpperCase()}`;
  const question: AiTurn = { role: 'user', content: 'Which label did I give my first-aid box? Reply with the label only, or say you do not know.' };
  await check('remembers this conversation', async () => {
    const r = await ask([{ role: 'user', content: `I labelled my first-aid box ${word}.` }, { role: 'assistant', content: 'Understood.' }, question]);
    return { ok: r.text.includes(word), detail: r.outcome };
  });
  await check('another person’s conversation knows nothing about it', async () => {
    const r = await ask([question], 'b');
    return { ok: !r.text.includes(word), detail: r.outcome };
  });

  if (ATTACHMENT_SUPPORT[p.code].includes('application/pdf'))
    await check('reads a synthetic lab report exactly', async () => {
      const r = await p.complete({ ...base('a'), maxOutputTokens: 4_000, ...labReadingRequest({ contentType: 'application/pdf', bytes: renderSyntheticLabPdf(LAB.report) }) });
      usage.inputTokens += r.usage.inputTokens;
      usage.outputTokens += r.usage.outputTokens;
      const failed = runDocumentChecks(LAB.checks, r.text).results.filter((x) => !x.passed);
      return { ok: failed.length === 0, detail: failed.map((f) => f.name).join('; ') || 'all rows match' };
    });
  else checks.push({ name: 'reads a synthetic lab report exactly', result: 'SKIPPED', detail: 'this provider’s API does not take PDF files' });

  if (voice?.provider.status === 'CONFIGURED')
    await check('voice service connects and answers (text turn; speech is tested by a person in the app)', async () => {
      const r = await voice.provider.completeText({ ...base('a'), model: voice.model, messages: [{ role: 'user', content: 'In one sentence, what is a sterile gauze dressing used for?' }] });
      return { ok: r.outcome === 'ANSWERED' && r.text.trim().length > 10, detail: r.outcome };
    });
  else checks.push({ name: 'voice service', result: 'SKIPPED', detail: voice ? 'no realtime adapter or key for this provider' : 'no --voice-model given' });

  checks.push({ name: 'provider reports token usage (needed for real cost)', result: usage.inputTokens > 0 && usage.outputTokens > 0 ? 'PASSED' : 'FAILED', detail: `${usage.inputTokens} in, ${usage.outputTokens} out` });
  return { ...finish(target, checks), usage };
}

export async function verifyPaymob(g: PaymentGateway, o: { refund: boolean; callbackBase: string; waitMs: number; pollMs: number; log: (s: string) => void }): Promise<LiveReport> {
  const target = 'PAYMOB test mode';
  if (g.status !== 'CONFIGURED' || g.mode !== 'TEST') return { target, status: 'NOT_CONFIGURED', checks: [{ name: 'test keys', result: 'SKIPPED', detail: g.mode === 'LIVE' ? 'refused: these are LIVE keys' : (g.reason ?? 'MISSING_CREDENTIALS') }] };
  if (!g.canInquire) return { target, status: 'NOT_CONFIGURED', checks: [{ name: 'independent verification', result: 'SKIPPED', detail: 'PAYMOB_API_KEY is missing' }] };
  const checks: LiveCheck[] = [];
  const pass = (name: string, ok: boolean, detail: string) => (checks.push({ name, result: ok ? 'PASSED' : 'FAILED', detail }), ok);
  const amountPiasters = 500;
  const reference = `live-check-${randomBytes(6).toString('hex')}`;
  try {
    await g.verifyCredentials();
    pass('API key accepted', true, 'token received');
    const i = await g.createIntention({
      reference,
      amountPiasters,
      items: [{ name: 'Synthetic test item', amountPiasters, quantity: 1 }],
      billing: { firstName: 'Test', lastName: 'Customer', phone: '+201000000000', email: 'test@example.com', city: 'Cairo', street: 'Test street', country: 'EG' },
      notificationUrl: `${o.callbackBase}/v1/webhooks/paymob`,
      redirectionUrl: `${o.callbackBase}/health`,
      expirationSeconds: 1_800,
    });
    pass('checkout created', Boolean(i.checkoutUrl && i.providerOrderId), `Paymob order ${i.providerOrderId}`);
    o.log(`\nOpen this page and pay 5.00 EGP with a Paymob TEST card (never a real card):\n${i.checkoutUrl}\n`);
    const until = Date.now() + o.waitMs;
    let tx: ProviderTransaction | null = null;
    while (Date.now() < until && (!tx || tx.pending)) {
      tx = await g.getTransactionByOrder(i.providerOrderId);
      if (!tx || tx.pending) await new Promise((r) => setTimeout(r, o.pollMs));
    }
    if (!pass('payment finished', Boolean(tx && !tx.pending), tx ? (tx.success ? 'paid' : `declined: ${tx.message ?? 'no reason given'}`) : 'nobody paid in time')) return finish(target, checks);
    const again = await g.getTransaction(tx!.id);
    pass('independent inquiry agrees (amount, currency, order)', again.amountPiasters === amountPiasters && again.currency === 'EGP' && again.providerOrderId === i.providerOrderId && again.success === tx!.success, `${again.amountPiasters / 100} ${again.currency}`);
    pass('Paymob marks it as a test payment', again.isLive !== true, `is_live ${String(again.isLive)}`);
    if (o.refund && again.success) {
      const r = await g.refund(again.id, amountPiasters);
      pass('refund accepted', r.success, r.message ?? r.reference ?? '');
      const after = await g.getTransaction(again.id);
      pass('inquiry shows the refund', after.isRefunded || after.refundedPiasters === amountPiasters, `${after.refundedPiasters / 100} EGP refunded`);
    }
  } catch (e) {
    pass('Paymob request', false, errorText(e));
  }
  return finish(target, checks);
}

async function main(): Promise<number> {
  const args = process.argv.slice(2).filter((a) => a !== '--');
  const arg = (n: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : undefined);
  const env = loadEnv();
  if (env.DEPLOYMENT_ENVIRONMENT === 'production') {
    console.error('Refused: live checks run on development or staging only.');
    return 64;
  }
  let report: LiveReport;
  if (args[0] === 'ai') {
    const code = (arg('provider') ?? '').toUpperCase() as AiProviderCode;
    const model = arg('model');
    if (!AI_PROVIDER_CODES.includes(code) || code === 'SIMULATED' || !model) {
      console.error('usage: live:verify ai --provider <CODE> --model <id> [--voice-model <id>]');
      return 64;
    }
    const voiceModel = arg('voice-model');
    report = await verifyAi(createAiProviders(env)[code], model, voiceModel ? { provider: createRealtimeProviders(env)[code], model: voiceModel } : undefined);
  } else if (args[0] === 'paymob') {
    report = await verifyPaymob(createPaymentGateway(env), { refund: args.includes('--refund'), callbackBase: env.API_PUBLIC_URL, waitMs: 600_000, pollMs: 5_000, log: console.log });
  } else {
    console.error('usage: live:verify ai … | paymob [--refund]');
    return 64;
  }
  for (const c of report.checks) console.log(`${c.result === 'PASSED' ? '✓' : c.result === 'FAILED' ? '✗' : '–'} ${c.name} — ${c.detail}`);
  if (report.usage) console.log(`Usage: ${JSON.stringify(report.usage)}`);
  console.log(`${report.target}: ${report.status} (${new Date().toISOString()}, ${env.DEPLOYMENT_ENVIRONMENT ?? 'development'})`);
  return report.status === 'PASSED' ? 0 : report.status === 'FAILED' ? 1 : 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().then(
    (code) => process.exit(code),
    (e: Error) => {
      console.error(`✗ ${e.message}`);
      process.exit(1);
    },
  );

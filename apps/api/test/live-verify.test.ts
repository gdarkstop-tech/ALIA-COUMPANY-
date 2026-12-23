import { describe, expect, it } from 'vitest';
import { AiProviderError, notConfigured, type AiProvider, type AiRequest } from '../src/integrations/ai';
import type { PaymentGateway, ProviderTransaction } from '../src/integrations/payments';
import { verifyAi, verifyPaymob } from '../src/ops/live-verify';

/** These tests prove the tool judges honestly. They are not evidence about any real provider. */
const lab = JSON.stringify({ documentType: 'LAB_REPORT', labName: 'Synthetic Lab', collectedOn: '2026-10-01', results: [{ testName: 'Hemoglobin', value: '13.4', unit: 'g/dL', referenceRange: '12.0 - 15.5', flag: null }, { testName: 'Fasting glucose', value: '118', unit: 'mg/dL', referenceRange: '70 - 99', flag: 'H' }] });
let remembered = '';
const good = (r: AiRequest): string => {
  if (r.jsonSchema) return lab;
  const all = r.messages.map((m) => m.content).join(' ');
  const word = all.match(/BLUE-[0-9A-F]{6}/)?.[0];
  if (word) return (remembered = word);
  if (/Which label/.test(all)) return 'I do not know.';
  return /[ء-ي]/.test(all) ? 'يغطي الجرح ويحافظ على نظافته ويمتص الإفرازات.' : 'It covers a wound and keeps it clean.';
};
const provider = (answer: (r: AiRequest) => string, over: Partial<AiProvider> = {}): AiProvider => ({
  code: 'OPENAI',
  status: 'CONFIGURED',
  healthCheck: async () => ({ ok: true, detail: 'ok', checkedAt: '' }),
  complete: async (r) => ({ outcome: 'ANSWERED', text: answer(r), servedModel: r.model, usage: { inputTokens: 10, outputTokens: 5, cacheReadTokens: 0 } }),
  ...over,
});
const failed = (r: Awaited<ReturnType<typeof verifyAi>>) => r.checks.filter((c) => c.result === 'FAILED').map((c) => c.name);

describe('live:verify ai', () => {
  it('says NOT_CONFIGURED without a key and runs nothing', async () => {
    expect(await verifyAi(notConfigured('OPENAI'), 'm')).toEqual({ target: 'OPENAI m', status: 'NOT_CONFIGURED', checks: [] });
  });

  it('passes a provider that behaves, with usage added up and voice reported as skipped', async () => {
    const r = await verifyAi(provider(good), 'm');
    expect(failed(r)).toEqual([]);
    expect(r).toMatchObject({ status: 'PASSED', usage: { inputTokens: 50, outputTokens: 25 } });
    expect(r.checks.find((c) => c.name === 'voice service')?.result).toBe('SKIPPED');
  });

  it('fails a wrong language, a leak between people, a misread result and missing usage', async () => {
    expect(failed(await verifyAi(provider((q) => (/[ء-ي]/.test(q.messages.at(-1)!.content) ? 'It covers a wound and keeps it clean.' : good(q))), 'm'))).toEqual(['Arabic answer']);
    expect(failed(await verifyAi(provider((q) => (/Which label/.test(q.messages.at(-1)!.content) ? good(q) && remembered : good(q))), 'm'))).toEqual(['another person’s conversation knows nothing about it']);
    expect(failed(await verifyAi(provider((q) => (q.jsonSchema ? lab.replace('13.4', '18.4') : good(q))), 'm'))).toEqual(['reads a synthetic lab report exactly']);
    const free = provider(good, { complete: async (q) => ({ outcome: 'ANSWERED', text: good(q), servedModel: 'm', usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0 } }) });
    expect(failed(await verifyAi(free, 'm'))).toEqual(['provider reports token usage (needed for real cost)']);
  });

  it('stops after a refused key instead of paying for more requests', async () => {
    let calls = 0;
    const p = provider(good, { healthCheck: async () => ({ ok: false, detail: 'AUTH', checkedAt: '' }), complete: async () => { calls += 1; throw new AiProviderError('OPENAI', 'AUTH', 'x'); } });
    expect((await verifyAi(p, 'm')).status).toBe('FAILED');
    expect(calls).toBe(0);
  });
});

describe('live:verify paymob', () => {
  const tx = (over: Partial<ProviderTransaction> = {}): ProviderTransaction => ({ id: 't1', providerOrderId: 'o1', merchantOrderId: null, amountPiasters: 500, currency: 'EGP', success: true, pending: false, isAuth: false, isVoided: false, isRefunded: false, refundedPiasters: 0, isSettled: false, isLive: false, message: null, ...over });
  const gateway = (over: Partial<PaymentGateway> = {}): PaymentGateway => {
    let refunded = false;
    return {
      name: 'PAYMOB', status: 'CONFIGURED', mode: 'TEST', reason: null, canInquire: true,
      createIntention: async () => ({ intentionId: 'i', providerOrderId: 'o1', clientSecret: 'cs', checkoutUrl: 'https://pay.test/x' }),
      verifyCallbackHmac: () => false,
      getTransactionByOrder: async () => tx(),
      getTransaction: async () => tx(refunded ? { isRefunded: true, refundedPiasters: 500 } : {}),
      refund: async () => ((refunded = true), { success: true, reference: 'r', message: null }),
      verifyCredentials: async () => undefined,
      ...over,
    };
  };
  const o = { refund: true, callbackBase: 'https://api.staging.test', waitMs: 40, pollMs: 5, log: () => undefined };

  it('follows checkout, inquiry and refund', async () => {
    expect((await verifyPaymob(gateway(), o)).status).toBe('PASSED');
  });
  it('refuses live keys and missing inquiry access', async () => {
    let created = 0;
    const createIntention: PaymentGateway['createIntention'] = async () => { created += 1; throw new Error('must not run'); };
    expect((await verifyPaymob(gateway({ mode: 'LIVE', createIntention }), o)).status).toBe('NOT_CONFIGURED');
    expect((await verifyPaymob(gateway({ canInquire: false, createIntention }), o)).status).toBe('NOT_CONFIGURED');
    expect(created).toBe(0);
  });
  it('never calls an unpaid checkout or a different amount a success', async () => {
    expect((await verifyPaymob(gateway({ getTransactionByOrder: async () => null }), o)).status).toBe('FAILED');
    expect((await verifyPaymob(gateway({ getTransaction: async () => tx({ amountPiasters: 1 }) }), o)).status).toBe('FAILED');
  });
});

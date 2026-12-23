import { describe, expect, it, vi } from 'vitest';
import { ApiError, createApiClient } from '../src/index';

/** A server that accepts the connection and then says nothing, until the caller gives up. */
const stalled = ((_url: string, init?: RequestInit) =>
  new Promise((_resolve, reject) => init!.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))) as unknown as typeof fetch;
const client = (fetchImpl: typeof fetch) => createApiClient({ baseUrl: 'http://api.test', fetchImpl, timeouts: { read: 30, write: 30 } });
const failure = async (p: Promise<unknown>) => {
  const e = await p.then(() => null, (x: unknown) => x);
  expect(e).toBeInstanceOf(ApiError);
  return e as ApiError;
};

describe('slow and interrupted connections', () => {
  it('a read that gets no answer ends as TIMEOUT', async () => {
    const e = await failure(client(stalled).system.status());
    expect([e.code, e.isNetwork]).toEqual(['TIMEOUT', true]);
  });

  it('a write that gets no answer is OUTCOME_UNKNOWN, never reported as failed', async () => {
    expect((await failure(client(stalled).request('POST', '/v1/x', {}))).code).toBe('OUTCOME_UNKNOWN');
  });

  it('a response that stops halfway also times out', async () => {
    const half = (async (_url: string, init?: RequestInit) =>
      new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(new TextEncoder().encode('{"demo'));
            init!.signal!.addEventListener('abort', () => c.error(new DOMException('aborted', 'AbortError')));
          },
        }),
      )) as unknown as typeof fetch;
    expect((await failure(client(half).system.status())).code).toBe('TIMEOUT');
  });

  it('a dropped connection: reads failed, writes are unknown unless the device was offline; nothing is repeated', async () => {
    const dropped = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    const fetchImpl = dropped as unknown as typeof fetch;
    expect((await failure(client(fetchImpl).request('GET', '/v1/x'))).code).toBe('NETWORK_ERROR');
    expect((await failure(client(fetchImpl).request('POST', '/v1/x', {}))).code).toBe('OUTCOME_UNKNOWN');
    const offline = createApiClient({ baseUrl: 'http://api.test', fetchImpl, isOnline: () => false });
    expect((await failure(offline.request('POST', '/v1/x', {}))).code).toBe('NETWORK_ERROR');
    expect(dropped).toHaveBeenCalledTimes(3);
  });

  it('a normal answer is returned and server errors keep their code', async () => {
    const ok = (async () => new Response('{"ok":true}')) as unknown as typeof fetch;
    await expect(client(ok).request('GET', '/v1/x')).resolves.toEqual({ ok: true });
    const refused = (async () => new Response('{"error":{"code":"SLOT_TAKEN","message":"m"}}', { status: 409 })) as unknown as typeof fetch;
    expect((await failure(client(refused).request('POST', '/v1/x', {}))).code).toBe('SLOT_TAKEN');
  });
});

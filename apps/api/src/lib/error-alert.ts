import type { Env } from '../config/env';

const WINDOW_MS = 5 * 60_000;
const last = new Map<string, number>();

/**
 * Tells the operators about an unexpected server error (HTTP 500). Sends only the error code, the
 * route pattern (never the real URL) and the request id to look up in the logs — no message, body,
 * user or health data. One alert per code and route every five minutes; failures are only logged.
 */
export function alertUnexpected(env: Pick<Env, 'ERROR_ALERT_WEBHOOK_URL' | 'DEPLOYMENT_ENVIRONMENT' | 'NODE_ENV'>, e: { code: string; route: string; requestId: string }, log: { warn: (o: object, m: string) => void }): void {
  if (!env.ERROR_ALERT_WEBHOOK_URL) return;
  const code = e.code.replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 60) || 'ERROR';
  const key = `${code}|${e.route}`;
  const now = Date.now();
  if (now - (last.get(key) ?? 0) < WINDOW_MS) return;
  if (last.size > 500) last.clear();
  last.set(key, now);
  const environment = env.DEPLOYMENT_ENVIRONMENT ?? env.NODE_ENV;
  void fetch(env.ERROR_ALERT_WEBHOOK_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: `[${environment}] API error ${code} at ${e.route} (request ${e.requestId})`, service: 'api', environment, code, route: e.route, requestId: e.requestId }),
    signal: AbortSignal.timeout(5_000),
  }).catch((err: unknown) => log.warn({ cause: (err as Error).name }, 'error alert not delivered'));
}

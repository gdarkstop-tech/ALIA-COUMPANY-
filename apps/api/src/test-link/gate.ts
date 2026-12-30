import { timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';

/**
 * The temporary test link (ADR 0026, "Hosting without a server"): one Node.js process on shared
 * hosting answers for the private link, the website and the API. This is the same gate as
 * infra/staging/Caddyfile: opening /go/<token> once lets a browser in for 30 days; everybody else
 * gets an empty 404, for every address, the API included.
 */
export const LINK_COOKIE = '__Host-dmw_link';
/** Set only by the owner's own link. Without it the console's addresses look like any unknown page of the app. */
export const CONSOLE_COOKIE = '__Host-dmw_console';
export const CONSOLE_PATH = '/console';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
};

const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

function hasCookie(header: string | undefined, name: string, token: string): boolean {
  return (header ?? '').split(';').some((pair) => {
    const at = pair.indexOf('=');
    return at > 0 && pair.slice(0, at).trim() === name && same(pair.slice(at + 1).trim(), token);
  });
}

/**
 * The hosting proxy appends the address it saw to whatever X-Forwarded-For the client sent, so only the
 * last entry is true. The header is reduced to it: rate limits and the audit log never read a forged one.
 */
function keepProxyAddressOnly(req: IncomingMessage) {
  const last = String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1)!.trim();
  if (last) req.headers['x-forwarded-for'] = last;
  else delete req.headers['x-forwarded-for'];
  delete req.headers['x-real-ip'];
  delete req.headers.forwarded;
}

export type TestLinkOptions = {
  token: string;
  /** The exported website (`expo export --platform web`). */
  siteDir: string;
  api: (req: IncomingMessage, res: ServerResponse) => void;
  /** The admin console (Next.js, base path /console), opened by a second link that only the owner has. */
  console?: { token: string; dir: string; handle: (req: IncomingMessage, res: ServerResponse) => void };
};

const TOKEN = /^[0-9a-f]{24,}$/;

export function createTestLinkHandler({ token, siteDir, api, console: admin }: TestLinkOptions) {
  if (!TOKEN.test(token) || (admin && !TOKEN.test(admin.token))) throw new Error('A link token must be at least 96 random bits, in hexadecimal');
  if (admin && same(admin.token, token)) throw new Error('The console needs a link of its own');
  const cookie = (name: string, value: string) => `${name}=${value}; Path=/; Max-Age=2592000; Secure; HttpOnly; SameSite=Lax`;

  const sendFile = async (req: IncomingMessage, res: ServerResponse, path: string, cache: string): Promise<boolean> => {
    const zipped = /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? '')) && (await stat(`${path}.gz`).catch(() => null))?.isFile();
    const info = zipped ? await stat(`${path}.gz`) : await stat(path).catch(() => null);
    if (!info?.isFile()) return false;
    res.setHeader('content-type', TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream');
    // `private`: a shared cache (the hosting's CDN) must never answer for the gate.
    res.setHeader('cache-control', `private, ${cache}`);
    res.setHeader('vary', 'accept-encoding, cookie');
    res.setHeader('content-length', info.size);
    if (zipped) res.setHeader('content-encoding', 'gzip');
    if (req.method === 'HEAD') res.end();
    else createReadStream(zipped ? `${path}.gz` : path).on('error', () => res.destroy()).pipe(res);
    return true;
  };

  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    keepProxyAddressOnly(req);
    res.setHeader('x-robots-tag', 'noindex, nofollow');
    res.setHeader('referrer-policy', 'no-referrer');
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('strict-transport-security', 'max-age=31536000');
    res.setHeader('cache-control', 'private, no-store');
    const end = (status: number) => {
      res.statusCode = status;
      res.end();
    };

    const path = (req.url ?? '/').split('?')[0]!;
    if (path.startsWith('/go/')) {
      const given = path.slice(4).replace(/\/$/, '');
      const owner = admin !== undefined && same(given, admin.token);
      if (owner || same(given, token)) {
        res.setHeader('set-cookie', owner ? [cookie(LINK_COOKIE, token), cookie(CONSOLE_COOKIE, admin.token)] : cookie(LINK_COOKIE, token));
        res.setHeader('location', owner ? CONSOLE_PATH : '/');
        return end(302);
      }
    }
    if (!hasCookie(req.headers.cookie, LINK_COOKIE, token)) return end(404);
    if (path.startsWith('/v1/') || path.startsWith('/api/auth/')) return api(req, res);
    if (req.method !== 'GET' && req.method !== 'HEAD') return end(405);

    let file: string;
    try {
      file = normalize(decodeURIComponent(path));
    } catch {
      return end(400);
    }
    if (file.includes('\0') || !file.startsWith(sep)) return end(400);
    if (admin && (file === CONSOLE_PATH || file.startsWith(`${CONSOLE_PATH}/`)) && hasCookie(req.headers.cookie, CONSOLE_COOKIE, admin.token)) {
      const statics = `${CONSOLE_PATH}/_next/static/`;
      if (file.startsWith(statics)) {
        if (!(await sendFile(req, res, join(admin.dir, '.next/static', file.slice(statics.length)), 'max-age=31536000, immutable'))) end(404);
        return;
      }
      // Next.js marks its pages as cacheable by everybody; behind the gate nothing may be.
      const set = res.setHeader.bind(res);
      res.setHeader = (name, value) => (name.toLowerCase() === 'cache-control' ? res : set(name, value));
      return admin.handle(req, res);
    }
    // Hashed file names never change; every other address that is not a file is a screen of the app.
    const hashed = file.startsWith('/_expo/') || file.startsWith('/assets/');
    if (file !== sep && (await sendFile(req, res, join(siteDir, file), hashed ? 'max-age=31536000, immutable' : 'no-cache'))) return;
    if (hashed || !(await sendFile(req, res, join(siteDir, 'index.html'), 'no-cache'))) end(404);
  };
}

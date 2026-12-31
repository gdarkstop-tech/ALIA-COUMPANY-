import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { createServer, request, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadEnv } from '../src/config/env';
import { CONSOLE_COOKIE, createTestLinkHandler, LINK_COOKIE } from '../src/test-link/gate';
import { createTestServer } from './helpers';

const TOKEN = 'ab12'.repeat(6);
const COOKIE = `${LINK_COOKIE}=${TOKEN}`;
const CONSOLE_TOKEN = 'cd34'.repeat(6);
const OWNER = `${COOKIE}; ${CONSOLE_COOKIE}=${CONSOLE_TOKEN}`;
let root: string;
let server: Server;
const seen: { url?: string; headers: IncomingHttpHeaders }[] = [];

/** `path` is sent exactly as written (fetch would tidy up `..` first). */
function ask(path: string, headers: Record<string, string> = {}, method = 'GET') {
  return new Promise<{ status: number; headers: IncomingHttpHeaders; body: Buffer }>((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port: (server.address() as AddressInfo).port, path, method, headers }, (res) => {
      const parts: Buffer[] = [];
      res.on('data', (d: Buffer) => parts.push(d)).on('end', () => resolve({ status: res.statusCode!, headers: res.headers, body: Buffer.concat(parts) }));
    });
    req.on('error', reject).end();
  });
}

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'dmw-link-'));
  const site = join(root, 'site');
  await mkdir(join(site, '_expo'), { recursive: true });
  await mkdir(join(root, 'console/.next/static'), { recursive: true });
  await writeFile(join(root, 'console/.next/static/a.js'), 'console()');
  await writeFile(join(root, 'private.txt'), 'outside the website');
  await writeFile(join(site, 'index.html'), '<p>app</p>');
  await writeFile(join(site, '_expo/entry-1.js'), 'run()');
  await writeFile(join(site, '_expo/entry-1.js.gz'), gzipSync('run()'));
  server = createServer(
    createTestLinkHandler({
      token: TOKEN,
      siteDir: site,
      api: (req, res) => {
        seen.push({ url: req.url, headers: { ...req.headers } });
        if (req.url === '/api/auth/sign-in/email') res.writeHead(200, { 'set-cookie': ['__Secure-ghayarly.session_token=s1; Max-Age=60; Path=/; HttpOnly; Secure; SameSite=Lax', 'plain=2'] });
        if (req.url === '/api/auth/sign-out') res.setHeader('set-cookie', '__Secure-ghayarly.session_token=; Max-Age=0; Path=/');
        res.end('api');
      },
      console: {
        token: CONSOLE_TOKEN,
        dir: join(root, 'console'),
        handle: (_req, res) => {
          res.setHeader('Cache-Control', 's-maxage=31536000');
          res.end('console');
        },
      },
    }),
  );
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  await rm(root, { recursive: true, force: true });
});

describe('temporary test link', () => {
  it('answers an empty 404 to everybody without the link, for pages, files and the API', async () => {
    const wrong = [{}, { cookie: `${LINK_COOKIE}=${'0'.repeat(24)}` }, { cookie: `${LINK_COOKIE}=` }, { cookie: `x${LINK_COOKIE}=${TOKEN}` }, { cookie: `other=${TOKEN}` }];
    for (const path of ['/', '/index.html', '/_expo/entry-1.js', '/v1/system/status', '/api/auth/get-session', '/go/', `/go/${'0'.repeat(24)}`, `/go/${TOKEN}x`, `/go/${TOKEN}/more`]) {
      for (const headers of wrong) {
        const res = await ask(path, headers as Record<string, string>);
        expect([path, res.status, res.body.length, res.headers['set-cookie']]).toEqual([path, 404, 0, undefined]);
        expect(res.headers['x-robots-tag']).toBe('noindex, nofollow');
        expect(res.headers['cache-control']).toBe('private, no-store');
      }
    }
    expect(seen).toHaveLength(0);
  });

  it('lets a browser in once the link is opened, with a cookie scripts cannot read', async () => {
    const res = await ask(`/go/${TOKEN}`);
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/');
    expect(res.headers['set-cookie']).toEqual([`${COOKIE}; Path=/; Max-Age=2592000; Secure; HttpOnly; SameSite=Lax`]);
    const page = await ask('/', { cookie: `a=1; ${COOKIE}; b=2` });
    expect([page.status, page.body.toString()]).toEqual([200, '<p>app</p>']);
    // A screen of the app, not a file.
    expect((await ask('/sign-up?x=1', { cookie: COOKIE })).body.toString()).toBe('<p>app</p>');
  });

  it('serves files so that only the visitor’s own browser may keep them', async () => {
    const plain = await ask('/_expo/entry-1.js', { cookie: COOKIE });
    expect(plain.body.toString()).toBe('run()');
    expect(plain.headers['cache-control']).toBe('private, max-age=31536000, immutable');
    const zipped = await ask('/_expo/entry-1.js', { cookie: COOKIE, 'accept-encoding': 'gzip, br' });
    expect(zipped.headers['content-encoding']).toBe('gzip');
    expect(gunzipSync(zipped.body).toString()).toBe('run()');
    expect((await ask('/_expo/missing.js', { cookie: COOKIE })).status).toBe(404);
    expect((await ask('/', { cookie: COOKIE }, 'POST')).status).toBe(405);
  });

  it('never leaves the website folder', async () => {
    for (const path of ['/../private.txt', '/%2e%2e/private.txt', '/_expo/../../private.txt', '/..%2fprivate.txt', '/_expo/%2e%2e%2f%2e%2e%2fprivate.txt']) {
      expect((await ask(path, { cookie: COOKIE })).body.toString(), path).not.toContain('outside');
    }
    expect((await ask('/%00', { cookie: COOKIE })).status).toBe(400);
    expect((await ask('/%zz', { cookie: COOKIE })).status).toBe(400);
  });

  it('passes only the address the hosting saw to the API, never one the visitor claims', async () => {
    seen.length = 0;
    const res = await ask('/v1/me?a=1', { cookie: COOKIE, 'x-forwarded-for': '6.6.6.6, 6.6.6.6,203.0.113.9', 'x-real-ip': '6.6.6.6', forwarded: 'for=6.6.6.6' });
    expect(res.body.toString()).toBe('api');
    expect(seen[0]!.url).toBe('/v1/me?a=1');
    expect(seen[0]!.headers['x-forwarded-for']).toBe('203.0.113.9');
    expect(seen[0]!.headers['x-real-ip']).toBeUndefined();
    expect(seen[0]!.headers.forwarded).toBeUndefined();
  });

  it('opens the console only with the owner’s own link, and never lets a shared cache keep it', async () => {
    // A tester with the ordinary link sees what any unknown address of the app shows.
    for (const cookie of [COOKIE, `${COOKIE}; ${CONSOLE_COOKIE}=${TOKEN}`, `${COOKIE}; ${CONSOLE_COOKIE}=`]) {
      for (const path of ['/console', '/console/users', '/console/_next/static/a.js']) expect((await ask(path, { cookie })).body.toString(), path).toBe('<p>app</p>');
    }
    // The console cookie alone opens nothing.
    expect((await ask('/console', { cookie: `${CONSOLE_COOKIE}=${CONSOLE_TOKEN}` })).status).toBe(404);

    const opened = await ask(`/go/${CONSOLE_TOKEN}`);
    expect([opened.status, opened.headers.location]).toEqual([302, '/console']);
    expect(opened.headers['set-cookie']!.map((c) => c.split(';')[0])).toEqual(OWNER.split('; '));
    expect(opened.headers['set-cookie']!.every((c) => c.includes('Secure; HttpOnly; SameSite=Lax'))).toBe(true);

    const page = await ask('/console/users', { cookie: OWNER });
    expect([page.body.toString(), page.headers['cache-control']]).toEqual(['console', 'private, no-store']);
    const script = await ask('/console/_next/static/a.js', { cookie: OWNER });
    expect([script.body.toString(), script.headers['cache-control']]).toEqual(['console()', 'private, max-age=31536000, immutable']);
    expect((await ask('/console/_next/static/../../../private.txt', { cookie: OWNER })).body.toString()).not.toContain('outside');
    expect((await ask('/console/_next/static/none.js', { cookie: OWNER })).status).toBe(404);
    expect((await ask('/', { cookie: OWNER })).body.toString()).toBe('<p>app</p>');
    expect((await ask('/consoles', { cookie: OWNER })).body.toString()).toBe('<p>app</p>');
  });

  it('keeps the login of the console apart from the login of the app', async () => {
    seen.length = 0;
    const post = (path: string, cookie: string) => ask(path, { cookie }, 'POST');
    // In the app nothing changes.
    expect((await post('/api/auth/sign-in/email', OWNER)).headers['set-cookie']![0]).toMatch(/^__Secure-ghayarly\.session_token=s1; .*Path=\/;/);
    // The console's login has its own names and never leaves the console.
    const signedIn = await post('/console/api/auth/sign-in/email', OWNER);
    expect(signedIn.body.toString()).toBe('api');
    expect(signedIn.headers['set-cookie']).toEqual(['__Secure-console.ghayarly.session_token=s1; Max-Age=60; HttpOnly; Secure; SameSite=Lax; Path=/console', 'console.plain=2; Path=/console']);
    expect((await post('/console/api/auth/sign-out', OWNER)).headers['set-cookie']).toEqual(['__Secure-console.ghayarly.session_token=; Max-Age=0; Path=/console']);

    // A patient in the app and the owner in the console, in one browser: each request carries only its own login.
    const both = `${OWNER}; __Secure-ghayarly.session_token=patient; __Secure-console.ghayarly.session_token=owner; console.plain=2`;
    seen.length = 0;
    await ask('/v1/me', { cookie: both });
    await ask('/console/v1/me?a=1', { cookie: both });
    await ask('/console/v1/me', { cookie: `${OWNER}; __Secure-ghayarly.session_token=patient` });
    expect(seen.map((r) => r.url)).toEqual(['/v1/me', '/v1/me?a=1', '/v1/me']);
    expect(seen[0]!.headers.cookie).toContain('__Secure-ghayarly.session_token=patient');
    expect(seen[1]!.headers.cookie).toBe('__Secure-ghayarly.session_token=owner; plain=2');
    expect(seen[2]!.headers.cookie).toBeUndefined();

    // Without the owner's link the API does not answer there at all.
    seen.length = 0;
    expect((await ask('/console/v1/me', { cookie: COOKIE })).body.toString()).toBe('<p>app</p>');
    expect((await post('/console/api/auth/sign-in/email', COOKIE)).status).toBe(405);
    expect((await ask('/console/v1/me')).status).toBe(404);
    expect(seen).toHaveLength(0);
  });

  it('refuses a guessable token', () => {
    for (const token of ['', 'short', 'z'.repeat(30)]) expect(() => createTestLinkHandler({ token, siteDir: '/', api: () => undefined })).toThrow(/96 random bits/);
    const open = (token: string) => () => createTestLinkHandler({ token: TOKEN, siteDir: '/', api: () => undefined, console: { token, dir: '/', handle: () => undefined } });
    expect(open('short')).toThrow(/96 random bits/);
    expect(open(TOKEN)).toThrow(/link of its own/);
  });
});

describe('settings for one process and a sleeping database', () => {
  const prod = { ...process.env, NODE_ENV: 'production', DEMO_MODE: 'false', DEV_TOOLS_ENABLED: 'false', MFA_ENFORCEMENT: 'required', AUTH_REQUIRE_EMAIL_VERIFICATION: 'true', DATABASE_URL_OWNER: '', BETTER_AUTH_SECRET: 'prod-like-secret-0123456789abcdefghijklmnopqrstuvwxyz', REDIS_URL: '', MEDIA_LINK_SECRET: 'prod-like-media-secret-0123456789abcdef' };

  it('are accepted on staging and refused in production', () => {
    expect(() => loadEnv({ ...prod, DEPLOYMENT_ENVIRONMENT: 'staging' })).toThrow(/REDIS_URL is required/);
    expect(loadEnv({ ...prod, DEPLOYMENT_ENVIRONMENT: 'staging', SINGLE_INSTANCE: 'true', BACKGROUND_IDLE_MINUTES: '10' }).SINGLE_INSTANCE).toBe(true);
    expect(() => loadEnv({ ...prod, DEPLOYMENT_ENVIRONMENT: 'production', SINGLE_INSTANCE: 'true' })).toThrow(/SINGLE_INSTANCE is for staging only/);
    expect(() => loadEnv({ ...prod, DEPLOYMENT_ENVIRONMENT: 'production', REDIS_URL: 'redis://r:6379', BACKGROUND_IDLE_MINUTES: '10' })).toThrow(/BACKGROUND_IDLE_MINUTES is for staging only/);
  });

  it('rest background jobs only after the quiet time, and a visit wakes them', async () => {
    const app: FastifyInstance = await createTestServer({ BACKGROUND_IDLE_MINUTES: '10' });
    const always: FastifyInstance = await createTestServer();
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now');
    try {
      clock.mockReturnValue(now + 9 * 60_000);
      expect(app.backgroundResting()).toBe(false);
      clock.mockReturnValue(now + 11 * 60_000);
      expect(app.backgroundResting()).toBe(true);
      expect(always.backgroundResting()).toBe(false);
      await app.inject('/health');
      expect(app.backgroundResting()).toBe(false);
    } finally {
      clock.mockRestore();
      await app.close();
      await always.close();
    }
  });

  it('survives the database closing idle connections', async () => {
    const app = await createTestServer();
    try {
      const { appPool } = app.services.pools;
      const idle = await appPool.connect();
      const { rows } = await idle.query<{ pid: number }>('select pg_backend_pid() as pid');
      const busy = await appPool.connect();
      idle.release();
      // A role may end its own sessions. Without the pool's listener this would end the process.
      await busy.query('select pg_terminate_backend($1)', [rows[0]!.pid]);
      busy.release();
      await new Promise((r) => setTimeout(r, 100));
      expect((await app.inject('/ready')).statusCode).toBe(200);
    } finally {
      await app.close();
    }
  });
});

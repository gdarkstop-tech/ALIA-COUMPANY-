/**
 * ADR 0026 — one platform owner. ADMIN is set on the server only (`owner:set`); nothing that runs
 * through the API's database role can give it, move it or remove it, and the staging demo data
 * contains no administrator anybody could sign in as.
 */
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dropAll, runMigrations } from '../src/db/migrate';
import { DEMO_ACCOUNTS, seed } from '../src/db/seed';
import { setOwner } from '../src/ops/set-owner';
import { clientFor, createTestServer, grantRole, ownerPool, signIn, signUp, type Client } from './helpers';

let app: FastifyInstance;
let owner: pg.Pool;
let appRole: pg.Pool;

const ready = (id: string) => owner.query('update auth."user" set "emailVerified" = true, "twoFactorEnabled" = true where id = $1', [id]);
const activeAdmins = async () => (await owner.query<{ user_id: string }>("select user_id from app.user_roles where role = 'ADMIN' and revoked_at is null")).rows.map((r) => r.user_id);

/** Runs a statement exactly as the API would for this signed-in person. */
async function as(userId: string, sql: string, params: unknown[]) {
  const c = await appRole.connect();
  try {
    await c.query('begin');
    await c.query("select set_config('app.user_id', $1, true)", [userId]);
    return await c.query(sql, params);
  } finally {
    await c.query('rollback');
    c.release();
  }
}

beforeAll(async () => {
  app = await createTestServer();
  owner = ownerPool();
  appRole = new pg.Pool({ connectionString: process.env.DATABASE_URL_APP });
});
afterAll(async () => {
  await owner.end();
  await appRole.end();
  await app.close();
  // The demo data below would show up in other files' directory and catalogue tests: start them clean.
  await dropAll(process.env.DATABASE_URL_OWNER!);
  await runMigrations(process.env.DATABASE_URL_OWNER!, () => undefined);
});

describe('one owner', () => {
  it('even the administrator cannot add, remove or restore an administrator through the API role', async () => {
    const admin = await signUp(app);
    const other = await signUp(app);
    await grantRole(admin.userId, 'ADMIN');
    // The same session may appoint ordinary staff, so the refusals below are about ADMIN itself.
    expect((await as(admin.userId, "insert into app.user_roles (user_id, role, granted_by_user_id) values ($1, 'SUPPORT', $2)", [other.userId, admin.userId])).rowCount).toBe(1);
    await expect(as(admin.userId, "insert into app.user_roles (user_id, role, granted_by_user_id) values ($1, 'ADMIN', $2)", [other.userId, admin.userId])).rejects.toThrow(/row-level security/);
    expect((await as(admin.userId, "update app.user_roles set revoked_at = now() where role = 'ADMIN'", [])).rowCount).toBe(0);
    expect((await other.req({ method: 'POST', url: '/v1/me/roles', body: { role: 'ADMIN' } })).status).toBe(400);
    expect(await activeAdmins()).toEqual([admin.userId]);
  });

  it('the database refuses a second owner whoever asks', async () => {
    const second = await signUp(app);
    expect(await activeAdmins()).toHaveLength(1);
    await expect(owner.query("insert into app.user_roles (user_id, role) values ($1, 'ADMIN')", [second.userId])).rejects.toThrow(/user_roles_one_owner/);
  });
});

describe('owner:set', () => {
  it('needs an existing account with a verified e-mail and two-step verification', async () => {
    const before = await activeAdmins();
    const c = await signUp(app, { role: 'PATIENT' });
    await expect(setOwner(owner, 'nobody.here@example.test')).rejects.toThrow(/No account uses this e-mail/);
    await expect(setOwner(owner, c.email)).rejects.toThrow(/not verified/);
    await owner.query('update auth."user" set "emailVerified" = true where id = $1', [c.userId]);
    await expect(setOwner(owner, c.email)).rejects.toThrow(/Two-step verification is off/);
    await ready(c.userId);
    expect((await owner.query("update app.user_profiles set account_kind = 'REVIEW' where user_id = $1", [c.userId])).rowCount).toBe(1);
    await expect(setOwner(owner, c.email)).rejects.toThrow(/cannot be the owner/);
    expect(await activeAdmins()).toEqual(before);
  });

  it('where no mail exists, the operator may confirm the address, never the second step', async () => {
    const c = await signUp(app);
    const before = await activeAdmins();
    await expect(setOwner(owner, c.email, { addressConfirmed: true })).rejects.toThrow(/Two-step verification is off/);
    expect(await activeAdmins()).toEqual(before);
    await owner.query('update auth."user" set "twoFactorEnabled" = true where id = $1', [c.userId]);
    await setOwner(owner, c.email, { addressConfirmed: true });
    expect(await activeAdmins()).toEqual([c.userId]);
    const log = await owner.query("select metadata ->> 'addressConfirmedBy' as by from app.audit_log where action = 'platform.owner.set' and entity_id = $1", [c.userId]);
    expect(log.rows).toEqual([{ by: 'operator' }]);
  });

  it('moves the role, signs both people out and records it', async () => {
    const adminWorks = async (c: Client) => (await c.req({ method: 'GET', url: '/v1/admin/users' })).status;
    const first = await signUp(app);
    await ready(first.userId);
    await setOwner(owner, first.email);
    const second = await signUp(app);
    await ready(second.userId);
    expect(await adminWorks(second)).toBe(403);
    expect(await setOwner(owner, second.email.toUpperCase())).toEqual({ userId: second.userId, replaced: 1 });
    expect(await activeAdmins()).toEqual([second.userId]);
    expect(await adminWorks(second)).toBe(401); // signed out: the next sign-in needs the second step
    expect(await adminWorks(first)).toBe(401);
    const log = await owner.query("select metadata from app.audit_log where action = 'platform.owner.set' and entity_id = $1", [second.userId]);
    expect(log.rows).toEqual([{ metadata: { replacedUserIds: [first.userId], via: 'server' } }]);
    // Again for the same person, and back to the first one: both work.
    expect((await setOwner(owner, second.email)).replaced).toBe(0);
    expect((await setOwner(owner, first.email)).userId).toBe(first.userId);
    expect(await activeAdmins()).toEqual([first.userId]);
  });
});

describe('staging demo data', () => {
  it("has no usable administrator, and the testers' password opens no staff account", async () => {
    const before = { ...process.env };
    const testers = 'testers-password-0123456789';
    const staff = 'staff-password-0123456789';
    Object.assign(process.env, {
      NODE_ENV: 'production', DEPLOYMENT_ENVIRONMENT: 'staging', DEMO_MODE: 'true', DEV_TOOLS_ENABLED: 'false', MFA_ENFORCEMENT: 'required',
      BETTER_AUTH_SECRET: 'prod-like-secret-0123456789abcdefghijklmnopqrstuvwxyz', REDIS_URL: 'redis://redis.internal:6379', MEDIA_LINK_SECRET: 'prod-like-media-secret-0123456789abcdef',
      DEMO_ACCOUNT_PASSWORD: testers, DEMO_STAFF_PASSWORD: testers,
    });
    const admins = await activeAdmins();
    try {
      await expect(seed(() => undefined)).rejects.toThrow(/must differ/);
      process.env.DEMO_STAFF_PASSWORD = staff;
      await seed(() => undefined);
    } finally {
      for (const k of Object.keys(process.env)) if (!(k in before)) delete process.env[k];
      Object.assign(process.env, before);
    }
    expect(await activeAdmins()).toEqual(admins);
    const status = async (email: string, password: string) => (await signIn(app, email, password)).status;
    expect(await status(DEMO_ACCOUNTS.patient.email, testers)).toBe(200);
    expect(await status(DEMO_ACCOUNTS.admin.email, testers)).toBe(401);
    expect(await status(DEMO_ACCOUNTS.admin.email, staff)).toBe(401);
    expect(await status(DEMO_ACCOUNTS.reviewer.email, testers)).toBe(401);
    const reviewer = await signIn(app, DEMO_ACCOUNTS.reviewer.email, staff);
    expect(reviewer.status).toBe(200);
    expect((await clientFor(app, reviewer.cookie).req({ method: 'GET', url: '/v1/admin/integrations' })).status).toBe(403);
  });
});

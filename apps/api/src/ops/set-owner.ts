/**
 * Makes one existing account THE platform owner (role ADMIN) and removes the role from anyone else.
 * Runs on the server only, with the schema-owner connection: no API route can do this (migration 0035).
 *
 *   pnpm --filter @ghayarly/api owner:set owner@example.com
 *
 * The account must be an ordinary one with a verified e-mail and two-step verification already on,
 * so nobody who only knows a password can become or replace the owner.
 *
 * `--address-confirmed` (staging only): on a deployment without mail no address can ever be verified by itself. The operator
 * confirms it instead, after the person asked for the account directly. Two-step verification stays required.
 */
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { resolveFileSecrets } from '../config/env';

export async function setOwner(pool: pg.Pool, email: string, { addressConfirmed = false } = {}): Promise<{ userId: string; replaced: number }> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('platform_owner', 0))");
    const { rows } = await client.query<{ id: string; verified: boolean; mfa: boolean; kind: string | null; demo: boolean | null; status: string }>(
      `select u.id, u."emailVerified" as verified, coalesce(u."twoFactorEnabled", false) as mfa, p.account_kind::text as kind, p.is_demo as demo,
              app.account_status_of(u.id)::text as status
         from auth."user" u left join app.user_profiles p on p.user_id = u.id where lower(u.email) = lower($1)`,
      [email.trim()],
    );
    const user = rows[0];
    if (!user) throw new Error('No account uses this e-mail address. Create it in the app first.');
    if (!user.verified && !addressConfirmed) throw new Error('This e-mail address is not verified yet. Open the verification link first.');
    if (!user.mfa) throw new Error('Two-step verification is off. Turn it on in the app: Settings > Security, then run this again.');
    if (user.demo || (user.kind !== null && user.kind !== 'STANDARD')) throw new Error('Demo, review and test accounts cannot be the owner.');
    if (user.status !== 'ACTIVE') throw new Error('This account is suspended or blocked.');
    if (!user.verified) await client.query('update auth."user" set "emailVerified" = true, "updatedAt" = now() where id = $1', [user.id]);
    const previous = await client.query<{ user_id: string }>("update app.user_roles set revoked_at = now() where role = 'ADMIN' and revoked_at is null and user_id <> $1 returning user_id", [user.id]);
    await client.query(
      `insert into app.user_roles (user_id, role) values ($1, 'ADMIN')
       on conflict (user_id, role) do update set revoked_at = null, granted_by_user_id = null, granted_at = now() where app.user_roles.revoked_at is not null`,
      [user.id],
    );
    // Everyone involved signs in again: the old owner without the role, the new one with the second step.
    await client.query('delete from auth."session" where "userId" = any($1)', [[user.id, ...previous.rows.map((r) => r.user_id)]]);
    await client.query(
      "insert into app.audit_log (actor_user_id, action, entity_type, entity_id, metadata) values (null, 'platform.owner.set', 'user', $1, $2)",
      [user.id, JSON.stringify({ replacedUserIds: previous.rows.map((r) => r.user_id), via: 'server', ...(user.verified ? {} : { addressConfirmedBy: 'operator' }) })],
    );
    await client.query('COMMIT');
    return { userId: user.id, replaced: previous.rows.length };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const url = resolveFileSecrets(process.env).DATABASE_URL_OWNER;
  const email = process.argv.slice(2).find((a) => !a.startsWith('--'));
  const addressConfirmed = process.argv.includes('--address-confirmed');
  if (addressConfirmed && process.env.DEPLOYMENT_ENVIRONMENT !== 'staging') {
    console.error('--address-confirmed is for DEPLOYMENT_ENVIRONMENT=staging only');
    process.exit(2);
  }
  if (!url || !email) {
    console.error(url ? 'Usage: owner:set <e-mail of an existing account>' : 'DATABASE_URL_OWNER is required');
    process.exit(2);
  }
  const pool = new pg.Pool({ connectionString: url });
  setOwner(pool, email, { addressConfirmed })
    .then((r) => console.log(`✓ This account is now the only owner${r.replaced ? ' (the previous owner lost the role)' : ''}. Sign in again.`))
    .catch((e: Error) => {
      console.error(`✗ ${e.message}`);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}

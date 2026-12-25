# ADR 0026 — Link-only test website and a single owner

- Status: accepted (2026-12-25), decided by the owner. The staging server is **not deployed** yet; a free interim link is live (below).
- Code: `infra/staging/web.Dockerfile`, `web.Caddyfile`, `Caddyfile`, `init-secrets.sh`; migration
  `0035_single_owner.sql`; `apps/api/src/ops/set-owner.ts`; `apps/api/src/db/seed.ts`.
- Tests: `owner.test.ts`, `integrations.test.ts`, `infra/staging/verify.sh`.
- Changes ADR 0025, decisions 2 and 5.

## Context
The owner wants anybody they choose to open the product in a browser and create accounts, without a code or an
invitation. Whoever does not have the link must not find it. Nobody but the owner may be the owner.

## Decision
1. **The website is the Expo app rendered for the browser**, served on `app.<staging domain>`. The product still
   ships as native apps; this is a test channel, not a second product.
2. **The link is the key.** `https://app.<domain>/go/<96 random bits>` sets a 30-day cookie and opens the site.
   Without the cookie every address, the API paths included, answers an empty 404 and `noindex`. The random part is in the
   path because host names are published in certificate logs. The proxy does not log the link. `dmw-server new-link`
   replaces it, and old links and cookies stop working at once.
3. **The link is not a security boundary.** It can be forwarded. Behind it, every rule stays: login, row-level security,
   consent, two-step verification for staff and clinicians, medical safeguards. The console keeps its own gate.
4. **Sign-up is open and e-mail addresses are not confirmed, on staging only.** Test mail never leaves the server, so an
   outside visitor could never open a confirmation link. Production refuses to start with this setting. The sign-up page
   asks for invented details and says accounts may be deleted.
5. **One owner, enforced by the database.** A unique index allows one active `ADMIN`; the API's database role can neither
   give, move nor remove it, not even in the owner's own session. It is set on the server with `dmw-server owner <e-mail>`,
   which requires a confirmed e-mail and two-step verification, signs out both people and writes the audit log.
6. **Demo staff are not for testers.** Before this decision all demo accounts on staging, the administrator included,
   shared one password, so a tester could have signed in as administrator and enrolled the second step first. Now the demo
   administrator has no login and no role there, and the other demo staff have a separate password.

## Interim (2026-12-25)
Until the server is paid for, the owner asked for a free link. One Node.js process on the existing web hosting serves the
gate, the website and the API, with a free PostgreSQL project ([TEST_LINK_HOSTING.md](../operations/TEST_LINK_HOSTING.md)). The gate and rules above are
the same; it has no mail, console or owner. Two settings exist only for it and are refused outside staging: `SINGLE_INSTANCE`
(limits counted in memory, no Redis) and `BACKGROUND_IDLE_MINUTES` (background jobs rest so the free database can sleep).

## Consequences
- Real health information must not be typed into staging. A notice asks for this; nothing can enforce it.
- The API address used by the phone app stays reachable without the link: it shows no pages, and data needs a login.
- Losing the owner account needs server access to recover, by design. There is no second administrator to help.

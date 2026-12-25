# Temporary free test link

**State on 2026-12-25: live, for trying the product only.** Synthetic data. It costs nothing and is not a replacement
for the staging server ([STAGING_DEPLOYMENT.md](STAGING_DEPLOYMENT.md)), which stays the prepared route.

Neither the address nor the link is written in this repository: the owner has the link.

## What runs where

| Part | Where |
|---|---|
| Website, link gate and API | one Node.js process on the owner's existing shared web hosting, on its own new website (`apps/api/src/test-link/`) |
| Database | PostgreSQL 16 on a new free Neon project (US West, near the hosting) |
| Settings and secrets | `dmw-test-link.conf` next to `public_html`, never inside it, readable by the hosting account only |

Whoever opens `https://<address>/go/<96 random bits>` gets a 30-day cookie and the whole product. Everybody else gets an
empty 404 for every address, API included. The rules are the same as on staging ([ADR 0026](../adr/0026-link-only-test-site-and-single-owner.md)).

## What it does not have

- **No e-mail, SMS, payments, photo storage, push or AI**: all report `NOT_CONFIGURED`. A forgotten password cannot be
  reset, and the app says so.
- **No admin console and no owner.** The administrator role needs a confirmed e-mail address and two-step
  verification, so nobody can hold it here. Demo staff accounts have no password.
- **No Redis.** One process counts request limits in memory (`SINGLE_INSTANCE`); sign-in limits are in the database.
- **No backups, no uptime promise.** Free database: about 400 hours of use a month, 1 GB, 5 GB traffic. At a limit it stops until
  the next month and charges nothing. It sleeps when nobody visits (`BACKGROUND_IDLE_MINUTES`), so the first visit takes longer.

`SINGLE_INSTANCE` and `BACKGROUND_IDLE_MINUTES` are refused outside `DEPLOYMENT_ENVIRONMENT=staging`.

## Update it

1. `infra/test-link/build.sh https://<address> <output folder>` builds `app.zip`: one server file and the website. No secrets inside.
2. Upload `app.zip` to the website's folder and start a Node.js build from that archive: type `other`, Node 22,
   entry file `server.mjs`, package manager npm. The archive is removed after a successful build.
3. New migrations: run `apps/api/src/db/migrate.ts` with the database owner role first. The server never holds that role.

## Change the link

Replace `TEST_LINK_TOKEN` in `dmw-test-link.conf` with `openssl rand -hex 12`, then restart by building again. Old links and
cookies stop working.

## Remove it

Delete the test website in the hosting panel and the `dress-my-wound-test-link*` projects in Neon. Nothing else depends on them.

## Checked on 2026-12-25

Automated browser on the live address (Chromium, emulated phone and desktop; not a physical device): opening the link, sign-up,
consent, role, patient onboarding, home, care search, store, health record, doctor and nurse dashboards, without a
failed request. Without the link: 404 everywhere. Sign-in is limited per real visitor address, and a forged
`X-Forwarded-For` is ignored. Files are never shared by the hosting's CDN. The company's other websites on the same hosting answered as
fast as before, also under load on the test link.

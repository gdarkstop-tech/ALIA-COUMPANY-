# Temporary free test link

**State on 2026-12-31: live with the current version, for trying the product only.** Synthetic data. It costs nothing and is not a replacement
for the staging server ([STAGING_DEPLOYMENT.md](STAGING_DEPLOYMENT.md)), which stays the prepared route.

Neither the address nor the link is written in this repository: the owner has the link.

## What runs where

| Part | Where |
|---|---|
| Website, link gate, API and admin console | one Node.js process on the owner's existing shared web hosting, on its own new website (`apps/api/src/test-link/`) |
| Database | PostgreSQL 16 on a new free Neon project (US West, near the hosting) |
| Settings and secrets | `dmw-test-link.conf` next to `public_html`, never inside it, readable by the hosting account only |

Whoever opens `https://<address>/go/<96 random bits>` gets a 30-day cookie and the whole product. Everybody else gets an
empty 404 for every address, API included. The rules are the same as on staging ([ADR 0026](../adr/0026-link-only-test-site-and-single-owner.md)).

## What it does not have

- **No e-mail, SMS, payments, photo storage, push or AI**: all report `NOT_CONFIGURED`. A forgotten password cannot be
  reset, and the app says so.
- **No demo staff.** Demo staff accounts have no password. The console is for the one owner (below).
- **No Redis.** One process counts request limits in memory (`SINGLE_INSTANCE`); sign-in limits are in the database.
- **No backups, no uptime promise.** Free database: about 400 hours of use a month, 1 GB, 5 GB traffic. At a limit it stops until
  the next month and charges nothing. It sleeps when nobody visits (`BACKGROUND_IDLE_MINUTES`), so the first visit takes longer.

`SINGLE_INSTANCE` and `BACKGROUND_IDLE_MINUTES` are refused outside `DEPLOYMENT_ENVIRONMENT=staging`.

## Update it

1. `infra/test-link/build.sh https://<address> <output folder>` builds `app.zip`: one server file, the website and the console. No secrets inside.
2. Upload `app.zip` to the website's folder and start a Node.js build from that archive: type `other`, Node 22,
   entry file `server.mjs`, package manager npm. The archive is removed after a successful build.
3. New migrations: run `apps/api/src/db/migrate.ts` with the database owner role **before** uploading; the running version
   keeps working with the added tables. The project's own administrator can act as that role without its password:
   `?options=-c%20role%3Dghayarly_owner` at the end of the direct (not pooled) address. The server never holds either.
4. Demo data, with `DEMO_MODE=true`: `seed.ts` on an existing database only adds the missing reviews and ads,
   `seed-demo-day.ts` fills the coming days. `infra/test-link/demo-texts-arabic.sql` is a one-off.

Rehearsed on 2026-12-25 on a local copy at the old version: the steps above, then the packaged application behind HTTPS with
the three demo accounts, without a failed request. The settings file needed no change.

**2026-12-31: updated and live.** Migrations 0036 to 0038 were rehearsed on a fresh copy of the live database first, then run on it. The settings file gained
`TEST_LINK_CONSOLE_TOKEN`. Checked on the live address with an automated browser: 404 without the link; patient, doctor and nurse open without a failed request;
the two waiting applicants see their status; the owner signs in with the second step and opens the papers; a patient cannot become a doctor without a code
or with a wrong one, and gets 403 on the owner's data; the owner's password alone opens nothing. A whole new application with pictures was only done in the local rehearsal.
No phone was used.

**Fault during this update, about three minutes:** the first upload showed "could not connect". Metro had reused the address of an earlier rehearsal build
from its cache. `build.sh` now clears that cache and refuses to make an archive whose app does not contain the address it was asked for.

## The console and the owner

`https://<address>/go/<TEST_LINK_CONSOLE_TOKEN>` opens the console at `/console` on that browser for 30 days. Without this setting there is no
console. Everybody else sees the app's own "page not found" there. The console starts with the first visit and adds about 80 MB of memory.

To set the owner: create an ordinary account in the app, turn on two-step verification in its settings, then run on a trusted machine with
the database owner's address in `DATABASE_URL_OWNER`:

    DEPLOYMENT_ENVIRONMENT=staging pnpm --filter @ghayarly/api owner:set <e-mail> --address-confirmed

The app and the console keep separate sign-ins, so one browser can be a patient in the app and the owner in the console at the same time.

## Change the link

Replace `TEST_LINK_TOKEN` in `dmw-test-link.conf` with `openssl rand -hex 12`, then restart by building again. Old links and
cookies stop working. `TEST_LINK_CONSOLE_TOKEN` is changed the same way.

## Wound photos and the assistant on the link

- Wound photos are kept encrypted in a folder next to the settings file (`OBJECT_STORAGE_ON_DISK`), because the link has no
  object storage. This is for the made-up accounts only; real photos need the S3 storage of the staging kit.
- `db:open-demo` turns on `wound.registry`, `wound.scan`, `ai.assistant` and `assistant.library`. It can never turn on the
  switches for diagnosis or AI wound assessment.
- `DEMO_API=<address> DEMO_LINK=<private link> DEMO_PASSWORD=… pnpm --filter @ghayarly/api db:demo-wound` adds one followed wound made of drawings, and
  shares it with the demo doctor and nurse. It adds nothing that is already there.
- The assistant answers from the library (ADR 0038) until `AI_GEMINI_API_KEY` is set in the hosting panel's environment
  variables. The key is never written in chat, in this repository or in the database.

## The demo day

`db:demo-day` depends on today's date: run it again once its visits have passed. It gives the demo doctor and nurse visits ahead and
one that has just passed (the question "did they come?", ADR 0040), books the demo patient's mother with the doctor and recommends a
nurse for her (ADR 0041), and makes the three demo accounts one year and six days old, so that the page of the years with us has
something to show. Numbers for colleagues are made up on a prefix no Egyptian network uses. `db:open-demo` adds the test gifts for a year with
us once; the owner changes them in the console under Discounts.

It also fills last month and this one with finished visits and reviews from made-up patients, so that achievements, the nurse's bonus and
the titles of the month (ADR 0042) open on something. `db:open-demo` sets test figures for the bonus and the lower fee, then counts what
those months earned; the owner changes the figures in the console under Rewards. A new month needs `db:demo-day` again, then `db:open-demo`.

## Remove it

Delete the test website in the hosting panel and the `dress-my-wound-test-link*` projects in Neon. Nothing else depends on them.

## Checked on 2026-12-25

Automated browser on the live address (Chromium, emulated phone and desktop; not a physical device): opening the link, sign-up,
consent, role, patient onboarding, home, care search, store, health record, doctor and nurse dashboards, without a
failed request. Without the link: 404 everywhere. Sign-in is limited per real visitor address, and a forged
`X-Forwarded-For` is ignored. Files are never shared by the hosting's CDN. The company's other websites on the same hosting answered as
fast as before, also under load on the test link.

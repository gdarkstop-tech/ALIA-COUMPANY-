# ADR 0025 — Staging environment

- Status: accepted (2026-12-23) — built and rehearsed locally; **not deployed**. Host: Hostinger KVM 2, chosen by the owner; waiting for the payment.
- Code: `infra/staging/`; `DEPLOYMENT_ENVIRONMENT`, `EMAIL_TRAP`, `DEMO_ACCOUNT_PASSWORD`,
  `ERROR_ALERT_WEBHOOK_URL`, `NAME_FILE` in `apps/api/src/config/env.ts`; `apps/api/src/lib/error-alert.ts`.
- Changed by [ADR 0026](0026-link-only-test-site-and-single-owner.md): test website, open sign-up without e-mail confirmation, separate staff password.
- Guide: [STAGING_DEPLOYMENT.md](../operations/STAGING_DEPLOYMENT.md). Tests: `integrations.test.ts`, `infra/staging/verify.sh`.

## Decision
1. **One server, Docker Compose.** The system is one API process with its workers, one console, PostgreSQL and
   Redis. A managed platform would cost several times more for a private beta without testing anything extra.
   The same images can move to a managed platform for production.
2. **Production code paths, synthetic data.** Staging runs `NODE_ENV=production` (mandatory two-step verification
   for staff, no development tools). `DEPLOYMENT_ENVIRONMENT=staging` allows two relaxations, the synthetic
   showcase data and sign-up without e-mail confirmation (ADR 0026), and adds limits: live payment keys are refused at start-up, and
   e-mail / SMS reach only company test recipients.
3. **A mail catcher instead of a mail account.** Testers can sign up before a mail provider exists. It is
   refused outside staging and the setup center never shows it as a provider.
4. **No known password on a public address.** The development demo password is in the repository, so staging
   refuses to seed without its own.
5. **Closed by default.** Only the proxy publishes ports. PostgreSQL and Redis sit on a network without
   internet access. The console and the mailbox need a gate password before the login page. Containers run
   without root, extra capabilities or (API, console) a writable file system.
6. **Secrets as files**, generated on the server, never in Git, the compose file or the environment listing.
7. **Backups encrypted before they reach the disk** (age public key; the private key stays offline). No key
   configured means no backup and an alert, never a plain dump.
8. **Alerts carry codes, not content**: error code, route pattern and request id.
9. **The server sets itself up** (`infra/staging/server-setup.sh`). It pulls the branch, so no deployment credential
   leaves the server and SSH stays closed to the internet. The script holds no secrets, stops after three
   failed attempts and leaves the running version in place. Updates are started by hand (`dmw-server deploy`),
   never by a push. The staging backup key was generated for the owner; production gets one made offline.

## Consequences
Workers run inside the API process, so more than one API instance would run them twice; they claim work with row
locks, but this was not load-tested. Staging has no high availability.

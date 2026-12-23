# ADR 0024 — Owner Setup Center

- Status: accepted (2026-12-23) — implemented. No provider account exists, so every integration
  reads `NOT_CONFIGURED`; all checks were tested against local mocks only.
- Extends: [ADR 0019](0019-ai-provider-states-kill-switch.md) (five states, fingerprints).
- Code: migration `0033_integration_readiness.sql`; `apps/api/src/modules/integrations/`; `verify()`
  on the SMTP / Twilio / Vonage adapters and `PaymobGateway.verifyCredentials()`;
  `apps/admin/src/app/setup/page.tsx`. Tests: `apps/api/test/integrations.test.ts` (14), E2E
  `flow-e-setup.spec.ts`. Owner guide: [INTEGRATIONS_SETUP.md](../operations/INTEGRATIONS_SETUP.md).

## Decision
1. **One state model for everything.** `NOT_CONFIGURED`, `CONFIGURED`, `VERIFIED`, `ERROR`, `DISABLED`
   mean the same for Paymob, e-mail, SMS, storage, StoreKit and Google Play as for AI providers.
   `VERIFIED` needs a successful *remote* check with the *current* credentials in the last 30 days.
   StoreKit can only be checked locally here, so it never shows `VERIFIED`; the proof is a sandbox
   purchase on a phone. Push is not built and says so.
2. **No secret in, no secret out.** Credentials live in the server's secret manager. The API returns
   variable names and set / missing; the database stores a 12-hex HMAC fingerprint; the console has
   no field for a secret. `NAME_FILE` lets the server read a mounted secret file.
3. **Checks have no side effects**: Paymob issues an auth token (no payment), SMTP logs in, Twilio /
   Vonage read the account, storage writes, reads and deletes a random object, Google Play lists
   subscriptions, AI answers one synthetic question.
4. **Test messages reach company recipients only**, chosen by id from `OWNER_TEST_EMAILS` /
   `OWNER_TEST_PHONES`. No address can be typed in.
5. **Audited.** Checks and test messages record who and what. At start-up the server records which
   variables changed (names only, actor = system) through a function a signed-in user cannot call.
6. **Access**: new permission `integrations.manage`, administrators only, enforced by API and RLS.

## Also decided: deployment label
`DEPLOYMENT_ENVIRONMENT` (`staging` / `production`) is required for production builds. Staging refuses
live Paymob keys, and its e-mail / SMS adapters refuse any recipient outside the company list.

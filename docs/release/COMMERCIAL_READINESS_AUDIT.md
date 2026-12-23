# Commercial and release readiness audit — 2026-11-07, updated 2026-12-23 (Phase 9)

Every statement below was checked against the code on branch `claude/confident-babbage-ab865a`.
"Works" means implemented and covered by automated tests on the web harness and API; **nothing has
been tested on a physical device** ([device test guide](DEVICE_TEST_GUIDE.md)).

**Phase 9 added:** a staging kit rehearsed locally but not deployed ([guide](../operations/STAGING_DEPLOYMENT.md)),
the Owner setup page, live-provider checks that wait for keys ([runbook](../operations/LIVE_TESTING.md)), offline and
slow-network behaviour, and the [beta acceptance plan](BETA_ACCEPTANCE_PLAN.md). Every external provider is still
`NOT_CONFIGURED`. The owner's prioritised list, in Arabic with costs, is the
[owner launch checklist](OWNER_LAUNCH_CHECKLIST.md); it replaces section 3 below as the working list.

## 1. Status by area

| Area | Works today | Simulated / disabled | Still to build | Needs from the owner |
|---|---|---|---|---|
| Doctor appointment booking | **Phase 8 M2 ([ADR 0021](../adr/0021-appointments-and-home-visits.md))**: consultation types with duration and price, slots only from published hours (Cairo time, DST-aware), requests for self or family, accept / decline, reschedule, cancel, expiry, reminders, history, time off, daily cap; double booking impossible (exclusion constraints, concurrency-tested); operations oversight without notes; audit; mobile booking, appointment and provider screens | `care.clinic_booking` OFF; online consultations refused (`VIDEO_NOT_CONFIGURED`); payment is at the clinic (nothing collected in the app) | Device tests | Switch-on decision; booking / cancellation policy; telemedicine provider + licence if online consultations are wanted |
| Nurse home visits | **Phase 8 M3 (ADR 0021)**: home-visit requests with address and contact, company launch areas + nurse coverage, catalogue-approved prices, prescription attestation, address revealed after acceptance, start / complete / no-show / failed visit with incident escalation, patient issue reports; no automatic assignment; not-an-emergency notice | `care.home_visit_booking` OFF (needs licensing evidence); all launch areas OFF | Approval of the [escalation procedure](../operations/HOME_VISIT_ESCALATION.md); device tests | MoH licensing evidence; launch governorates; nurse contracts; on-call operations rota |
| TetraSol checkout | **Phase 8 M4 ([ADR 0022](../adr/0022-orders-and-paymob-payments.md))**: orders priced by the database (catalogue, best discount, configured delivery fee, `PRICE_CHANGED` guard), stock reserved under row locks (race-tested, no overselling), idempotent placement, expiry and release, cancellation, fulfilment with tracking, refunds, order history, operations views; mobile checkout with delivery address, Paymob hosted page in the system browser, order list / detail that shows "paid" only from the server's verified state | `commerce.checkout` OFF; all delivery zones OFF — the checkout button stays disabled | Delivery-partner integration; e-invoicing (ETA); device test of the browser hand-off | Delivery partner and fees per governorate; tax / invoicing rules; switch-on decision |
| Paymob payments | **Phase 8 M5 (ADR 0022)**: Intention API + hosted Unified Checkout (no card data on our servers), HMAC-verified callbacks (checked against Paymob's documented sample), inquiry re-check, replay protection, amount / mode matching with incidents, never-backwards state machine, reconciliation and settlement, audited refunds; test-mode guard. **Tested against a local mock of the documented API only** | `NOT_CONFIGURED` (no Paymob account) | First sandbox transaction with the company's Paymob **test** account, recorded in `docs/release/` | Paymob merchant contract; test then live keys, HMAC secret, integration IDs, API key; public callback URL; `PAYMOB_LIVE_APPROVED` only after approval |
| Apple StoreKit subscriptions (Silver / Gold / Platinum) | Server: signed-transaction verification with Apple's library, App Store Server Notifications V2, entitlement state machine (fixture tests); app: `expo-iap` purchase / restore | `NOT_CONFIGURED` (no bundle / app ID, root certificates) | Sandbox and TestFlight purchase tests | Apple Developer organisation, App Store Connect app, subscription products and prices, App Store Server Notification URL |
| Google Play subscriptions | Server: RTDN endpoint with Pub/Sub OIDC audience check, purchase verification through the Play Developer API; app: `expo-iap` | `NOT_CONFIGURED` | License-tester purchase tests | Play Console app, products, service account, Pub/Sub topic |
| Admin Operations Center | **Phase 8 M6**: `/ops` in the admin console — overview, appointments (cancel with reason), doctor and nurse schedules (hours, offerings, coverage, time off, booking block, load), home-visit requests and launch areas, orders and fulfilment (process / ship with tracking / deliver, cancel, refund), delivery zones, payments and refund queue with reconciliation, message delivery with retry, incidents (acknowledge / resolve). Sections follow the existing RBAC (`ops.*`, `orders.manage`, `payments.*`); commerce staff never see appointments or care incidents (API + RLS); every action audited; AR/EN, axe-checked | Shows `NOT_CONFIGURED` states as they are (no invented activity) | Operations rota and on-call ownership; alerting to a pager / chat channel | Named operations and commerce staff accounts with MFA |
| E-mail and SMS | **Phase 8 M1 ([ADR 0020](../adr/0020-email-sms-delivery.md))**: SMTP adapter (any transactional mail service, TLS required in production) with optional fallback; Twilio and Vonage SMS adapters with explicit failover order; AR/EN templates; transactional outbox with retries, expiry, cancellation and dedupe; signed (Twilio) / token-protected (Vonage) delivery receipts; per-recipient code caps; SMS country allow-list (E.164); operations view and audited retry; 30 / 180-day retention. Tested against **local mock servers only** | Production `NOT_CONFIGURED` for both until credentials **and** sender identities are set; development uses the in-memory outbox | One real send per channel from the company's accounts, recorded in `docs/release/` | SMTP account + sender domain (SPF / DKIM / DMARC); Twilio or Vonage account with a registered Egyptian sender ID; `VONAGE_WEBHOOK_TOKEN` / Twilio auth token in the secret manager |
| Production authentication | E-mail + password, sessions, device list, TOTP two-step (mandatory for staff and clinicians in production), strict sign-in / OTP limits, origin and CSRF checks, start-up refusal of unsafe production settings; phone codes, verification and reset links go through the M1 delivery service (never stored or logged) | Phone OTP and e-mail verification are refused (`DELIVERY_NOT_CONFIGURED`) until a provider is configured | — | E-mail / SMS accounts (row above) |
| Family / caregiver access | Profiles for family members with owner / guardian / caregiver access, consent attestation, RLS-enforced, tested | — | — | Legal review of guardian / minor rules |
| Clinical consent | Terms, privacy and health-data consent (append-only ledger, enforced by the database); AI assistant / voice / document consents; wound A / B / C; care shares with an explicit wound toggle | Texts are `2026-10-draft` | — | Legal approval of every consent text |
| Wound scanning | Registry complete (ADR 0015); production S3 + SSE-KMS adapter verified on an emulator (ADR 0017) | All wound flags OFF; production storage `NOT_CONFIGURED`; AI on wound photos disabled | — | Bucket, KMS key, contract, DPIA, PDPL / cross-border approvals, ethics approvals |
| AI | Gateway, routing, quotas, budgets, Finance Center, provider states and kill switch | Every real provider `NOT_CONFIGURED`; development simulator only | — | Business-owned provider keys, DPAs, verified prices, monthly budget |

## 2. Store-submission blockers (14)

The release check (`pnpm release:check`) reports 14 blockers: the English and Arabic store
listings and six legal / consent documents in both languages. **All 14 are placeholders for facts
only the company can supply.** None was filled in, because doing so would invent legal facts. The
check now lists every placeholder exactly, testing each sentence on its own; before, it showed only
the first match, and that match could be a false hit on JSON array brackets.

| Placeholder | Where | Supplied by |
|---|---|---|
| Support domain (support, privacy, terms and account-deletion URLs) | store listings EN / AR | Company (domain + hosting of `apps/site`) |
| Legal entity name of Alia Group | listings, privacy policy, terms | Company legal |
| Privacy contact e-mail | privacy policy | Company (DPO / privacy contact) |
| Hosting provider and region | privacy policy | Company (hosting decision) |
| Retention period (logs, backups) | privacy policy | Legal (design proposal: backups ≤ 30 days, ADR 0017) |
| Dispute-resolution clause | terms | Legal |
| AI provider names, processing locations, provider retention terms | privacy policy; AI assistant, voice, document consents; clinician AI terms | Legal, after choosing providers and signing DPAs |
| Providers' audio retention | voice consent | Legal |

Then: legal approval of all texts, bump the consent versions (`2026-10-draft` → approved
version), run `pnpm release:check --submission` (must show 0 blockers).

## 3. Owner-supplied requirements checklist

**Accounts and contracts**
- [ ] Apple Developer Program (organisation), App Store Connect app, subscription products
- [ ] Google Play Console app, subscription products, service account, RTDN Pub/Sub topic
- [ ] Expo / EAS project (`EAS_PROJECT_ID`, `EXPO_OWNER`), Play upload key, Apple certificates via EAS
- [ ] Hosting: PostgreSQL with point-in-time recovery, Redis, API hosting, CDN / WAF, domain + TLS
- [ ] Photo storage: private bucket, KMS key, `OBJECT_STORAGE_KEY` in the secret manager, `OBJECT_STORAGE_APPROVAL_REF` ([infra/storage](../../infra/storage/README.md))
- [ ] AI: business-owned keys per chosen provider, signed DPAs, verified prices, approved monthly budget ([AI gateway](AI_GATEWAY.md))
- [ ] Paymob merchant contract and keys; delivery partner for TetraSol orders
- [ ] E-mail provider and sender domain; SMS provider and registered sender ID

**Legal, regulatory and clinical**
- [ ] The eight placeholder facts above; legal approval of terms, privacy, health-data, AI and wound (A / B / C, presentation) texts
- [ ] PDPL registration / licence, DPIA, cross-border transfer authorisation where data leaves Egypt
- [ ] Confirmation of emergency numbers (Ministry of Health and Population)
- [ ] Medical-affairs approval of TetraSol product claims and of the presentation process; ethics approvals per research dataset
- [ ] Clinical validation before any AI clinical feature is enabled (wound assessment stays off)

**Testing**
- [ ] Staging environment with synthetic data only, then the device campaign in the [device test guide](DEVICE_TEST_GUIDE.md)
- [ ] StoreKit sandbox / TestFlight and Play license-tester purchase tests
- [ ] Penetration test of API, admin console and mobile app before launch

## 4. Recommended build order for the remaining product work
1. ~~E-mail and SMS adapters~~ — implemented in Phase 8 M1 (needs company accounts to go live).
2. ~~TetraSol orders + Paymob~~ — implemented in Phase 8 M4/M5 against a mock; next: a real Paymob **sandbox** run with the company's test account.
3. ~~Doctor booking, then nurse home visits~~ — implemented in Phase 8 M2/M3 (flags off until policies and licensing are confirmed).
   ~~Admin Operations Center~~ — implemented in Phase 8 M6 ([ADR 0023](../adr/0023-operations-center.md)).
   Next after the owner provides accounts: one real send per e-mail / SMS channel, then a Paymob **sandbox** order end to end (callback to a public URL, inquiry, refund), recorded in `docs/release/`; ~~then the Expo SDK 57 patch updates with a native rebuild~~ (done in Phase 9).
4. Store financial-report import for the Finance Center (store proceeds).

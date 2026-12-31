# ADR 0036 — Everything is paid by card: orders and visits, no cash

- Status: accepted (2026-12-31). Asked for by the owner: "by Visa only, no cash anywhere in the app"; a different delivery price for each governorate; "your checkout is approved", then a motorcycle coming along an orange line on a map.
- Code: migrations `0042_all_governorates.sql`, `0043_card_only.sql`; `apps/api/src/modules/payments/{service,routes}.ts`; `modules/{orders,appointments,store}`; `apps/mobile/src/features/pay/CardPayment.tsx`, `features/store/{OrderJourney,DeliveryMap}.tsx`; `apps/admin/src/app/ops/payments`.
- Tests: `apps/api/test/{orders,appointments,store}.test.ts`, `e2e/tests/flow-d-tetrasol.spec.ts`, `flow-i-bookings.spec.ts` (automated browser; no phone, and no real Paymob account).
- Changes ADR 0021 (visits were paid at the visit) and extends ADR 0022 (Paymob for real-world goods and services).

## Decision
1. **One way to pay.** Orders and visits are paid by bank card on Paymob's own page. `PAY_AT_VISIT` is gone from the database, the API and the texts. Digital plans stay with the App Store and Google Play.
2. **A visit is paid after the clinician accepts, never before.** Accepting starts a deadline: 24 hours, and no later than shortly before the visit. Unpaid at the deadline, the system cancels the visit, frees the time and tells both sides. The database refuses to start or complete an unpaid visit.
3. **Refunds of visits are full and automatic** when a paid visit is cancelled, or fails because the clinician could not do it. Other cases (the patient was not there, a dispute) are decided by an administrator in the console; it is audited.
4. **Paid means verified.** Only a signed Paymob callback or an inquiry to Paymob marks a payment as paid. The app never decides.
5. **The test card.** While Paymob has no keys and `DEMO_MODE` is on, a drawn card appears in place of Paymob's page. No number can be typed. It settles only orders of demo products and visits of the demo, and is stored as provider `DEMO`, mode `TEST`; the database refuses `DEMO` with mode `LIVE`. It is labelled as made up on every screen where it is used. When Paymob keys are present it does not appear.
6. **All 27 governorates, each with its own delivery price and days.** The price is shown beside the name before anything is chosen. The company sets it in the console (Operations → Delivery zones). The demo has 27 different made-up prices; a price the owner has set is never changed by the demo script.
7. **After paying:** the order screen says that the checkout is approved, then shows the stage on a drawn map: the TetraSol tornado marks the store, an orange line leads to the address, a motorcycle rides along it. The map is a drawing of the stage and says so; there is no courier with a live position. A demo order travels by itself (packed after 6 s, on its way after 14 s, delivered after 4 min). A real one moves only when operations record it.

## Consequences
- Without Paymob keys and without `DEMO_MODE`, visits cannot be booked (`PAYMENT_NOT_CONFIGURED`) and orders cannot be placed. That is intended: nothing else can take the money.
- The company now holds the money of a visit until it pays the clinician. The ledger for payouts exists (ADR 0022) but no visit writes to it yet; that comes with the platform fee.

## Open points before real money
- Paymob merchant account and keys, a test in Paymob's sandbox, then a small real payment and a real refund.
- Real delivery prices from the courier.
- Legal review of the cancellation and refund terms, and of holding money on behalf of clinicians.

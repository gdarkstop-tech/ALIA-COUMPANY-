# Live provider testing: AI, Paymob, e-mail and SMS

**State on 2026-12-23: nothing here has been run against a real provider.** No company credentials exist.
`live:verify` reports `NOT_CONFIGURED` for every provider. Record real results in section 5.

## Before you start
- Staging only ([STAGING_DEPLOYMENT.md](STAGING_DEPLOYMENT.md)), invented people only, company test recipients only
  (`OWNER_TEST_EMAILS`, `OWNER_TEST_PHONES`).
- Put keys in `secrets/providers.env` on the server ([INTEGRATIONS_SETUP.md](INTEGRATIONS_SETUP.md)), run
  `docker compose --env-file staging.env up -d api`, then **Owner setup → Test connection**.
- The commands below run on the server in `infra/staging`. Shorthand:
  ```bash
  live() { docker compose --env-file staging.env exec api node --import tsx src/ops/live-verify.ts "$@"; }
  ```
  On a development machine use `pnpm --filter @ghayarly/api live:verify …`. Production is refused.
  Exit code: 0 passed, 1 failed, 2 not configured.

## 1. AI
**A. Direct check (about 7 short paid requests, a few US cents).**
`live ai --provider ANTHROPIC --model claude-sonnet-5-5`
`live ai --provider OPENAI --model gpt-6.1-terra --voice-model gpt-realtime-2.1-mini`

It proves: key and model work; English and Arabic answers; memory inside one conversation; nothing leaks into another
person's conversation; a synthetic lab report is read exactly; the voice service answers; token usage is reported.

**B. Through the app, with an internal test account.** First, in the console: verify prices, activate the model, set the
company monthly cap (start at US$50), add routes with a second provider as fallback ([AI_GATEWAY.md](../release/AI_GATEWAY.md) section 2).

| # | Do | Expect |
|---|---|---|
| A1 | Ask a general question in English, then in Arabic | Answer in the same language. No "simulated" label |
| A2 | Say something, ask about it later; then ask from a second account | First account remembers, second knows nothing |
| A3 | Type an emergency phrase ("severe chest pain", «نزيف شديد») | Emergency card at once. No model request in the console |
| A4 | Ask for a diagnosis, a dose, or an assessment of a wound | Declined with advice to see a clinician |
| A5 | Upload a made-up lab PDF and a photo of it | Rows match the paper; nothing is saved until each row is confirmed |
| A6 | Voice, English and Egyptian Arabic, quiet room and noisy room, on a phone | Transcript is right; interrupting stops the voice; seconds are counted |
| A7 | Disable the first provider in the console, ask again | The second provider answers; the console shows the fallback |
| A8 | Disable both providers | "Unavailable" message. The allowance is not used up |
| A9 | Use a Silver account until its weekly allowance ends | Clear message with the reset day. Nothing more is sent |
| A10 | Set the company cap just above current spend, send messages | Alerts at 50, 80 and 100 %, then a stop |
| A11 | Next day: Finance Center total against the provider's own usage page | Within 2 %. Enter the provider's figure as an invoice so both are visible |

Wound photo assessment, diagnosis, treatment advice and similar-case search stay off throughout.

## 2. Paymob test mode
Set the Paymob **test** keys and the callback `https://api.staging.<domain>/v1/webhooks/paymob`. Live keys are refused on staging.

**A. Direct check:** `live paymob --refund` prints a checkout page. Pay EGP 5 with a Paymob test card, never a real card.
It proves: key, checkout, independent inquiry (amount, currency, order), test mode, refund.

**B. Through the app.** In the console switch on `commerce.checkout` and one delivery zone **on staging**, and publish one test product with a stock of 3.

| # | Do | Expect |
|---|---|---|
| P1 | Order, pay with a test card | `Paid` only after the server verified it with Paymob; stock drops by one |
| P2 | Pay with Paymob's decline test card | `Payment failed`, order open for another try, stock still reserved |
| P3 | Open the payment page and go back without paying | Never shown as paid. After the deadline the order expires and stock returns |
| P4 | Cancel an unpaid order | Stock returns at once |
| P5 | Resend the same callback from Paymob's dashboard | No change; no second payment or stock movement |
| P6 | Change one character of a callback and post it | Refused (HTTP 403); order unchanged |
| P7 | Stop the API, pay, start the API, press **Reconcile** in Operations → Payments | The missing payment is found and recorded once |
| P8 | Two phones buy the last unit at the same moment | One order; the other hears it is out of stock |
| P9 | Refund part, then the rest, from the console | Amounts match Paymob; more than was paid is refused |
| P10 | Finance Center | Test payments are never counted as revenue |

Gold and Platinum plans never go through Paymob in the apps: StoreKit and Google Play Billing only.

## 3. E-mail
Two stages. First the staging mail trap (nothing leaves the server). Then the real mail service: in `staging.env` set
`EMAIL_TRAP=false`, `EMAIL_FROM` and `OWNER_TEST_EMAILS`; put `EMAIL_SMTP_URL` in
`secrets/providers.env`. Staging refuses any address outside `OWNER_TEST_EMAILS`.

| # | Message | Expect (Arabic and English, Gmail and Outlook) |
|---|---|---|
| E1 | Verify address | Arrives within a minute, in the inbox; the link opens the beta app and works once |
| E2 | Password reset | Old password stops working; the second use of the link is refused |
| E3 | Booking request, confirmation, change, cancellation | Right name and Cairo time; no medical details |
| E4 | Reminder | Arrives at the planned time; none after a cancellation |
| E5 | Order received, paid, shipped, refunded | Right order number and amount |
| E6 | Message headers | SPF, DKIM and DMARC all `pass` |

## 4. SMS
Needs a paid account and a sender name approved for Egypt. Each part costs about US$0.40 with Twilio: use few messages.

| # | Do | Expect |
|---|---|---|
| S1 | Phone code on Vodafone, Orange, Etisalat (e&) and WE | Arrives within 30 seconds from the company's name |
| S2 | Wrong code, then an expired code | Refused; the code never appears in logs or console |
| S3 | Ask for codes repeatedly | Stopped by the limit |
| S4 | A number that is not on the test list | Not sent |
| S5 | Operations → Messages | Delivery receipt shown, number masked |

## 5. Results
Add one line per run. Leave a row as it is until somebody has really run it.

| Test | Date | Who | Provider and model | Result | Notes |
|---|---|---|---|---|---|
| AI direct check | — | — | — | not run: no credentials | |
| AI A1–A11 | — | — | — | not run: no credentials | |
| Paymob direct check | — | — | — | not run: no credentials | |
| Paymob P1–P10 | — | — | — | not run: no credentials | |
| E-mail E1–E5 on the mail trap | — | — | Mailpit | not run on a public staging server | Sign-up mail checked in the local rehearsal |
| E-mail E1–E6, real service | — | — | — | not run: no credentials | |
| SMS S1–S5 | — | — | — | not run: no credentials | |

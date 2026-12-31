# ADR 0039 — What a plan opens is a page, not a sentence

Status: accepted (test link). Owner decisions still open are at the end.

## Context
The plans listed "enhanced family dashboard", "enhanced reminders and weekly health summary" and "reduced platform fees".
None of them existed, so the owner could not judge a plan and nobody could honestly have been sold one.

## Decision
1. **Each line of a plan has a column in `billing_plans` and a page in the app.** `reminder_limit`, `family_day`,
   `weekly_summary`, `wound_report`, `service_fee_bps`. The plans page compares "now" and "with this plan" from those
   columns and each line opens the real page. A benefit without a column is not written on the page.
2. **The server decides.** `app.plan_opens(part)` is checked in every endpoint; the app only chooses which page to show.
   A clinician who may see a wound may read its report without any plan: care never waits for somebody's plan.
3. **Health data stays free.** The record, wound photos and sizes, booking and three reminders are in every plan. What is
   paid for is the family on one page, the comparison of weeks, a printable report, and a stronger assistant.
4. **Reminders** are rows with Cairo minutes and a step in days; a day is computed, not stored. Only the ticks are stored,
   for today and yesterday. An hour that had passed before the reminder was added is never "missed".
5. **Nothing is judged.** The week and the report show recorded numbers beside earlier ones; no "good" or "bad".
6. **App fee on a visit**: a percentage per plan, set by finance in the console and audited, fixed on the booking when it
   is made (whole pounds), shown before the request is sent, charged with the price and refunded with it. The clinician
   never sees it. No fee is set in production until the owner sets one.
7. **The scan is the same in every plan.** Averaging several looks at a photo was measured (67 public photos, two seeds:
   overlap 0.803 → 0.808 and 0.795 → 0.804, five times slower): not a difference anyone could see, so it is not sold.
8. **Trying a plan** (`POST /v1/billing/demo-plan`) exists only while the demo setting is on, lasts 30 days, takes no
   money and is marked as a test. Real digital plans are still sold only through the stores (ADR 0007).
9. **Ringing**: the browser cannot ring when it is closed. The reminders page offers a calendar file, so the phone's own
   calendar rings. Push notifications come with the store apps.

The patient's home shows the same day: the gauze runs round the hand from midnight to now, each thing of the day is a bead
at its hour, and two sentences made of the record say how the wound measured and what is left today.

## Open for the owner
- The fee percentages (5 / 2.5 / 0 on the test link are examples).
- Whether three reminders is the right free number.

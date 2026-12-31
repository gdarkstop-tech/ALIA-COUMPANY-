# ADR 0033 — The calendar, and sharing chosen days of a record

- Status: accepted (2026-12-31). Asked for by the owner after trying the test link: pick the day and month instead of typing them, show a fully booked day in red, share "some days or everything", and choose time off from a calendar with its hour.
- Code: migration `0039_calendar_and_share_period.sql`; `apps/mobile/src/ui/{Calendar,DateTimeField,Stepper}.tsx`, `lib/day.ts`, `features/booking/SlotPicker.tsx`, `features/shares/ShareSheet.tsx`, `app/clinician/availability.tsx`.
- Tests: `apps/api/test/{appointments,clinician}.test.ts`, `e2e/tests/flow-{b,i}*.spec.ts` (automated browser; no phone).

## Decision
1. **One calendar for every date.** Booking, moving a booking, time off, "away until" and sharing use the same component: the week begins on Saturday, the month name opens the months, days are Cairo days.
2. **The database says what a day is.** `app.provider_days` answers `OPEN` (with the number of free times), `FULL` or `OFF` from the same rules that accept a booking. Time off and days without hours are `OFF`; only a working day with nothing left is `FULL`. It never says who booked. Red is not the only sign: a full day is also announced and explained in the legend, and cannot be pressed.
3. **A share has a period or covers everything.** `care_shares.records_from/records_to` hold it, and row-level security applies it to readings, lab results, wound photos and wound notes. The app does not filter; a wrong screen cannot show more.
4. **Allergies, conditions and medicines are always part of a share.** Leaving them out silently could hurt someone. The sheet says so before the person confirms, and the clinician sees which days were chosen, so a missing reading is not taken for a normal one.
5. **Typing stays possible** for time off, because a keyboard is faster for some people and for screen readers.
6. **Features the owner wants to try on the test link are opened there only** (`pnpm --filter @ghayarly/api db:open-demo`): it needs `DEMO_MODE`, refuses production, writes its reason beside the switch, and the audit trigger records it. Seeds do not do it.

## Consequences
- A new table with dated clinical records must use `app.care_covers(patient, day)` in its policy for clinicians.
- `provider_days` reads up to 60 days for each opening of the calendar. It is limited by the same rate limit as the free times.

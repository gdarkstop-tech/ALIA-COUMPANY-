# ADR 0030 — Ads inside the app

- Status: accepted (2026-12-25). Asked for by the owner: ads on the patient home, the store and the list of clinicians, without taking the place of the patient's own data.
- Code: migration `0037_promotions.sql`; `apps/api/src/modules/promotions/routes.ts`; `packages/shared/src/promotions.ts`; `apps/mobile/src/features/ads/AdSlot.tsx`; admin `/ops/ads`.
- Tests: `apps/api/test/promotions.test.ts`.

## Decision
1. **An ad belongs to a place, never to a person.** The query takes a place and nothing about the viewer. Health data, orders, city, age and history are not read. Everyone sees the same ads on the same day.
2. **No outside ad network, no tracking.** Ads lead to a verified clinician, a product on sale or a screen of the app. Views and presses are not recorded.
3. **Always labelled** "إعلان" / "Ad". Turned by the reader, never by themselves.
4. **Two people.** `ads.manage` (commerce, admin) writes; `catalog.content.approve` (clinical reviewer, admin) approves the words. Changing the words or the target removes the approval by a database trigger. The application role cannot write the approval columns.
5. **The target can take an ad down.** A clinician who is suspended, away or full, or a product that is no longer visible, stops the ad at once.
6. **The patient's own file comes first.** On the patient home the ad sits below the actions and the health file.

## Consequences
- Store listings must declare "contains ads" (Google Play) and describe them in the privacy answers as not based on personal data.
- Paid placement of clinicians may need legal review under the advertising rules of the medical syndicates in Egypt. This is open: **no ad of a real clinician should be approved before that review.**
- Demo ads are marked `is_demo` and labelled as demo.

# ADR 0035 — Product information written for its reader, and the real TetraSol products

- Status: accepted (2026-12-31). Asked for by the owner: the real names, prices and products of TetraSol; "recommended by doctors" instead of "regulatory information"; how to use the gel and the spray; what a doctor, a nurse and a patient each need to know; a link to the TetraSol site; an ad with the price and the benefits.
- Code: migration `0041_product_information_by_reader.sql`; `apps/api/src/db/seed-tetrasol.ts`; `modules/{products,store,promotions}/routes.ts`; `apps/mobile/src/app/patient/product/[slug].tsx`; `apps/admin/src/app/ai/products/page.tsx`.
- Tests: `apps/api/test/product-knowledge.test.ts`, `e2e/tests/flow-d-tetrasol.spec.ts` (automated browser; no phone).
- Extends ADR 0014 (approved product knowledge) and ADR 0030 (ads).

## Decision
1. **A statement may be for patients, for doctors or for nurses.** The server chooses by the account: a clinician's text goes only to someone whose papers are approved and who is working as a clinician at the moment. The app does not receive the others.
2. **"Recommended by doctors" is a kind of statement of its own**, with the same rules as any claim: a written basis, two people, versions. The page always shows the reason and the source under the words. The assistant does not receive this kind, and its answer guard still refuses the phrase.
3. **The demo store carries the two real products**, gel and spray, with their real names, pictures and directions from tetrasolusa.com and the price Egyptian pharmacies showed on 2026-12-31 (495 EGP each). They stay `is_demo`: they exist only in `DEMO_MODE`, the page says that nothing is delivered and that the medical team has not reviewed the text, and no "approved" line is printed under it.
4. **An ad for a product shows the price of the product**, read from the catalogue. It is not typed into the ad, so the two cannot disagree.
5. **Numbers are the trial's own.** Int J Low Extrem Wounds 2026, doi 10.1177/15347346251413947: 59 people, diabetic foot ulcers only. Doctors also read that the primary endpoint was not statistically significant, and the limits of the study. Patients read that their wound may differ.

## What we did not write
- No study from the universities of Alexandria or Banha, or from "جيسن", was found. They are not mentioned until the papers are in our hands.
- No approval or registration number was found on a public source. The line appears only when the console has one.

## Open points before a public launch
- The owner confirms the prices, and the brand confirms the text.
- "Recommended by doctors", the claims for patients and the ad need the approval that health advertising requires in Egypt (`docs/release/HEALTHCARE_REVIEW.md`, R12).

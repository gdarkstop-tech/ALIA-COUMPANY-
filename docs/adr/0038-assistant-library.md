# ADR 0038: The assistant answers from a library when no model can

Status: accepted for the private test link; off elsewhere (`assistant.library`).

## Context

The health assistant needs a paid or keyed AI provider, consent, a budget and two approvals before it answers a person. Until
then the page only said "not configured". Most of what people ask does not need a model: when is my visit, where is my
order, what was my last reading, how do I clean a small wound, how do I book.

## Decision

While no model can answer, fixed rules (`apps/api/src/modules/ai/library.ts`) answer from four places, in this order:

1. **An emergency** gets the fixed guidance and 123, before anything else (unchanged).
2. **Signs that need a clinician** (pus, fever, spreading redness) get "see a doctor or nurse", never a product.
3. **The person's own record**, through the same row rules as the rest of the app: next visit, latest readings, last order,
   listed medicines, latest wound size.
4. **Approved product information**, **approved articles** told in full with their source, then **a guide to the app**.

What it does not know, it says; it does not guess. Its messages are stored as `LIBRARY`, shown as "from the app's library",
use no allowance, need no AI consent (nothing leaves the server), and are never given to a model as its own words.

As soon as a model can answer (key, consent, approvals), the assistant uses the model; nothing has to be switched.

## Articles on the test link

`demo-library.ts` adds five short articles in both languages, shortened from the NHS (Open Government Licence v3.0) and the
CDC (public domain). **Nobody on the clinical team reviewed them**: they have no reviewer, and the article page says so. A
real installation gets articles only through the review in the console.

## Models ready for a key

`db:open-demo` registers two Google models that are free of charge at the time of writing
([pricing](https://ai.google.dev/gemini-api/docs/pricing), read 31 December 2026): Hydrogen for Silver, Helium for Gold, and
Helium with deeper thinking for Platinum. They answer only after the owner sets `AI_GEMINI_API_KEY` in the hosting settings,
and only for made-up test accounts: on the free tier Google may use what is sent to improve its products. Real people need the
paid tier, a data-processing agreement and the clinical approval (ADR 0009).

**Not done:** no call to a real Google model has been made from this build; the adapter is covered by stubbed tests.

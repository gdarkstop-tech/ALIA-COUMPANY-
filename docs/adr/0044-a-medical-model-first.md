# ADR 0044: The assistant uses a medical model first, and not Claude

Status: accepted (owner's decision, 1 January 2027). Wired and tested with stand-in answers; **no real call has been made**, because
no key exists yet. Real people's data still needs the approvals of ADR 0009.

## Context

The owner does not want the app's assistant to spend anything of their Claude plan, and wants a model made for medicine. Two
facts first: the app never used that plan (an app needs its own API key, and none was ever set), and the assistant answers today
from the library of ADR 0038, with no model at all.

## Decision

- **MedGemma 27B (text)**, Google's open medical model, comes first for the assistant, the weekly summary and the clinicians'
  note helper. Google reports 89.8 % on MedQA for it, above the general Gemma it was made from.
- It runs on [Featherless](https://featherless.ai/models/google/medgemma-27b-text-it): $0.265 in and $0.65 out per million tokens
  (read 1 January 2027), prepaid from $5, credit that does not expire, and a promise that prompts and answers are never stored
  ([pricing](https://featherless.ai/pricing)). The owner sets one secret, `AI_MEDGEMMA_API_KEY`. A company server can replace the
  service with `AI_MEDGEMMA_BASE_URL`, with no change in the code.
- On Gold and Platinum it thinks before it answers; the thoughts are cut out on the server and never shown or stored. The plans'
  table says exactly that, no more.
- Google's general free models stay second, for an owner who sets only that key.
- **Anthropic is closed** on the demo through the provider switch of the console, with the owner's decision as its reason.

A question costs about $0.0016 (3,000 tokens in, 1,300 out, thinking included), so $5 is roughly 3,000 questions. An estimate.

## Why not

- **MedGemma 2** is newer, but nobody sells it by the token yet; it needs a rented GPU by the hour.
- **A model of our own on the hosting**: shared hosting has no GPU.

## What it does not change

Medical training is not clinical validation. The licence and the model card say that its answers must not directly inform a
diagnosis or a treatment, that it was not evaluated for long conversations, and that its safety was evaluated mainly in English.
So the emergency rule, the fixed "see a clinician" rule, the product guard, the approvals and the reviewed articles all stay in
front of it, and Arabic answers have to be evaluated by clinicians before real people use it.

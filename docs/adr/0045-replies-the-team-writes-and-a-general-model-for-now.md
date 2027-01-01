# ADR 0045: Replies the team writes, and a general model that only chats, for now

Status: accepted (owner's decision, 1 January 2027). The replies work without any model. Gemini is wired and tested with stand-in
answers; **no real call has been made yet**, because no key exists.

## Context

The owner put the medical model of ADR 0044 aside (it needs about $5 up front) and asked for two things: Google's Gemini in its
place for now, so that the assistant chats; and a page in the console to say "when somebody says this, answer that".

Google's [terms for the Gemini API](https://ai.google.dev/gemini-api/terms) (effective 23 March 2026, read 1 January 2027) say:
*"You may not use the Services in clinical practice, to provide medical advice, or in any manner that is overseen by or requires
clearance or approval from a medical device regulatory agency."* On the free tier they add *"Do not submit sensitive, confidential,
or personal information"*, and Google may use what is sent to improve its products. So Gemini cannot simply take MedGemma's place.

## Decision

A message is answered in this order; the first that applies answers:

1. **An emergency**: the fixed advice to call 123. Nothing the team writes, and no model, comes before it.
2. **A reply the team wrote** (`app.assistant_replies`): whole words, Arabic spelling forgiven, the longest phrase wins.
   *In my words*: sent as written, no model, no quota, shown as "Reply from the app's team". When the message also shows signs that
   somebody should look at the wound, the fixed advice to have it seen is put in front.
   *In its own words*: an instruction for the model, under the safety rules, which it cannot change.
3. **Health, products, the person's record, private details**: a model that may see health, if one is on; otherwise the library of
   ADR 0038.
4. **Everything else**: any model that is on, Gemini included.

What keeps Gemini to step 4 is not its instructions:

- `modules/ai/scope.ts` reads every message with plain word rules before anything is sent. In doubt the message stays.
- Nothing else goes along: no health summary, no earlier message about health, not even the name given to the assistant.
- Its answer is read too: one that speaks of a dose, a medicine or how to treat something is thrown away, and the library answers.
- `GENERAL_ONLY` keeps it out of documents, summaries, clinicians' notes and the check of papers, and a trigger on
  `app.ai_route_candidates` refuses it there even to an administrator.

A reply whose own words speak of treatment is saved only with the name of the clinician who read it. Every change is in the audit
log with its words. Only who may manage the assistant (`ai.config.manage`) sees the page.

## Consequences

- One free key (`AI_GEMINI_API_KEY`) gives the demo a chatbot. MedGemma returns to the first place the day its key is set; nothing
  in the code changes.
- The word rules keep some harmless messages in the library ("a cold drink"). That is the side to be wrong on.
- Word rules can miss a way of speaking about health. Then the instructions and the check of the answer are what is left; this is
  one more reason why real people need the approvals of ADR 0009, a paid account, and a medical model.
- The app is for adults; Google's terms also rule out services directed at people under 18.

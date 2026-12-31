# ADR 0042 — Rewards for staying in the app

Status: accepted (test link). Every part is behind a flag and off by default.

## Context
After a first visit a patient and a nurse have each other's number, and the next one can be agreed outside. Then the patient has no
record, no refund and no review; the nurse has no proof of work; the app has no fee. A ban would not hold. Staying has to be worth
more than leaving, for both.

## Decision
1. **Only visits booked, paid and done here count** (`app.counted_visits`). The database counts them. The app shows what it is told
   and sends nothing that could be counted.
2. **Achievements** for patients, nurses and doctors (28 to begin with). Earned once, kept for ever, told as news once. Some carry a
   gift: a discount for one store order, used once, open for a set number of days. A gift is a row in `app.discounts` with a person on
   it, so the checkout keeps one way of working out a price, and only the best discount applies.
3. **What touches the health record or a review is a badge only.** A table constraint says so, not a screen: we do not pay for health
   data, and a paid review is worth nothing. A review of any number of stars counts the same.
4. **The nurse's bonus** comes by steps of finished visits in a calendar month, as a line in the earnings. A visit counts once its
   outcome can no longer change (24 hours, ADR 0040). Each step is given once a month, whoever asks at the same time.
5. **No money for a doctor's number of visits.** It would push towards visits nobody needs. Doctors get badges, the title and store
   gifts. Recommending a nurse (ADR 0041) earns nothing, for the same reason.
6. **Staying with the same person lowers the app's fee** by steps of visits within a year. The app gives up its own income; the
   clinician's price does not move. It is worked out in the database when the visit is booked, and the booking page shows it.
7. **Doctor and nurse of the month** come from the month's reviews of finished visits. One patient is one voice, the last one given.
   Three imagined average reviews are added to everyone, so five perfect ones do not beat forty excellent ones. At least five patients
   and an average of 4.5 are needed; when nobody has them there is no title. Decided once for a month. Nobody can be picked by hand;
   the owner can withdraw a title with a written reason, and nobody takes its place.
8. **None of this moves anybody in the search results** (ADR 0028). There is no ranking of people and no streak to lose.
9. **The address and phone of a home visit leave the clinician 24 hours after it.** They come back with the next booking.
10. **A finished visit now writes its earning.** Before this it did not appear on the earnings page. It is taken back when the outcome
    is corrected or the money is returned.
11. **The owner's page** (console, Rewards) changes every number, writes each change in the audit log, and puts what was given next to
    the fees of the same month.

## Changed on 1 January 2027: what is given is the owner's decision
The first version put figures on the test link: store discounts, a nurse's bonus in pounds, a lower fee. The owner took them out: a
discount in the store every time is not something the business can live on, and what each reward is will be decided when it is time.
- **Achievements stay. Nothing is given for them.** No achievement has a gift by default (migration 0052), the bonus is closed and has no
  steps, the fee has no steps, and `db:open-demo` sets none. The app promises nothing: no page speaks of gifts until there is one.
- **Staying is an achievement too:** a month and half a year with us, and three months in which visits went through the app (for a
  clinician: at least four visits in each). They are 37 now.
- **What exists and waits for a figure:** a store discount per achievement, steps for the nurse's bonus, steps for the lower fee. The
  console says "Not decided" next to each achievement.
- **Named by the owner, not built:** money off a doctor or nurse visit, and a week of Gold or Platinum. To weigh then: the app's income
  from a visit is only the patient's fee, so money off a visit is paid by the app; a free week costs little, but on the phones a
  subscription is bought through Apple and Google, so it has to be granted by us without touching a store subscription.

## Limits
- The app's only income from a visit is the patient's fee, so whatever is given must be set against
  it. What the payment company takes is not in the sums.
- A bonus is written in the earnings. No payout is connected yet, for bonuses or for visits.
- "Doctor of the month" is a statement in public about a doctor. Check it against the syndicates' rules on advertising before launch.
- Hiding an address does not stop two people who already exchanged numbers. It is one reason less, not a wall.
- News is shown in the app. A message to a closed phone needs push notifications.

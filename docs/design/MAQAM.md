# Design rules for Dress My Wound | غير لي

Our working version of the owner's MAQAM design language, reduced to what this product needs. The decision and its reasons are in ADR 0029. Colours, sizes and shapes live in `packages/tokens`; this page says how to use them.

## Before drawing a screen
1. What is the one thing this person came to do here? It gets the gauze button. One per screen.
2. What do they need to see to do it? That comes first, in their words.
3. Everything else is a row under a heading, or on another screen.

## Layout
- Order: wall or title → the one action → the person's own data → everything else → ads.
- `Section` (heading) with `Rows` (hairlines). A box (`Pad`, `Card`) only for something that is an object by itself: a health file, a product, a day. Never a box in a box.
- Spacing steps: 4 8 12 16 20 24 32 40 48 64. Corners: 10–12 fields and buttons, 14–18 pads.
- Touch targets are at least 44 points. Content is at most one phone column wide, also on a computer.
- An empty state says what will appear here and offers the way to start.

## Colour
| | Meaning |
|---|---|
| Navy | Text, structure, selected |
| Orange | Gauze, the one action, where you are |
| Ivory | Paper (light), ink (dark) |
| Green, amber, red, blue | Clinical and system states only, in `Badge` and `Notice` |

- Text on orange is navy, never white. Orange text on paper uses `accentText`.
- Dark theme: navy grounds only. If a second hue appears, it must carry a state.
- Colour never carries meaning alone: there is always a word or an icon.

## Gauze
- `Sweep`: one wide strip across a wall, never behind small text or numbers.
- `RollButton`: the main action. `Portrait`: the frame of a person. The tab bar strip: where you are.
- Do not add a fifth use without changing ADR 0029.

## Words
- Buttons start with a verb: "احجز طبيبًا", "سجّل قراءة". Titles name the content.
- Simple standard Arabic, no gendered address where it can be avoided, numbers in the reader's digits.
- The product is "غير لي". No letter-spacing on Arabic, no capitals for emphasis.

## Motion
120–180 ms for a press, 180–350 ms for things that appear, the opening once per start. With "reduce motion" on, or the switch in the app off, things appear without moving. Rules for movement, page shapes and the tornado: [ADR 0032](../adr/0032-movement-and-waiting.md).

## Not used
Arches, stars, domes, crescents, lattice; gradients, glass, glow, floating shadows, pill buttons, emoji as icons, photos of invented patients or clinicians, ratings or offers that are not real.

## Check before finishing
Arabic and English · light and dark · 320 and 1280 wide · largest text size · empty, loading, error · keyboard and screen reader names · contrast test (`pnpm --filter @ghayarly/tokens test`).

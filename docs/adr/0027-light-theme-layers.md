# ADR 0027 — Light theme: cool canvas, white cards, one navy card

- Status: accepted (2026-12-25), after the owner reported that the light theme looks very bad.
- Code: `packages/tokens/src/index.ts` (`lightColors`, `heroColors`), `apps/mobile/src/providers/theme.tsx` (`HeroTheme`),
  `apps/mobile/src/ui/Card.tsx`, `Pressable.tsx`.
- Tests: `packages/tokens/test/contrast.test.ts` (WCAG pairs of light, dark and navy card; separation of the layers).

## Context
The light theme put pale blue, yellow, violet and beige tints next to each other on a beige canvas. All of them had the
same visual weight, so nothing looked important and the screens looked washed out. Buttons that should share a row
equally hugged one side, because `flex: 1` never reached the outer pressable view.

## Decision
1. **Three clear layers**: a cool light-grey canvas, white cards on it, and one sunken tone for tracks and icon tiles. The
   layers must stay measurably apart; a test checks it.
2. **One navy card per screen** for the most important thing there (today, earnings, rating). Everything inside it reads its
   colours from `HeroTheme`, so buttons and labels stay readable without special cases.
3. **Tints only carry meaning** (success, warning, danger, demo). They are not used as decoration.
4. The approved identity does not change: name, logo, navy and orange are the same. The dark theme does not change.

## Consequences
- New screens use `Card tone="hero"` at most once. Text colours come from `useTheme()`, never from constants.
- Contrast stays at WCAG AA or better for every pair in the token test.

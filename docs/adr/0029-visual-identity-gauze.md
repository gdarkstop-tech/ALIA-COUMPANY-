# ADR 0029 — Visual identity: letters and gauze

- Status: accepted (2026-12-25). Supersedes ADR 0027 and the emblem supplied on 2026-10-28. The owner approved the logo, the letter with the dressed hand, and the colours in review rounds in December 2026.
- Code: `packages/tokens/src/{index,brand,mark,mark-artwork,gauze-pen,icons}.ts`; `apps/mobile/src/ui/brand/*`; `apps/admin/src/components/brand.tsx`; `scripts/brand/*`.
- Rules for new screens: `docs/design/MAQAM.md`.
- Tests: `packages/tokens/test/*` (contrast in both themes, gauze geometry, mark, typography); `scripts/release/check.ts` (icon formats).

## Context
The first look was generic and the light theme read as washed out. The owner asked for something that says "wound dressing" at first sight, in dark blue and orange, Arabic and medical, with nothing religious or folkloric, and simple enough to use without an explanation.

## Decision
1. **One idea: gauze.** The mark, the main button, the frame around a person, the active tab and the sweep across a wall are all a strip of orange or ivory gauze. Nothing else is decorative.
2. **One mark.** `غير لي` drawn with a strip of gauze that carries "Dress My Wound"; the dressed hand is the icon. Both are built from outlines by `scripts/brand/build-mark.py`.
3. **Opening.** The app opens on the letter غ (D in English) with the dressed hand in it. The hand leaves, the sentence takes its place and the two buttons appear. The native splash is the same hand on the same navy, so nothing flashes.
4. **Each role has its own wall**: navy for doctors, orange for nurses, ivory for patients, white with an orange hem for the store.
5. **Dark is one family of navy.** Orange is the only other colour and means: the gauze, what to press, where you are. Notices keep their colour in the icon and the title.
6. **The same order for everyone.** The bar is home, my work or health, appointments or earnings, store, account. Buttons say what they do. Every part of a screen has a heading.
7. **Type:** Alyamama for everything, one Arabic-first family, no letter-spacing on Arabic. **Icons:** one outline set (Lucide), one path each.

## Consequences
- `radii.pill`, shadows, gradients, glass and emoji icons are not used in new screens.
- The TetraSol logo is never redrawn or recoloured, and sits on a light plate on dark surfaces.
- The mark has not been through a trademark search. That is needed before it is registered or printed.
- Checked in Chromium only. No phone or emulator has shown these screens yet.

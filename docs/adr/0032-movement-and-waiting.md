# ADR 0032 — Movement and waiting

- Status: accepted (2026-12-31). Asked for by the owner: many careful animations in My Health and on the other pages, a switch for people with slow phones, the TetraSol tornado as the loading sign, and page shapes ("skeletons") when something takes long.
- Code: `apps/mobile/src/ui/motion/*` (the only place that names curves and timings), `ui/Skeleton.tsx`, `ui/BrandLoader.tsx`, `ui/brand/Details.tsx`, `features/health/{BloodDrop,scenes}.tsx`, `features/MotionRow.tsx`; console: the end of `apps/admin/src/app/globals.css`.
- Tests: `e2e/tests/flow-l-motion.spec.ts` (automated browser; no phone has been measured).

## Decision
1. **What is on the screen after a movement is what would be there without it.** A movement only describes where a piece comes from. Switched off, interrupted or unsupported, the piece simply stands in its place.
2. **Movement shows what the thing is.** Blood falls into the drop and the type appears; pills roll out of their bottle; pollen flies to the gauze; a stitch closes a cut. Quiet pages (working hours, booking settings, appointments, shared records, profile) get one small gauze detail each and stay calm.
3. **A value is never wrong on the way.** Numbers do not count up and charts do not grow from zero through values that nobody measured: a recorded line is uncovered along its time.
4. **Nothing turns forever on a page that is ready.** Only the waiting signs repeat.
5. **One switch, and the phone wins.** "Movement and animations" stands in My Health and in the account, on this device only. When the phone asks for less movement, that decides, the switch is off and says why. Then only the two waiting signs fade slowly (opacity).
6. **Cheap for weak phones.** `transform`, `opacity` and the dash of a drawn line; no blur, no shadow, no layout is animated.
7. **Three steps of waiting.** From one part to another: the tornado alone. After 1.2 s the shape of the page stands behind or around it, with a light passing back and forth. After 7 s it says that the connection is slow. A page keeps its real title and everything already known.
8. **Nothing is claimed before it is known.** No "nothing left today", no status, no name and no role colours while the answer is on its way. The gate waits for the account.

## Consequences
- A new screen uses `Rise`, `Pop`, `Wipe`, `Draw`, `Scene` or a `LoadingScreen` shape; it does not write its own keyframes unless it is a picture.
- The TetraSol artwork is turned, never redrawn (`store/assets/official/tetrasol/README.md`).
- Frame rate on low-end Android phones is **not measured**. It belongs to the device part of the beta plan.

# Dependency and security audit

Run `pnpm audit` and `npx expo-doctor` (in `apps/mobile`) before every release candidate and after
dependency changes. Record the outcome here.

## 2026-12-23: advisories published since the last audit

`pnpm audit` went from 3 to 27 because new advisories were published. **One of them affected our sign-up.**

| Package | Where it runs | Effect on us | Action |
|---|---|---|---|
| `better-auth` 1.7.7 (GHSA-q747-mqgr-4gh7, high) | **API sign-in** | **Exposed, proven by a test:** a sign-up could store somebody else's phone number. The real owner, signing in by phone code, would have entered the attacker's account. No account was affected: there are no real users | Upgraded to 1.7.30. Migration 0034 clears unproved numbers and makes the database refuse them. Attack test in `auth.test.ts` |
| `ws` 8.21.3 (GHSA-37g9-w4hg-h9qr, high) | **API voice relay** | A connected client could exhaust the server's memory | Upgraded to 8.23.2 |
| `vite`, `cross-spawn`, `semver`, `terser`, `ws` 7, `minimatch` 11, `node-forge` | Build and test tools | Not shipped | Patched releases of the same major line |
| `domutils`, `css-what` (via `react-native-svg` → `css-select`) | Only the CSS-in-SVG part of the library, which the app does not import | None | Accepted: the fix is in a major version `react-native-svg` does not use yet |
| `decode-uri-component` 0.2.2, `minimatch` 10 (ESLint) | See the table below | Unchanged | Accepted, tracked |

After: 0 critical, 3 high, 10 moderate, 0 low; all are the accepted rows. Tests: 535 passed.
**Lesson:** run `pnpm audit` again on the day of every release, not only when dependencies change.

## 2026-11-25 — Phase 9 M1

**Expo SDK 57 patch updates (8)** applied with `npx expo install --fix`, after reading each
package's official changelog on the `sdk-57` branch of github.com/expo/expo:

| Package | From → to | Changelog content |
|---|---|---|
| `expo` | 57.0.31 → 57.0.34 | bug fixes: `expo/fetch` keeps an explicit `Content-Type` with a Blob body; iOS `Response.text()` / `.arrayBuffer()` settle when a request fails after the response arrived |
| `expo-router` | 57.0.29 → 57.0.32 | bug fixes: redirects keep dynamic segments and query strings; `<Link>` keeps search params / hash with parentheses; web back after `setParams` |
| `expo-constants`, `expo-linking`, `expo-splash-screen`, `expo-image-picker`, `expo-dev-client`, `@expo/metro-runtime` | patch | version alignment only (no listed changes) |

No breaking changes, no major-version upgrade. Result: `expo-doctor` **21/21**.

**Advisories** (`pnpm audit`, before → after): 32 (9 high, 13 moderate, 10 low) → 3 (1 high, 2 moderate).

| Package | Where it runs | Action |
|---|---|---|
| `fast-uri` 3.1.8 / 4.2.2 (4 advisories each line: scheme spoofing, host confusion, path equivalence, scheme injection) | **API runtime** (Fastify's ajv compiler) | Fixed: workspace override to the patched 3.1.9 and 4.2.3 |
| `node-forge` 1.4.0 (19 advisories) | Expo CLI only (dev-server certificates); not in the app or the API | Fixed: override to 1.4.3 |
| `decode-uri-component` 0.2.2 (2: DoS on malformed percent-encoding) | App, via `expo-router` → `query-string` 7 | **Accepted, tracked.** The fix exists only in 0.5.x, which is ESM-only and breaks `query-string` 7's `require`. Impact is limited to the user's own device parsing a crafted link (denial of service of their own app, no data exposure). Re-check when `expo-router` moves to a newer `query-string`. |
| `minimatch` 10.2.6 (1: DoS via glob amplification) | ESLint only (development) | Accepted: not shipped; fixed in a major release ESLint does not use yet |

Overrides live in `pnpm-workspace.yaml` with the advisory IDs. Releases newer than a few days were
avoided where an older patched release exists (`fast-uri` 4.2.4, `node-forge` 1.4.4 were one and two
days old).

Regression after the changes: typecheck 8/8, lint 8/8, unit + API tests 505/505.

**Local test note:** after a lockfile change, run `rm -rf node_modules/.vitest-cache` before
`pnpm test` — the parallel test runs share Vite's cache in the hoisted `node_modules` and race to
clear it (`ENOTEMPTY`). A clean CI checkout has no cache and is not affected.

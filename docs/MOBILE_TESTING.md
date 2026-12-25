# Mobile testing

What is tested, how to run it, what was actually run, and what still needs a device or the real backend.

Last reviewed: 2026-12-24.

**Contents:** [Quick reference](#quick-reference) · [Results to date](#results-to-date) · [Strategy](#strategy) · [Suites](#suites) · [Web baseline vs mobile](#web-baseline-vs-mobile) · [Writing tests](#writing-tests-here) · [What needs a device or the real backend](#what-needs-a-device-or-the-real-backend) · [Manual test plan](#manual-test-plan-dev-environment) · [End-to-end tests](#end-to-end-tests) · [Known test-infrastructure notes](#known-test-infrastructure-notes)

## Quick reference

```bash
npm test                    # Jest: all unit and component tests (under a minute)
npm run test:watch          # watch mode
npm run typecheck           # tsc --noEmit (strict, no DOM lib)
npm run lint                # ESLint (no-console is an error in app code)
npm run verify:env          # DEV / PROD / LOCAL configuration matrix + real `expo config` runs
npm run verify:env:rules    # the same rules only (about a second)
npm run verify:source       # forbidden APIs, confined call sites, no tracked secrets, mobile-only tree
npm run doctor              # expo-doctor
npx expo install --check    # SDK-aligned dependency versions
```

Full pre-release gate: `npm run typecheck && npm run lint && npm test && npm run verify:env && npm run verify:source`.

`verify:env` and `verify:source` run in Node and need **Node 22.18+** (native TypeScript support); `.node-version` pins 22.

## Results to date

Everything below was actually run on 2026-12-24 (Windows 11, Node 24). Nothing was run on a device or emulator.

| Check | Result |
|---|---|
| `tsc --noEmit` | clean |
| `eslint . --max-warnings=0` | clean |
| Jest | **38 suites, 503 tests, all passing** (also passing with `--runInBand`) |
| `verify:env` | 44 rule checks + 3 successful and 4 refused real `expo config` builds: pass |
| `verify:source` | all checks pass; the checker was proven to fail by planting six violations |
| `expo-doctor` | 20 / 20 checks passed |
| `expo install --check` | dependencies up to date for SDK 58 |
| `expo export` (Android and iOS) | both Hermes bundles built (3,883 and 3,888 modules, about 7 MB each) |
| `expo prebuild --platform android` | DEV, PROD and LOCAL generate correct projects (application id, scheme, `allowBackup=false`, cleartext only in LOCAL); needed the Windows workaround |
| Android Gradle build, emulator / device run | **not run** |
| iOS prebuild, Xcode build, simulator / device run | **not run** (needs macOS or EAS) |
| Real Cognito / Google sign-in, real API calls | **not run** |
| Accessibility audit with TalkBack / VoiceOver | **not run** |

## Strategy

| Layer | Tooling | What it proves |
|---|---|---|
| Pure logic | Jest | business rules: targets maths, reporting-date rollover, listing / pagination, claim validation, URL and filename rules, guards, redirect allowlist, config rules |
| Services | Jest with injected fakes | session manager, OAuth request, token endpoint handling, account API, document orchestration: no network and no native module needed |
| Providers and hooks | RNTL `renderHook` / `render` | AuthProvider lifecycle, cache policy, theme persistence |
| Screens | RNTL (accessibility queries) | each screen's loading / error / empty / success states, navigation calls, no invented data |
| Build and repo rules | Node scripts | environment isolation, no mocks or bypass in runtime code, mobile-only tree, no tracked secrets |
| Device / integration | manual (below) | everything that needs native modules, the browser, or the real backend |

Mocks exist only in tests: `tests/setup.ts` (in-memory SecureStore, `expo-router`, logger, per-test QueryClient cleanup) and `tests/helpers/*`. There is no mock or sample-data mode in the app.

## Suites

| Area | Tests |
|---|---|
| Config: `envRules` (55), `env` (7), `capabilities` (3) | 65 |
| Auth core: `sessionManager` (34), `idTokenClaims` (30), `cognitoOAuth` (12), `studentAccountApi` (18) | 94 |
| Auth app layer: `AuthProvider` (30), `guards` (16), `redirectIntent` (31), `LoginScreen` (15), `AccountStatusScreen` (6) | 98 |
| Onboarding: `SignupScreen` (9), `VerifyPhoneScreen` (7), `signup` validation (9), `phoneVerification` (2), `useResendCountdown` (2), `onboardingDraft` (10) | 39 |
| Dashboard: `HomeScreen` (9), `useStudentDashboard` (6), `reportingDate` (7), `targets` (17), `TargetProgressCard` (12) | 51 |
| Applications: `ApplicationsScreen` (10), `ApplicationDetailsScreen` (20), `listing` (21) | 51 |
| Profile and notifications: `ProfileScreen` (10), `studentProfile` (12), `profileSharesDashboardCache` (4), `NotificationsScreen` (2) | 28 |
| Documents and URLs: `documentService` (25), `webUrl` (11) | 36 |
| Platform plumbing: `secureStorage` (8), `studentService` (17), `ThemeProvider` (6), `useSingleFlight` (3), `logger` (3), `formatDate` (4) | 41 |
| **Total** | **503** |

Notable behaviours pinned by tests: no request unless the account is ACTIVE; separate cache entry per student; one dashboard request shared by Home, Applications, Profile and Details; a different student never sees the previous student's data while loading; offline cold start shows a retryable screen (not login); a rejected refresh token signs out but a transient failure does not; double taps cannot start two sign-ins or two registrations; registration is never auto-retried after a network failure; a bad phone number is explained on blur; an empty document allowlist blocks every document.

## Web baseline vs mobile

The web app had **32 test files / 315 tests** (`vitest`, recorded at commit `989e499`). The mobile suite has 38 suites / 503 tests. No business-rule test was dropped without a replacement:

| Web test(s) | Mobile |
|---|---|
| `envRules`, `env` | ported: `envRules.test.ts`, new `env.test.ts` |
| `schemas`, `signupFlow` | `signup.test.ts`, `SignupScreen.test.tsx`, `VerifyPhoneScreen.test.tsx` |
| `studentAccountApi`, `onboardingDraft`, `phoneVerification`, `useResendCountdown` | ported (same names, in `services/` / `features/onboarding/`) |
| `AuthProvider` + `cacheIsolation` | `AuthProvider.test.tsx` (extended) |
| `authService`, `amplifyConfig`, `AuthCallbackPage` | replaced by `sessionManager`, `cognitoOAuth`, `idTokenClaims` tests (Amplify no longer exists) |
| dashboard / applications / details / profile / notifications page tests, greeting and refetch-error tests | `*Screen.test.tsx` equivalents |
| `StudentProfileCaching` | `profileSharesDashboardCache.test.tsx`, `useStudentDashboard.test.tsx` |
| `reportingDate`, `targets`, `studentProfile`, `formatDate`, `TargetProgressCard`, `ThemeProvider`, `guards` | ported |
| `OtpInput` | **not ported**: the OTP UI does not exist (phone verification is unavailable); `useResendCountdown` is kept for later |
| `navigation` (router links) | **not ported**: native tabs / stack; guards and deep-link rules are covered, tab behaviour needs a device |

New with no web equivalent: documents (25), claim validation (30), secure storage (8), single-flight (3), URL safety (11), capabilities (3), logger (3).

## Writing tests here

- React Native Testing Library v14: `render`, `renderHook`, `fireEvent`, `act` are **async**: always `await` them. An un-awaited `fireEvent` leaves an overlapping `act` that corrupts later tests.
- `toHaveTextContent('x')` is an **exact** match; use a regex for substrings. `getByRole` only matches `accessible` elements.
- `jest.mock` factories cannot reference out-of-scope variables. Shared fakes live in `tests/helpers/*` and are loaded with `require('@/../tests/helpers/…')` (see `authMock.ts`, `fakeSession.ts`).
- Render screens with `renderScreen()` (theme, safe area, query client) and build data with `makeDashboard()` / `makeApplication()`.
- Every `QueryClient` created in a test is cleared automatically after each test (`tests/setup.ts`); without that, gc timers keep Jest workers alive.
- Test files may use `require()`; app code may not mock anything.

## What needs a device or the real backend

These behaviours cannot be proven by Jest. Each is untested until someone runs it.

**Needs a device or emulator**

- Chrome Custom Tabs / `ASWebAuthenticationSession` actually returning to `<scheme>://oauthredirect`, including cancel and the system back gesture.
- SecureStore on a real Keychain / Keystore: persistence across app kill and reboot, behaviour with no screen lock, and `WHEN_UNLOCKED_THIS_DEVICE_ONLY` after a restore.
- Document handling (`nativeDocumentDeps.ts`): streaming download to the private cache, the 20 MB cap, redirects, the share sheet, deletion afterwards. Blocked today because the backend returns no document URLs and the allowlist is empty.
- Android back button and iOS swipe-back through the native stack; tab bar behaviour.
- AppState: foreground re-check, midnight rollover timer after the phone slept, query pause in the background, connectivity changes.
- Layout and accessibility: small and large phones, safe areas / notch / edge-to-edge, dark mode, text scaling (capped at 1.6x), TalkBack and VoiceOver reading order and labels, 44 pt touch targets, keyboard avoidance on the signup form.
- Release builds: splash screen, icons, config screen when misconfigured, `__DEV__`-only logging staying silent.

**Needs the real backend / Cognito**

- The three assumptions in [`MOBILE_AUTHENTICATION.md`](MOBILE_AUTHENTICATION.md#open-assumptions-to-confirm-on-dev): nonce echoed, API accepts the mobile client, return from the browser.
- `GET /auth/me` for each state (active, pending, unregistered, restricted), `POST /students/register`, `GET /student/applications` with a real token.
- Behaviour with a revoked or expired refresh token; Cognito refresh-token rotation if enabled.

## Manual test plan (DEV environment)

Prerequisites: a DEV build with the DEV mobile Cognito client registered for `hiremebot-dev://oauthredirect` and `hiremebot-dev://signout`, and the API authorizer accepting that client. Use one student that is ACTIVE, one new Google identity, and (if available) one pending and one suspended account.

| # | Scenario | Expected |
|---|---|---|
| 1 | Cold start, never signed in | Splash, then Login. Sign in with Google (Terms / Privacy show "being finalized") |
| 2 | Tap Continue with Google, cancel the browser | Back on Login, no error screen |
| 3 | Sign in as an ACTIVE student | Home with real numbers; greeting uses the backend first name |
| 4 | Kill the app, reopen | Straight to Home (session restored), no browser |
| 5 | Sign in with a new Google identity | Signup form, then Verify Phone shows "unavailable" and Continue, then Home or Account status |
| 6 | Kill the app mid-signup, reopen within 30 minutes | Resumes with the same name / phone; after 30 minutes the draft is gone |
| 7 | Pending / suspended account | Account status screen; no student tabs reachable by back or deep link |
| 8 | Applications: search by company and title, paginate, open one | Same data as Home; no extra request (check the backend log) |
| 9 | Application details: View Job Posting | Opens in the system browser |
| 10 | Pull to refresh on Home, Applications, Profile | One request; spinner ends; errors show Retry |
| 11 | Airplane mode, then open the app cold | Account status with Try again (not Login); reconnect and retry succeeds |
| 12 | Put the app in the background for over 30 s, return | `/auth/me` is re-checked; suspend the account server-side and confirm the next return shows Account status |
| 13 | Leave the app past midnight (America/Chicago), open it | Dashboard refreshes to the new date |
| 14 | Sign out, then sign in with a **different** Google account | Browser lets you choose the account; no data from the first student appears at any point |
| 15 | Sign out while offline | Local sign-out completes immediately; no crash |
| 16 | Deep link `hiremebot-dev://application/<id>` signed out, then sign in | Login first, then the application (if it exists); `hiremebot-dev://application/abc` shows not found |
| 17 | Light, dark and system themes; set the system font to the largest size | Readable, nothing clipped; the choice survives a restart |
| 18 | TalkBack / VoiceOver pass over Login, Signup, Home, Applications, Profile | Every control labelled; focus order matches visual order |
| 19 | Rotate the phone | Layout is portrait only |
| 20 | Documents (once the backend returns URLs and the allowlist is set) | PDF opens in the browser; DOCX downloads and opens the share sheet; the temp file is gone afterwards; an expired link shows the refresh message |

## End-to-end tests

**Not written yet.** The project owner chose to test locally first and add end-to-end cases afterwards, so `tests/e2e/` does not exist (Jest already ignores that path). When added, [Maestro](https://maestro.mobile.dev) is the intended tool; the manual plan above is the list of flows to automate first (1, 2, 3, 4, 8, 11, 14).

## Known test-infrastructure notes

- **Jest worker warning.** A parallel `npx jest` run prints "A worker process has failed to exit gracefully", although all tests pass. `npx jest --runInBand` exits on its own with code 0 and no open-handle message, so no handle is leaked; the cause is not identified (it appears when the profile suites share a worker with another suite). It does not affect results.
- **CPU contention.** Running Jest at the same time as `tsc` or ESLint on a busy laptop can push screen tests past a slow timeout. `jest.config.js` sets `testTimeout` to 20 s; run the gates one after another.
- **Windows and `expo prebuild`.** See [`MOBILE_ARCHITECTURE.md`](MOBILE_ARCHITECTURE.md#8-android-and-ios-development) (`npm run android:win`).
- Tests never touch the network: all HTTP is injected or mocked, and the real `fetch` is never called.

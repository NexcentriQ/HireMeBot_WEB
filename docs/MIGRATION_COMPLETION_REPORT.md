# Mobile migration: completion report

Migration of the student web app (React / Vite PWA) into a standalone Expo / React Native / TypeScript app for Android and iOS, on the local branch `mobile`.

Report date: 2026-12-24. Source baseline: commit `989e499` (`master`, `develop` and their remotes). Nothing has been pushed.

**Contents:** [Summary](#summary) · [Verification levels](#verification-levels) · [Definition of done](#definition-of-done) · [Feature-parity matrix](#feature-parity-matrix) · [Features not migrated](#features-not-migrated) · [Architectural deviations](#architectural-deviations) · [Final branch validation](#final-branch-validation) · [The 26-point report](#the-26-point-report)

## Summary

The web app was replaced with a mobile-only app. All student workflows that worked on the web are implemented natively; the ones that did not work on the web (SMS phone verification, notifications, profile editing, job-status tiles) are shown honestly as unavailable and are not faked.

**What has been verified.** TypeScript, ESLint, 503 Jest tests in 38 suites, a configuration matrix for LOCAL / DEV / PROD (including real `expo config` runs), a source-rules checker, `expo-doctor`, SDK dependency alignment, Android and iOS JavaScript bundle exports, and Android native-project generation for all three environments. Every one of these was actually run, on 2026-12-24.

**What has not been verified, and matters most:**

- The app has **never run on a device or an emulator.** No Android Gradle build, no iOS prebuild or Xcode build.
- **Sign-in has never been attempted against real Cognito or Google**, and no real API call has been made. The mobile Cognito app clients do not exist yet.
- No screen-reader (TalkBack / VoiceOver) audit, no on-device performance measurement.
- End-to-end (Maestro) tests were **not written**: you chose to skip that phase and test locally first.

**Release verdict: not ready for public release.** Nine blockers are open (point 23 below and [`APP_STORE_READINESS.md`](APP_STORE_READINESS.md)); the first two are store-policy requirements that need backend and AWS work (account deletion, Sign in with Apple).

**Next steps, in order.** (1) Create the DEV mobile Cognito client and register the callback URLs ([`BACKEND_CHANGE_REQUIREMENTS.md`](BACKEND_CHANGE_REQUIREMENTS.md) C1–C4, B1). (2) Put the three Cognito values in `.env.local` and run the app on an emulator. (3) Work through the manual test plan in [`MOBILE_TESTING.md`](MOBILE_TESTING.md#manual-test-plan-dev-environment). (4) Only then write the end-to-end tests.

## Verification levels

The five levels below are used throughout. A criterion is graded at the highest level for which there is evidence, and never higher.

| Level | Meaning | Evidence accepted |
|---|---|---|
| **Implemented** | The code exists and type-checks | The source |
| **Locally verified** | Automated tests or static checks that ran on a development machine pass | Command output from this session |
| **Integration verified** | Works against the real Cognito, Google and backend | A DEV run with a real account. **None yet.** |
| **Device verified** | Works on a real Android or iOS device or emulator | A device run. **None yet.** |
| **Ready for public release** | Store requirements met and a release build tested | **No.** |

Component tests render screens with React Native Testing Library against in-memory test doubles. That is *locally verified*; it says nothing about layout, gestures, keyboard handling, the system browser or the secure store on a device.

## Definition of done

Criteria are taken from the migration brief. "Highest level" is the highest level reached; a dash means not reached.

### Mobile-only architecture

| Criterion | Highest level | Evidence / caveat |
|---|---|---|
| One standalone Expo / React Native app, one shared codebase for Android and iOS | Locally verified | `app.config.ts` sets `platforms: ['ios','android']`; `verify:source` passes |
| Strict TypeScript | Locally verified | `tsc --noEmit` clean; the mobile `tsconfig` excludes the DOM lib, so a browser API fails type checking |
| Native components and native navigation | Implemented, locally verified in JS | Expo Router (native stack and tabs); 503 tests. Not seen on a device |
| No web app, Vite, React DOM UI, React Router DOM, WebView wrapper, PWA, web build, monorepo | Locally verified | `verify:source` (declared dependencies, forbidden files and imports); no `react-dom` modules in the Android bundle. Note on `react-dom` / Radix under [deviations](#architectural-deviations) |

### Functionality

| Criterion | Highest level | Evidence / caveat |
|---|---|---|
| Existing supported student workflows migrated | Locally verified | Screen and logic tests; inventory in [`MOBILE_MIGRATION_AUDIT.md`](MOBILE_MIGRATION_AUDIT.md) |
| Native authentication | Implemented, locally verified | 106 auth-core tests and 30 provider tests with fakes. **Never run against real Cognito** |
| Native onboarding | Locally verified | Signup, verify-phone and account-status tests |
| Backend API contracts preserved | Locally verified | The three endpoints are called as the web app called them; contract tests on the real service code with a fake `fetch`. **No real API call made** |
| Dashboard uses actual backend data | Implemented | No mock mode exists in any build (`verify:source`, bundle scan). Real data **not yet seen** |
| Application listing and details | Locally verified | 21 listing, 10 list-screen and 20 details-screen tests |
| Profile preserved | Locally verified | 10 screen and 12 selector tests |
| Authorized document handling | Implemented, locally verified | 25 tests. The backend does not return document URLs yet, so the feature is hidden |
| Deferred functionality accurately represented | Locally verified | Notifications, phone verification, profile editing and status tiles show "coming soon" / "unavailable"; tests assert no OTP and no fake data |

### Security

| Criterion | Highest level | Evidence / caveat |
|---|---|---|
| Secure credential storage | Implemented, locally verified | Refresh token in SecureStore only (device-bound); access/ID tokens in memory. Tested with a fake store; the real Keychain / Keystore was **not exercised** |
| Correct OAuth implementation | Locally verified | PKCE S256, state, nonce, exact redirect URI, system browser. Not run against real Cognito |
| Cognito client validation | Implemented | Access- and ID-token checks coded and tested. Depends on the mobile client (C1) existing |
| Strict environment separation | Locally verified | `verify:env`: 44 rule checks, 3 successful and 4 refused real `expo config` builds |
| Backend authorization preserved | Not verified | No backend change was made; whether the authorizer accepts the mobile client is **unverified** (B1) |
| Cache isolation | Locally verified | Per-student keys; cleared on sign-out and account switch (tests) |
| No exposed secrets | Locally verified | `verify:source`; bundle scan found no secret markers; configuration is public values only |
| No runtime fake authentication / production bypass | Locally verified | `verify:source`, tests, bundle scan; removed variables fail the build |
| No sensitive logging | Locally verified | Redacting logger (3 tests); `verify:source` rejects interpolating tokens, codes or URLs into log calls |
| Secure deep linking | Locally verified | Return paths and `/application/<id>` pass an allowlist (31 redirect-intent and 16 guard tests). Not tried with a real link on a device |

### Quality

| Criterion | Highest level | Evidence / caveat |
|---|---|---|
| Business-rule tests preserved or adapted | Locally verified | Web: 32 files / 315 tests. Mobile: 38 suites / 503 tests ([`MOBILE_TESTING.md`](MOBILE_TESTING.md#web-baseline-vs-mobile)) |
| Native mobile tests | Locally verified | Jest + React Native Testing Library. **Maestro end-to-end tests not written** |
| Type checking | Locally verified | clean |
| Dependency compatibility | Locally verified | `expo-doctor` 20/20; `expo install --check` up to date |
| Mobile builds verified where possible | Partly | JavaScript bundles exported for both platforms; Android native project generated for DEV / PROD / LOCAL. **No Gradle, Xcode or iOS prebuild** |
| No known critical regressions | Not claimed | Nothing is known, but nothing has run on a device |
| Obsolete web dependencies removed | Locally verified | 28 removed; `verify:source` bans their return |

### Build and deployment

| Criterion | Highest level | Evidence / caveat |
|---|---|---|
| Expo configuration | Locally verified | `expo-doctor` 20/20 |
| Android configuration | Partly verified | Generated manifest checked per environment (application id, scheme, `allowBackup=false`, cleartext only in LOCAL, unused permissions removed). Not compiled |
| iOS configuration | Implemented | Bundle id and scheme set. **Info.plist was not inspected** (iOS prebuild needs macOS) |
| EAS build profiles | Implemented | `eas.json` has `development`, `preview`, `production`. **No build was run** and no EAS project exists yet |
| DEV and PROD isolated | Locally verified | Different application ids, schemes, names and hosts; mismatches fail the build |
| Existing web deployment unaffected | Locally verified | `master` and `develop` (the branches the web app deploys from) are unchanged. Cloudflare settings were not inspected |
| External configuration documented | Done | [`BACKEND_CHANGE_REQUIREMENTS.md`](BACKEND_CHANGE_REQUIREMENTS.md) |
| Store-release blockers identified | Done | [`APP_STORE_READINESS.md`](APP_STORE_READINESS.md) |

## Feature-parity matrix

Android and iOS share one codebase, and neither has been run on a device, so one status column covers both platforms. Status categories:

- **Implemented and verified**: behaviour decided entirely by code in this repository and covered by automated checks that ran (rules, validation, calculations, configuration).
- **Implemented but not integration-tested**: the code exists and its logic is tested, but correctness also depends on real Cognito, the real API, the OS or a device, none of which has been exercised.
- **Requires external configuration**, **Requires backend implementation**, **Deferred**, **Blocked**: as named.

| Feature | Original web app | Mobile status | Notes |
|---|---|---|---|
| Google sign-in through Cognito | Hosted UI redirect (Amplify) | Implemented but not integration-tested; **requires external configuration** | System browser, PKCE S256, state and nonce checks. Needs mobile client and callback URLs (C1–C4) and API authorizer acceptance (B1) |
| Session restore and token refresh | Amplify, `sessionStorage` | Implemented but not integration-tested | Refresh token in SecureStore; single-flight refresh; offline cold start shows an error, not login |
| Sign-out | Amplify sign-out | Implemented but not integration-tested | Clears locally, revokes the token, ends the Hosted UI session |
| Account-state routing and guards (none, unregistered, pending, active, restricted, error) | Route guards | Implemented and verified | Pure rules plus provider tests; the backend decides state, nothing is trusted from storage |
| Foreground revalidation of the account | Tab refocus | Implemented but not integration-tested | At most every 30 s; OS foreground events simulated in tests |
| Signup form: names, terms, phone formatting | Implemented | Implemented and verified | Zod validation; country picker; libphonenumber |
| Registration (`POST /api/v1/students/register`) | Implemented | Implemented but not integration-tested | Never auto-retried after a network failure (as on the web) |
| Interrupted signup / reconnect Google | Implemented | Implemented but not integration-tested | Draft kept 30 min in SecureStore, bound to the signed-in identity |
| Phone verification | Unavailable by design | **Deferred** | No SMS provider (B7). No fake OTP; phone stored unverified |
| Account status screens (pending, restricted, conflict, error) | Implemented | Implemented but not integration-tested | Retry and sign-out actions |
| Home: greeting, statistics, today / month targets, weekly chart | Implemented | Implemented but not integration-tested | Target maths and reporting-date rollover are **implemented and verified** |
| In Review / Interviews / Offers / Rejected tiles | "Coming soon" previews | **Deferred** | Backend returns no such data |
| Applications: list, search across all pages, pagination | Implemented | Implemented but not integration-tested | Listing logic is **implemented and verified** (21 tests); real data and scroll performance not seen |
| Application details and job-posting link | Implemented | Implemented but not integration-tested | Link opens in the system browser after URL validation |
| Résumé and cover-letter documents | UI present, no URLs from backend | **Requires backend implementation** (B4) | Client code and 25 tests exist; the card is hidden until URLs are returned; the empty host allowlist blocks all downloads |
| Profile (read-only) | Implemented | Implemented but not integration-tested | Name, email and phone from the dashboard response, never from the token |
| Theme: system / light / dark | Implemented | Implemented and verified | Stored in SecureStore |
| Profile editing | "Coming soon" dialog | **Deferred** | No backend support |
| Notifications screen | "Coming soon" | **Deferred** | No data and no fake records |
| Push notifications | Not present | **Deferred** (B6) | Only a disabled capability flag; `expo-notifications` is not installed |
| Help / Privacy / Terms | Placeholder dialogs | **Requires external configuration** (E2) | Dialogs say "being finalized" until real URLs exist |
| Query cache policy (per student, 1 h fresh, 2 h GC, hourly refetch, midnight rollover, cleared on logout) | Implemented | Implemented and verified | In memory only |
| LOCAL / DEV / PROD isolation | Build-time guards | Implemented and verified | `verify:env` |
| Sign in with Apple | Not present | **Requires backend implementation** (B5) | Store requirement while Google sign-in is offered |
| In-app account deletion | Not present | **Requires backend implementation** (B3) | Store requirement |
| PROD environment end to end | Web PROD deployed | **Blocked** | `api.copilotnora.com` had no DNS record at the last check (2026-12-15); PROD mobile client does not exist |
| End-to-end (Maestro) tests | Not present | **Deferred** | Skipped at the owner's request |

## Features not migrated

| Item | Why |
|---|---|
| PWA: service worker, web manifest, install prompt, offline shell | Web-only. A native app is installed from the stores. The service worker never cached API responses or tokens, so nothing of value is lost |
| Cloudflare Pages hosting, `_headers`, `vercel.json`, the build-refusal script | Web hosting. Replaced by EAS Build |
| Runtime dev header `X-Dev-Student-Id` and any mock path | Removed on purpose: a runtime bypass is a security risk. The web app's own mock mode had already been removed in `989e499` |
| Amplify | Replaced by `expo-auth-session` and an in-repo session manager (your decision): Amplify's React Native default stores tokens in AsyncStorage, which the brief forbids |
| Web "no-flash" theme script and CSS variables | Replaced by native theme tokens |

According to the audit inventory, no web feature that worked has been dropped.

## Architectural deviations

None of these were hidden; each is a departure from the brief, or a place where the result is not exactly what it asked for.

1. **No end-to-end tests.** Phase 16 (Maestro flows) was skipped at your request. The brief asks for native mobile tests; the Jest + React Native Testing Library suites exist, the flows that need a device do not.
2. **`react-dom` and Radix packages are installed transitively, and four Radix modules are in the Android bundle.** They are not declared dependencies and the app never imports them (`verify:source` bans declaring `react-dom`, and a search of the source finds no import). `expo-router` depends on `@radix-ui/react-tabs` and `@radix-ui/react-slot` for its web implementation; their `react-dom` peer is installed, and `package.json` pins it to 19.3.0 with an npm `overrides` entry so it matches React. Measured on the Android bundle: **0 `react-dom` modules, 4 `@radix-ui` modules** (inferred to come through `expo-router`, the only package that depends on them). The iOS bundle was not scanned. No React DOM UI is rendered.
3. **An extra URL scheme, `exp+hiremebot-student://`, is registered in PROD builds** by Expo's dev launcher, which is applied automatically when `expo-dev-client` is installed. An attempt to switch it off by configuration had no effect and was reverted. Impact and options are in [`MOBILE_SECURITY.md`](MOBILE_SECURITY.md#residual-risks) (risk 2). Release-build behaviour is not verified.
4. **Windows build helper added** (`scripts/expo-win.mjs`, `scripts/win-glob-fix.cjs`, script `android:win`). Not requested. `expo prebuild` hangs on Windows because of a path-separator bug in `@expo/config-plugins` / `tinyglobby`; the helper makes it finish in about 10 s. Delete it when Expo fixes the bug. EAS cloud builds are unaffected.
5. **Two major dependency upgrades beyond the port:** `zod` 3 to 4 and `@hookform/resolvers` 3 to 5, to clear a high-severity `zod` advisory. Both are covered by the test suite.
6. **Home tab lives at `/home`**, not `/`, because Expo Router's root route redirects by account state.
7. **The client does not verify JWT signatures.** It validates issuer, audience, expiry, token use, client id and nonce on tokens received directly from the token endpoint over TLS; the backend remains the verifier. Documented in [`MOBILE_AUTHENTICATION.md`](MOBILE_AUTHENTICATION.md#session-and-token-handling).
8. **LOCAL builds reuse the DEV application identity** (DEV application id and scheme), so a LOCAL build cannot be installed beside a DEV build.
9. **Commit granularity.** The history is six local commits (five groups of phases, plus the documentation commit that adds this report), not one commit per phase as planned. Each commit can be reverted; an individual phase cannot always be reverted on its own.

## Final branch validation

| Check | Result | Evidence |
|---|---|---|
| The branch contains no independently runnable web application | **Confirmed** | `verify:source` passes (no `index.html`, `vite.config.ts`, `public/`, PWA or hosting files; no web or wrapper dependencies; no web script; entry is `expo-router/entry`). `package.json` has no `dev`, `build` or `preview` script. `platforms` is `ios` and `android` |
| No original web or recruiter branch modified | **Confirmed for this clone** | `master`, `develop`, `origin/master`, `origin/develop` and `origin/mobile` are all at `989e499`; only the local `mobile` branch moved (five local commits). The reflogs of `master` and `develop` have no entries from this work. This clone holds no other branches, and I did not fetch, so remote-only branches were not checked |
| All remaining runtime dependencies serve the mobile app | **Confirmed** | Of 27 runtime dependencies, 22 are imported by app code. `expo-build-properties` and `expo-dev-client` are config plugins. `expo-linking` and `react-native-screens` are required peers of `expo-router`. `expo-system-ui` is needed for `userInterfaceStyle: 'automatic'` on Android. Transitive `react-dom` / Radix: see deviation 2 |
| Nothing pushed, merged or deployed | **Confirmed** | `mobile` is five commits ahead of `origin/mobile` before this report's commit; no remote operation was run |

## The 26-point report

### 1. Original architecture versus final mobile architecture

| | Original (web, `989e499`) | Final (mobile) |
|---|---|---|
| Runtime | React 18 in the browser, Vite | React 19.3 + React Native 0.88 + Expo SDK 58 (Hermes, New Architecture) |
| UI | Tailwind CSS, Radix UI, DOM elements | Native `StyleSheet` with centralised light / dark tokens; `react-native-svg`; `lucide-react-native` |
| Routing | React Router DOM | Expo Router (file-based, native stack and tabs), guarded route groups |
| Auth | AWS Amplify v6 redirect flow, tokens in `sessionStorage` | `expo-auth-session` against the Cognito Hosted UI, PKCE, in-repo session manager, refresh token in SecureStore |
| Data | TanStack Query, `fetch` | TanStack Query, `fetch` (same keys and cache policy) |
| Forms | React Hook Form + Zod 3 | React Hook Form + Zod 4 |
| Delivery | Cloudflare Pages, PWA / service worker | EAS Build to the stores; no OTA updates |
| Tests | Vitest + jsdom + Testing Library | Jest (`jest-expo`) + React Native Testing Library |
| Environments | Vite modes, Cloudflare branches | `APP_ENV` + EAS profiles; separate application ids per environment |

Decisions and reasons: [`MOBILE_ARCHITECTURE.md`](MOBILE_ARCHITECTURE.md#2-architecture-decisions).

### 2. Final repository structure

```
app/                Expo Router routes: (auth), (onboarding), (student)/(tabs), oauthredirect, signout, account-status
src/
  components/       design-system primitives and shared UI
  config/           typed environment config and its rules
  features/         auth, onboarding, dashboard, applications, profile, notifications
  hooks/            shared hooks
  providers/        Auth, Query, Theme
  services/         api, auth, storage, documents
  theme/ types/ validation/ utils/
tests/              Jest setup and shared helpers (tests of a unit sit beside it)
scripts/            verify-env-matrix, verify-source-rules, generate-assets, expo-win, win-glob-fix
docs/               this documentation set
app.config.ts  eas.json  metro.config.js  jest.config.js  eslint.config.js  tsconfig.json  .env.example
```

106 non-test source files and 38 test files under `app/`, `src/` and `tests/`. Full tree: [`MOBILE_ARCHITECTURE.md`](MOBILE_ARCHITECTURE.md#3-repository-layout).

### 3. Files created

Measured against `989e499` with rename detection: **136 added** files (the whole mobile change is 269 files, +28,871 / −18,670 lines, including `package-lock.json`).

| Area | Files | What |
|---|---|---|
| `src/features` | 39 | Screens, hooks and logic for auth, onboarding, dashboard, applications, profile, notifications |
| `src/services` | 17 | API client and service, Cognito OAuth, session manager, ID-token validation, secure storage, documents |
| `src/components` | 14 | Design-system primitives and shared UI |
| `app/` | 19 | Route files |
| `src/utils`, `src/config`, `src/providers`, `src/hooks`, `src/theme` | 19 | Utilities, config rules, providers, theme tokens |
| `tests/` | 6 | Jest setup and shared fakes |
| `docs/` | 8 | Audit, architecture, authentication, security, testing, backend requirements, store readiness, this report |
| `scripts/` | 4 | Source-rules verifier, asset generator, two Windows-helper files (`verify-env-matrix.mjs` was modified, not added) |
| `assets/` | 5 | App, adaptive and splash icons |
| Root | 5 | `app.config.ts`, `eas.json`, `eslint.config.js`, `jest.config.js`, `metro.config.js` |

Colocated test files are included in the `src/` counts.

### 4. Files modified

16 modified in place: `.env.example`, `.gitignore`, `README.md`, `package.json`, `package-lock.json`, `tsconfig.json`, `scripts/verify-env-matrix.mjs`, `docs/API_AND_CACHING.md`, `docs/BACKEND.md`, `src/features/auth/account.ts` and `types.ts` (state machine reused), and five common components (`GoogleIcon`, `GraduateIllustration`, `Logo`, `MountainBackdrop`, `ThemeToggle`) rewritten from DOM to React Native.

### 5. Files moved

29 renamed (logic kept, history preserved). The significant ones:

| From (web) | To (mobile) |
|---|---|
| `features/auth/AuthProvider.tsx` | `providers/AuthProvider.tsx` |
| `features/student/data/http.ts`, `studentService.ts` | `services/api/httpClient.ts`, `studentService.ts` |
| `features/student/data/apiTypes.ts`, `types.ts` | `types/api.ts`, `types/application.ts` |
| `features/auth/services/studentAccountApi.ts` | `services/auth/studentAccountApi.ts` |
| `features/auth/services/onboardingDraft.ts` | `services/storage/onboardingDraft.ts` |
| `features/auth/schemas.ts` | `validation/signup.ts` |
| `features/student/lib/{formatDate,targets,reportingDate,studentProfile}.ts` | `utils/formatDate.ts`, `features/dashboard/{targets,reportingDate}.ts`, `features/profile/studentProfile.ts` |
| `features/auth/{countries,hooks/useResendCountdown,services/phoneVerification}.ts` | `features/onboarding/` |
| `features/auth/pages/AccountStatusPage.tsx` | `features/auth/AccountStatusScreen.tsx` |
| `features/student/components/CompanyLogo.tsx`, `WeeklyActivityChart.tsx` | `components/common/CompanyLogo.tsx`, `features/dashboard/components/WeeklyActivityChart.tsx` |
| `features/student/hooks/useStudentProfile.ts` | `features/profile/useStudentProfile.ts` |
| `lib/utils.ts` | `utils/phone.ts` |

Nine of the 29 are test files that moved with the code they test.

### 6. Files removed and reasons

88 deleted.

| Removed | Count | Reason |
|---|---|---|
| Web pages, components, routes, app shell, styles, `main.tsx`, `src/lib`, `src/test` fakes (replaced by `tests/helpers`) | 73 | Replaced by native screens, components and Jest helpers |
| `index.html`, `vite.config.ts`, `tailwind.config.ts`, `postcss.config.js`, `tsconfig.app.json`, `tsconfig.node.json`, `vercel.json` | 7 | Web build and hosting |
| `public/` (`_headers`, `favicon.svg`), `scripts/generate-icons.mjs`, `scripts/refuse-default-build.mjs` | 4 | PWA / web hosting; icons now come from `scripts/generate-assets.mjs` |
| `config/envRules.ts` and its test | 2 | Rewritten as `src/config/envRules.ts` for the mobile variables |
| `docs/FRONTEND_ENVIRONMENT_AND_DEPLOYMENT.md`, `docs/COGNITO_GOOGLE_AUTH.md` | 2 | Web-specific; content folded into the architecture and authentication docs |

### 7. Existing business logic reused

Account state machine and `routeForAccount`; signup validation; the account API client (contract, retry and error mapping); the dashboard service and API types; the profile selector; target and progress maths; reporting-date logic; date and phone formatting; country list; phone-verification seam (still "unavailable"); the resend countdown; onboarding-draft rules (TTL, owner binding); the AuthProvider's single-flight and stale-response-drop logic; the query keys and cache timings; the build-environment rules. Business-rule tests were ported or adapted, not dropped.

### 8. Native mobile functionality implemented

System-browser OAuth with PKCE; secure token storage; foreground revalidation (`AppState`); online / offline awareness (`expo-network`); Android back button and iOS swipe-back through native stacks; bottom tabs; safe-area handling; pull to refresh; virtualised application list; light / dark / system theme; accessibility labels and minimum touch targets; private-cache document download and the system share sheet; system-browser job links; guarded deep links; a configuration-error screen for a misconfigured build; an error boundary.

### 9. Browser-specific functionality replaced

| Browser API | Replacement |
|---|---|
| `window.location` redirects, OAuth callback page | `expo-auth-session` + `oauthredirect` route |
| `sessionStorage` (tokens, signup draft, redirect intent) | SecureStore (refresh token, draft) and memory (access / ID tokens, redirect intent) |
| `localStorage` (theme) | SecureStore |
| `document.visibilityState`, window `focus` / `pageshow` | `AppState` |
| `import.meta.env` | `app.config.ts` + `expo-constants` |
| `<a href download target>` | `expo-file-system` + `expo-sharing`, `expo-web-browser` |
| Amplify `Hub` events | Session manager events |
| Radix portals, CSS classes | Native modals and `StyleSheet` |
| Service worker, manifest | None (native install) |

`Intl.DateTimeFormat('en-CA')` date trick was also rebuilt on `formatToParts`, which is reliable on Hermes. Hermes `Intl` support on older devices is **not verified**.

### 10. Obsolete web dependencies removed

28: `@radix-ui/react-{checkbox,dialog,dropdown-menu,label,select,slot,toast}`, `@testing-library/{jest-dom,react,user-event}`, `@types/{node,react-dom}`, `@vitejs/plugin-react`, `autoprefixer`, `aws-amplify`, `class-variance-authority`, `clsx`, `jsdom`, `lucide-react`, `postcss`, `react-dom`, `react-router-dom`, `tailwind-merge`, `tailwindcss`, `tailwindcss-animate`, `vite`, `vite-plugin-pwa`, `vitest`.

### 11. New mobile dependencies and reasons

| Dependency | Reason |
|---|---|
| `expo`, `react-native`, `expo-router`, `react-native-screens`, `react-native-safe-area-context`, `expo-linking`, `expo-status-bar`, `expo-system-ui`, `expo-splash-screen` | App runtime, navigation, system UI |
| `expo-auth-session`, `expo-web-browser`, `expo-crypto` | OAuth with PKCE in the system browser; random state / nonce |
| `expo-secure-store` | Refresh token and signup draft in Keychain / Keystore |
| `expo-file-system`, `expo-sharing` | Private document download and sharing |
| `expo-network` | Online / offline state for TanStack Query |
| `expo-constants`, `expo-build-properties` | Build-time configuration, native build settings |
| `expo-dev-client` | Development builds (Expo Go cannot use the app's own URL scheme) |
| `react-native-svg`, `lucide-react-native` | Logo and illustrations; icons |

Dev: `jest`, `jest-expo`, `@testing-library/react-native`, `test-renderer`, `@types/jest`, `eslint-config-expo`. Upgraded: React 18 to 19.3, TypeScript 5 to 6, Zod 3 to 4, `@hookform/resolvers` 3 to 5. 27 added in all. `npx expo install --check` reports versions aligned with SDK 58.

### 12. Authentication implementation

Authorization Code + PKCE (S256) with a random state and a 128-bit nonce, through the system browser, against the Cognito Hosted UI with `identity_provider=Google`, scopes `openid email`. The redirect URI is the exact registered one (`<scheme>://oauthredirect`). The code is read only from the auth-session result. The API Bearer token is the **access** token, never the ID token. Access and ID tokens are validated (issuer, expiry, token use, client id, audience, nonce, subject match). Account state comes from `GET /api/v1/auth/me` and is re-checked on foreground at most every 30 s. Sign-out clears local state first, then revokes the refresh token, then ends the Hosted UI session; a 401 signs out without the browser step. Details: [`MOBILE_AUTHENTICATION.md`](MOBILE_AUTHENTICATION.md).

Status: **implemented, locally verified, not integration verified.** Open assumptions to check on DEV: Cognito echoes the nonce for Google-federated sign-in; the API authorizer accepts the mobile client; the system-browser return works on devices.

### 13. Secure storage implementation

The refresh token is stored in `expo-secure-store` (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`, so it is excluded from backups and not restored to another device), split into chunks to respect size limits. Access and ID tokens exist only in memory. The signup draft (30-minute TTL, bound to the signed-in identity) is also in SecureStore. AsyncStorage and plain files are not used (`verify:source`). Query data is never written to disk. Storage errors are treated as "signed out". Android `allowBackup` is `false`. **Not exercised against the real Keychain / Keystore.**

### 14. Backend integration status

| Endpoint | Used for | Status |
|---|---|---|
| `GET /api/v1/auth/me` | Account state and routing | Client implemented to the existing contract; 18 contract tests; **not called against a real backend** |
| `POST /api/v1/students/register` | Registration | Same |
| `GET /api/v1/student/applications` | Dashboard, applications, profile | Same; one shared query |

All three send `Authorization: Bearer <access token>`; there is no student-id header and no mock mode. The backend repository was not touched. Unverified: that the authorizer accepts the mobile client (B1), that `api.copilotnora.com` exists (B2).

### 15. Automated test results

All run on 2026-12-24 (Windows 11, Node 24).

| Check | Result |
|---|---|
| `npx tsc --noEmit` | clean |
| `npm run lint` (ESLint, warnings are errors) | clean |
| `npx jest` | **38 suites, 503 tests, all passed**; also passed with `--runInBand` |
| `npm run verify:env` | 44 rule checks, 3 successful and 4 refused real `expo config` builds: all passed |
| `npm run verify:source` | all checks passed; the checker was shown to fail by planting six violations |
| `npx expo-doctor` | 20 / 20 |
| `npx expo install --check` | up to date |
| `expo export` Android and iOS | both bundled (3,883 and 3,888 modules); Hermes output 7.0 MB each |

The full gate (`typecheck`, `lint`, `jest`, `verify:env`, `verify:source`, run one after another) was re-run on the final tree immediately before the documentation commit: all five exited 0, with 38 suites and 503 tests passing, and no generated native project or temporary file left in the tree. Jest prints a "worker process has failed to exit gracefully" warning in parallel runs; every test passes and `--runInBand` exits cleanly. The cause is not identified ([`MOBILE_TESTING.md`](MOBILE_TESTING.md#known-test-infrastructure-notes)).

### 16. Android test results

- Native project generation (`expo prebuild --platform android`) for DEV, PROD and LOCAL: succeeded, with correct application ids, schemes and names, `allowBackup=false`, cleartext traffic only in LOCAL, and the unused storage and overlay permissions removed.
- JavaScript bundle export: succeeded.
- **Gradle build, emulator run, device run, TalkBack audit: not run.**

### 17. iOS test results

- JavaScript bundle export: succeeded.
- **iOS prebuild, Xcode build, simulator run, device run, VoiceOver audit: not run** (needs macOS or an EAS build). Info.plist was not inspected.

### 18. Security findings

Full list: [`MOBILE_SECURITY.md`](MOBILE_SECURITY.md). Highlights:

- The web app contained a runtime dev header (`X-Dev-Student-Id`): removed; the build fails if the old variables are set.
- Two taps in the same frame could start two sign-ins (found by a test): fixed with a single-flight gate on every submitting screen.
- The Expo template adds storage and overlay permissions the app does not use: blocked in `app.config.ts`, asserted by `verify:env`.
- **Found in the last phase:** `.env.example` paired `APP_ENV=local` with the DEV API, which the build rules reject, so copying the template as instructed would have produced a configuration error. Fixed: the template now defaults to `APP_ENV=development` with the DEV API.
- `npm audit`: 29 findings (6 high, 23 moderate, 0 critical), none in a reachable code path of the shipped app; no safe fix without major Expo / Jest downgrades. Details in the security doc.
- Residual risks: custom-scheme redirect can be claimed by another app (mitigated by PKCE, state and nonce); the extra `exp+` scheme in PROD (deviation 3); task-switcher snapshot may show student data; long-lived refresh token on device.

### 19. Performance findings

Measured (no device available):

- Hermes bundle: **7.0 MB** per platform; about 3,900 modules.
- **`lucide-react-native` accounts for 2,227 of the 3,857 source-map entries in the Android bundle (58%).** All 22 icon imports use the package's barrel export, so the whole icon set is included. This is a module count, not bytes, and the effect on startup is **unmeasured**. A likely fix is to import each icon by its own path (for example `lucide-react-native/dist/esm/icons/<name>`); it touches the 22 import sites and should be checked with a bundle export before and after.
- One shared dashboard query feeds Home, Applications, Details and Profile, so those screens do not trigger separate requests (tested).
- The applications list is virtualised.

**Not measured:** startup time, memory, frame rate, battery, behaviour on low-end devices. The first two are worth measuring on DEV before release.

### 20. AWS Cognito changes required

Nothing has been changed in AWS. Required (details, owners and status in [`BACKEND_CHANGE_REQUIREMENTS.md`](BACKEND_CHANGE_REQUIREMENTS.md)):

- **C1** A public mobile app client (no secret) per user pool, DEV and PROD.
- **C2** Register `hiremebot-dev://oauthredirect` / `hiremebot-dev://signout` (DEV) and `hiremebot://oauthredirect` / `hiremebot://signout` (PROD) on those clients.
- **C3** Google identity provider enabled for the mobile client; consent screen published for PROD.
- **C4** Confirm Cognito returns the nonce in the ID token for federated sign-in.
- **B5** An Apple identity provider, if Sign in with Apple is added.

### 21. Independent backend changes required

Not made (the backend repository needs your approval). **B1** authorizer accepts the mobile client; **B2** PROD API reachable at `api.copilotnora.com`; **B3** account-deletion endpoint; **B4** return `resumeUrl` / `coverLetterUrl` as short-lived signed HTTPS links; **B5** Apple sign-in linking rules; **B6** device-token endpoints for push (deferred); **B7** SMS phone verification (deferred); **B8** keep verification strict and never honour `X-Dev-Student-Id`. Proposed request shapes are marked as proposals in the document; none has been agreed with the backend owners.

### 22. External configuration requirements

Apple Developer Program, Google Play Console and an EAS project (**E1**); privacy policy and Terms of Service at public URLs (**E2**); EAS environment variables for the three Cognito values per environment (public values); the document host allowlist once the backend returns document links; store listing material; a reviewer account in ACTIVE state.

### 23. Outstanding blockers

1. No in-app account deletion (Apple 5.1.1(v), Google Play): needs B3.
2. Sign in with Apple missing while Google sign-in is offered (Apple 4.8): needs B5.
3. No privacy policy or Terms URLs.
4. PROD API not reachable (DNS) and PROD mobile client missing.
5. No developer accounts, signing or EAS project.
6. No reviewer access plan.
7. Never tested on a device.
8. "Coming soon" content may be judged placeholder content (Apple 2.1): a product decision.
9. Store listing material missing.

For development (not store) the immediate blocker is the DEV mobile Cognito client (C1, C2) and confirmation that the API accepts it (B1).

### 24. Exact commands to start and test the application

```bash
npm install
cp .env.example .env.local          # fill in COGNITO_USER_POOL_ID, COGNITO_CLIENT_ID, COGNITO_DOMAIN
npm run android                     # Windows: npm run android:win     iOS (macOS): npm run ios
npm start                           # afterwards: reconnect Metro to the installed development build

npm test                            # 503 tests
npm run typecheck && npm run lint && npm test && npm run verify:env && npm run verify:source   # full gate
```

Manual device tests: [`MOBILE_TESTING.md`](MOBILE_TESTING.md#manual-test-plan-dev-environment).

### 25. Exact commands to build Android and iOS applications

```bash
npm install -g eas-cli && eas login && eas init                 # one-time (needs your Expo account)

eas build --profile development --platform android              # DEV dev client (APK)
eas build --profile development --platform ios                  # DEV simulator build
eas build --profile preview     --platform android              # DEV tester build (APK)
eas build --profile production  --platform android              # PROD (store bundle)
eas build --profile production  --platform ios                  # PROD (needs Apple credentials)
```

Local native builds: `npm run android` (Android Studio and a JDK) and `npm run ios` (macOS with Xcode). **None of these builds has been run.**

### 26. Store-readiness assessment

**Not ready for public release.** The app is implemented and locally verified; it is not integration or device verified, and the nine blockers in point 23 are open. The two policy blockers (account deletion, Sign in with Apple) need work outside this repository and are likely to take the longest. Per-store detail, the privacy-form data inventory and the pre-submission runbook: [`APP_STORE_READINESS.md`](APP_STORE_READINESS.md).

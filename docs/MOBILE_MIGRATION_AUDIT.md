# Mobile migration audit

Audit of the student **web** application as it existed on the `mobile` branch before it was converted into a standalone Expo / React Native app. The web app remains available on `master` and `develop` and was not modified.

| | |
|---|---|
| Source commit (last web state) | `989e499` ("removed mock mode") on branch `mobile` |
| Web test baseline | 32 test files, **315 tests passing** (`vitest run`) |
| Selected Expo SDK | **58** (`expo ~58.1.5`, React 19.3.0, React Native 0.88.2, TypeScript ~6.0.3), the current stable `latest` on npm at migration time |

## 1. Existing architecture (web)

- React 18 + Vite + Tailwind + Radix UI, React Router DOM, PWA (Workbox) on Cloudflare Pages.
- Auth: AWS Amplify v6 → Cognito Hosted UI → Google, Authorization Code + PKCE, **public** app client, tokens in `sessionStorage`.
- Account lifecycle is **backend driven**: `GET /api/v1/auth/me` returns `DASHBOARD | ACCOUNT_PENDING | SIGNUP_FORM` or a 403/409 restriction; `POST /api/v1/students/register` creates the student.
- Data: **one** call, `GET /api/v1/student/applications`, returns the student profile, statistics and every application page inline. TanStack Query caches it per `studentId` (1 h stale, 2 h gc, 1 h interval, explicit reporting-date rollover).
- Phone verification: **unavailable** (no SMS provider, no simulated OTP). The backend stores the phone as unverified.
- Notifications: "Coming soon". Profile: read-only. Applications: client-side search + pagination over the cached pages.

## 2. Classification of source files

Legend: **R** reused (moved, import paths/minor edits), **RR** reused after refactor, **N** native replacement, **W** web-only (removed), **B** needs backend/infra, **D** deferred.

| Web file(s) | Class | Mobile destination / note |
|---|---|---|
| `features/auth/account.ts` | R | `src/features/auth/account.ts`: routes changed to Expo Router paths (`/home`, …) |
| `features/auth/types.ts` | R | error codes extended (`INVALID_STATE`, `SIGN_IN_INTERRUPTED`, …) |
| `features/auth/schemas.ts` | R | `src/validation/signup.ts` (unchanged rules) |
| `features/auth/countries.ts` | R | `src/features/onboarding/countries.ts` |
| `features/auth/services/studentAccountApi.ts` | RR | `src/services/auth/studentAccountApi.ts`: config source, token provider, offline ≠ signed-out |
| `features/auth/services/authErrors.ts` | RR | rewritten for OAuth/token-endpoint errors, no `import.meta` |
| `features/auth/services/authService.ts`, `amplifyConfig.ts`, `redirectOutcome.ts` | N | replaced by `sessionManager.ts`, `cognitoOAuth.ts`, `tokenEndpoint.ts`, `idTokenClaims.ts` |
| `features/auth/services/onboardingDraft.ts` | RR | `sessionStorage` → memory + SecureStore (30 min TTL, owner-bound) |
| `features/auth/services/redirectIntent.ts` | RR | memory only; exact route allowlist |
| `features/auth/services/phoneVerification.ts` | R | unchanged: always "unavailable" |
| `features/auth/AuthProvider.tsx` | RR | `src/providers/AuthProvider.tsx`: Hub → session events, `visibilitychange` → `AppState` |
| `features/auth/hooks/useResendCountdown.ts` | R | `window.setInterval` → `setInterval` |
| `features/auth/hooks/useGoogleSignIn.ts`, `pages/AuthCallbackPage.tsx` | N | native sign-in handled by the provider; no callback page logic |
| `features/auth/pages/*`, `components/OtpInput.tsx` | N | native screens |
| `features/student/data/apiTypes.ts`, `types.ts` | R | `src/types/` |
| `features/student/data/http.ts` | RR | `src/services/api/httpClient.ts`: dev-header branch **removed**, timeout/cancel added |
| `features/student/data/studentService.ts` | R | `src/services/api/studentService.ts` |
| `features/student/hooks/useStudentDashboard.ts` | RR | same keys/timings; key moved to `queryKeys.ts` |
| `features/student/lib/{formatDate,targets,studentProfile}.ts` | R | moved |
| `features/student/lib/reportingDate.ts` | RR | locale-independent date parts; `window`/`document` → `AppState` |
| `features/student/pages/*`, `components/*`, `components/ui/*`, `components/layout/*`, `components/common/*` | N | React Native components + `StyleSheet` |
| `app/ThemeProvider.tsx` | N | `localStorage` → SecureStore preference + `useColorScheme` |
| `routes/guards.tsx` | RR | logic preserved as Expo Router group layouts |
| `lib/env.ts`, `config/envRules.ts` | RR | `src/config/env.ts`, `src/config/envRules.ts`; Vite mode → EAS profile |
| `lib/utils.ts` | RR | `maskPhone`, `sleep` kept; `cn` (tailwind-merge) dropped |
| `test/*` fakes, `vitest` setup | N | Jest + React Native Testing Library |
| `vite.config.ts`, `index.html`, `main.tsx`, `postcss.config.js`, `tailwind.config.ts`, `styles/globals.css`, `public/*`, `vercel.json`, `tsconfig.app/node.json` | W | removed in the web-removal phase |
| `scripts/generate-icons.mjs`, `refuse-default-build.mjs` | W | replaced by `scripts/generate-assets.mjs` (committed assets) |
| `scripts/verify-env-matrix.mjs` | RR | rewritten to validate DEV/PROD/LOCAL mobile configs |
| `docs/FRONTEND_ENVIRONMENT_AND_DEPLOYMENT.md` | W | superseded by the "Environments" and build sections of `MOBILE_ARCHITECTURE.md` |
| `docs/BACKEND.md`, `docs/API_AND_CACHING.md` | RR | contracts and cache policy kept; web-specific parts rewritten for mobile |
| `docs/COGNITO_GOOGLE_AUTH.md` | W | web (Amplify / Vercel) implementation log; still-valid Cognito, identity and linking rules folded into `MOBILE_AUTHENTICATION.md` and `BACKEND.md`, then removed (history stays on `master`) |

## 3. Browser APIs found (all replaced)

`window.location`, `window.sessionStorage/localStorage`, `document.visibilityState`, `window.addEventListener('focus'|'pageshow')`, `import.meta.env`, `<a href download target>`, Amplify `Hub`, Radix portals, CSS classes. `tsconfig` for the mobile app deliberately **excludes the DOM `lib`**, so any leftover browser API fails type checking.

## 4. Product functionality inventory

| Feature | Web status | Mobile status |
|---|---|---|
| Google sign-in (Cognito) | Implemented | Native (system browser, PKCE) |
| Signup form + terms + phone formatting | Implemented | Native |
| Phone verification | Unavailable by design | **Unchanged** (unavailable, no OTP) |
| Interrupted signup / reconnect | Implemented | Native |
| Account status (pending / restricted / conflict / error) | Implemented | Native |
| Home: greeting, stats, daily/monthly targets, weekly chart | Implemented | Native |
| Applications: cards, search, pagination | Implemented | Native (virtualised list) |
| Application details + job link | Implemented | Native |
| Résumé / cover letter | UI present, **backend does not return the URLs yet** | Native handling implemented, hidden until URLs exist |
| Profile (read-only) | Implemented | Native |
| Notifications | Coming soon | Coming soon (no fake data) |
| Theme toggle | Implemented | Native |

## 5. Deferred / blocked (not faked)

- SMS phone verification, push notifications, profile editing, document upload: **deferred** (no backend support).
- Sign in with Apple, account deletion, device-token registration: **require backend / Cognito / Apple configuration** (see `BACKEND_CHANGE_REQUIREMENTS.md`, `APP_STORE_READINESS.md`).
- PROD API (`api.copilotnora.com`) had no DNS record at the last documented check.

## 6. Mobile compatibility issues found

1. Amplify's React Native storage defaults to AsyncStorage → replaced by an OS-backed secure session manager.
2. `Intl.DateTimeFormat('en-CA')` date trick is not reliable on every mobile JS engine → rebuilt on `formatToParts`.
3. The web dev auth bypass (`X-Dev-Student-Id`) existed in runtime code → removed entirely.
4. Native OAuth redirect needs an exact custom-scheme URI registered on a **mobile** Cognito app client (the web client must not change).
5. Expo Router's `/` is claimed by the root redirect, so the Home tab lives at `/home`.

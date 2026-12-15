# Amazon Cognito Google Sign-In — Integration & Findings

**Status (2026-11-11):** Google sign-in through Amazon Cognito (AWS
Amplify v6) is integrated with the student account API
(`GET /api/v1/auth/me`, `POST /api/v1/students/register`, see
`STUDENT_AUTH_API.md`, which is not included in this repository). Google comes
first for everyone; the backend decides between the dashboard and the signup
form. There is **no phone OTP simulation** any more: no SMS provider exists,
so every environment shows "SMS verification isn't available yet" and the
backend stores the phone as unverified. The DEV API is deployed (see
[`BACKEND.md`](BACKEND.md)); PROD's `api.copilotnora.com` has no DNS record yet;
see [§F](#f-production-readiness).

> **Read this first — parts of this document are a historical log.** The
> "before" findings, the change inventory, the test counts and the Vercel
> checklist describe the repository as it was when each step was written
> (mock auth service, mock OTP `123456`, mock/live dashboard switch). Those
> mock features have since been **deleted**: there is no mock mode, no
> simulated OTP and no sample data in any environment. The current behaviour is
> in the sections on the flow, dashboard identity and production readiness.

Every student API call, including the **dashboard**, is authenticated with the
Cognito access token (`Authorization: Bearer …`). Only the LOCAL dev server also
sends the signed-in student's `studentId` (from `GET /auth/me`) in
`X-Dev-Student-Id`, for a backend without an authorizer. See
[Dashboard identity](#dashboard-identity-and-where-state-lives).

| | |
|---|---|
| Region | `us-east-2` |
| User pool | `us-east-2_F582IgoSY` |
| App client | `5rgjoisv64qhe70oulfla17id9` (public, no secret) |
| Cognito domain | `us-east-2f582igosy.auth.us-east-2.amazoncognito.com` |
| Grant / scopes | Authorization code + PKCE / `openid email` |
| Local callback / sign-out | `http://localhost:5173/auth/callback` / `http://localhost:5173/` |

---

## Contents

- [A. Repository analysis](#a-repository-analysis)
- [Decisions and conflicts resolved](#decisions-and-conflicts-resolved)
- [B. Files changed](#b-files-changed)
- [C. Implemented features](#c-implemented-features)
- [D. Authentication flow](#d-authentication-flow)
- [Dashboard identity and where state lives](#dashboard-identity-and-where-state-lives)
- [Error handling](#error-handling)
- [Security notes](#security-notes)
- [E. Test results](#e-test-results)
- [F. Production readiness](#f-production-readiness)
- [Backend integration and account linking](#backend-integration-and-account-linking)
- [G. Commands](#g-commands)
- [Known limitations](#known-limitations)

---

## A. Repository analysis

Findings from inspecting the repository **before** any change. *This section
is a historical record of the starting point (2026-11-06). Several rows (8, 9,
11, 12, 14) no longer describe the code; the sections from §B onward describe
the current state.*

| # | Area | Finding |
|---|---|---|
| 1 | Versions | React 18.3.1, Vite 5.4.21, TypeScript 5.6, Node 24 used locally |
| 2 | Key dependencies | react-router-dom 6.30, TanStack Query 5, react-hook-form + zod, libphonenumber-js, Radix UI, Tailwind, vite-plugin-pwa. **No AWS SDK / Amplify.** |
| 3 | Routing | React Router v6 `<Routes>` in `src/app/App.tsx`, `BrowserRouter` in `src/main.tsx` |
| 4 | Create Account | `src/features/auth/pages/SignupPage.tsx` (`/signup`) — first/last name, US phone (`+1` pinned), terms checkbox, zod validation |
| 5 | Verify Phone | `src/features/auth/pages/VerifyPhonePage.tsx` (`/verify-phone`) — 6-digit `OtpInput`, Verify, Resend with 60 s countdown (`useResendCountdown`), back link |
| 6 | Google screens | `ConnectGooglePage.tsx` (`/connect-google`, signup step 3) and `LoginPage.tsx` (`/login`, returning users). Both have the existing "Continue with Google" button |
| 7 | Dashboard route | `/student/dashboard` **exists** (`StudentDashboardPage`) under `/student/*` with `StudentLayout`. No discrepancy |
| 8 | Auth services | `AuthService` interface (`types.ts`); `MockAuthService.ts` (live); `CognitoAuthService.ts` (stub — every method threw "not implemented") |
| 9 | API structure | `src/features/student/data/http.ts` (`studentHttpGet`), `studentService.ts` (mock/live switch). Live mode sends a dev-only `X-Dev-Student-Id` header and is refused in production builds |
| 10 | Global state | React Context (`AuthProvider`, `ThemeProvider`, `ToastProvider`) + TanStack Query. **No Redux / Zustand** |
| 11 | Guards | `src/routes/guards.tsx`: `GuestOnly`, `RequireStudent` (checked mock `role === 'STUDENT'` + `activated`), `RequirePendingRegistration`, `RequireActivatedUser` |
| 12 | Env handling | `src/lib/env.ts` lazy, typed `VITE_*` reader. `.env.example` reserved unused Cognito names (`VITE_COGNITO_APP_CLIENT_ID`, `…_REDIRECT_URI`, `…_LOGOUT_URI`, `VITE_COGNITO_REGION`, `VITE_AUTH_PROVIDER`). `.env.local` and `.env.*.local` already git-ignored |
| 13 | Vercel | **No `vercel.json`** and no deployed URL anywhere in the repo. Deep links (e.g. `/auth/callback`) would 404 on a full page load |
| 14 | Tests | Vitest 2 + Testing Library + jsdom. Baseline: **23 files / 121 tests passing**. `npm run lint` is **broken** (ESLint 9 installed, no `eslint.config.*`) |

### Existing authentication behaviour (before)

- **LocalStorage mock sessions.** `MockAuthService` kept the "session" in
  `localStorage` (`hmb.mock.user`, `hmb.mock.pendingRegistration`,
  `hmb.mock.lastResend`). No real authentication, JWTs, Redux, or Zustand.
- **Security problems found:**
  1. The mock OTP `123456` had **no `import.meta.env.DEV` guard**, so it
     worked in production builds.
  2. A successful mock OTP persisted `phoneVerified: true`.
  3. `LoginPage` wrote a hard-coded activated "demo student" into
     localStorage, so **anyone could "log in" on the deployed app** without
     Google.
- The PWA service worker already excludes `/auth/callback` and `/api/*` from
  the navigation fallback and caches (`vite.config.ts`). Kept unchanged.

---

## Decisions and conflicts resolved

| Conflict | Decision |
|---|---|
| Prompt suggests `src/config/cognito.js`, `src/context/AuthContext.jsx`, `src/pages/AuthCallback.jsx` | The repo is TypeScript with feature folders. Used `src/features/auth/…` `.ts/.tsx` and **reused** the existing `AuthProvider` and `AuthCallbackPage` instead of creating duplicates. |
| Token storage: the prompt says let Amplify manage it; `docs/BACKEND.md` says never store JWTs in localStorage | Used Amplify's **supported `sessionStorage` adapter**. It satisfies both rules and survives page refresh. Trade-off: closing the tab or PWA window ends the session (see [Known limitations](#known-limitations)). Switching to Amplify's default (localStorage) is one line in `amplifyConfig.ts`. |
| `Amplify.configure()` resets token storage to localStorage on every call | Token provider is configured first and passed via `libraryOptions.Auth.tokenProvider`, so the OAuth listener writes tokens to `sessionStorage` (verified in Amplify 6.22.2 source). |
| Old mock services | `MockAuthService.ts` and `CognitoAuthService.ts` were **removed**. Their useful parts were refactored: OTP and throttle logic into `mockOtpService.ts`; the session boundary into `authService.ts`. |
| Mock user had `role` / `activated` | Removed. Cognito issues no role claim, so the frontend no longer fabricates one. `RequireStudent` initially required a valid Cognito session; since the account API landed it requires `account.status === 'active'` from `GET /auth/me` (see §D). |
| Success page text said "account has been successfully activated" | Changed to "You're signed in with Google and ready to start tracking your applications." No backend activation exists. Layout unchanged. |
| Phone step in production | The OTP form is replaced by an explicit notice ("SMS verification isn't available yet… has not been verified") and a **Continue** button. The draft records `phoneStep: 'deferred'`. Google sign-in stays independently available. |
| Amplify picks the redirect URL by hostname only (ignores the port) | Added an explicit **origin check** before redirecting. `localhost:4173` vs `localhost:5173` now shows an actionable configuration error instead of a broken round trip. |
| `.env.example` variable names | Replaced the reserved, unused names with the requested ones (`VITE_COGNITO_CLIENT_ID`, `VITE_COGNITO_REDIRECT_URL`, `VITE_COGNITO_SIGNOUT_URL`). Removed `VITE_COGNITO_REGION` (Amplify derives the region from the pool ID) and `VITE_AUTH_PROVIDER`. |
| `/student/profile` identity | Unchanged: identity is still shown only from the backend `data.student` payload, never from the auth session. |

---

## B. Files changed

**Created**

| File | Purpose |
|---|---|
| `src/features/auth/amplifyConfig.ts` | `buildAmplifyConfig()` + `initializeAuth()`: one-time Amplify v6 configuration, sessionStorage tokens, OAuth listener, legacy mock-storage purge |
| `src/features/auth/services/authService.ts` | `loginWithGoogle`, `getAuthenticatedUser`, `getAuthSession`, `getAccessToken`, `getIdToken`, `isAuthenticated`, `logout`, `completeRedirectSignIn`, claim mapping |
| `src/features/auth/services/authErrors.ts` | Maps Amplify/OAuth/network errors to user-safe messages; DEV-only diagnostics (names only) |
| `src/features/auth/services/redirectOutcome.ts` | Records Amplify Hub `signInWithRedirect` / `_failure` events from startup so the callback can't miss them |
| `src/features/auth/services/redirectIntent.ts` | Remembers flow (`login`/`signup`) + validated return path across the OAuth redirect |
| `src/features/auth/services/onboardingDraft.ts` | Short-lived Create Account draft (sessionStorage, 30-min TTL) |
| `src/features/auth/services/phoneVerification.ts` | `PhoneVerificationService` seam; always "unavailable" (the former dev-only mock OTP service was deleted) |
| ~~`src/features/auth/services/studentOnboardingApi.ts`~~ | Removed 2026-11-08: replaced by `studentAccountApi.ts` (real `GET /auth/me` + `POST /students/register`) |
| `src/features/auth/services/studentAccountApi.ts` | Client for `GET /api/v1/auth/me` and `POST /api/v1/students/register`: Bearer access token per attempt, response parsing, error-code mapping, 503 backoff |
| `src/features/auth/account.ts` | `AccountState` union, `routeForAccount()`, `studentIdFromAccount()` and the shared path constants |
| `src/features/auth/pages/AccountStatusPage.tsx` | `/account-status`: pending, restricted and "couldn't load your account" screens |
| `src/test/fakeStudentAccountApi.ts` | In-memory account API used by all tests (`FAKE_STUDENT_ID` is the `studentId` it reports) |
| `src/features/auth/hooks/useGoogleSignIn.ts` | Shared Google button logic: double-click guard, bfcache reset, already-signed-in handling |
| `src/test/fakeAmplifyAuth.ts` | In-memory `aws-amplify/auth` fake used by all tests |
| `src/features/auth/__tests__/{authService,amplifyConfig,mockOtpService,onboardingDraft,AuthProvider,AuthCallbackPage,signupFlow}.test.*` | New tests (see §E) |
| `vercel.json` | SPA rewrite to `index.html` |
| `docs/COGNITO_GOOGLE_AUTH.md` | This document |

**Modified**

| File | Change |
|---|---|
| `src/main.tsx` | Calls `initializeAuth()` once before rendering |
| `src/features/auth/AuthProvider.tsx` | Cognito-backed state `{ user, isAuthenticated, account, isLoading, error }`, `loginWithGoogle`, `logout`, `refresh`, `registerStudent`. Runs `GET /auth/me` on start and every sign-in; Hub sync; background re-check on tab focus; drops the student cache whenever the identity changes or ends |
| `src/features/auth/types.ts` | `AuthUser` (Cognito `sub` based), error codes, `PhoneVerificationService` interface |
| `src/features/auth/pages/SignupPage.tsx` | Writes the onboarding draft (no Cognito call), prefills when the user returns. **Markup unchanged** |
| `src/features/auth/pages/VerifyPhonePage.tsx` | Uses `PhoneVerificationService`. Same OTP UI, countdown, and back link. Production "deferred" state |
| `src/features/auth/pages/ConnectGooglePage.tsx` | Existing button now calls real Cognito sign-in |
| `src/features/auth/pages/LoginPage.tsx` | Fake demo-user login **removed**. Real Cognito sign-in preserving the requested page |
| `src/features/auth/pages/AuthCallbackPage.tsx` | Real OAuth completion, StrictMode-safe single redirect, error UI reused |
| ~~`src/features/auth/pages/SignupSuccessPage.tsx`~~ | Removed 2026-11-08: registration now lands directly on the dashboard |
| `src/routes/guards.tsx` | Guards driven by `account.status` (`RequireStudent`, `RequireSignupForm`, `RequirePendingRegistration`, `RequireAccountStatus`, `RequireInterruptedSignup`, `GuestOnly`, `RootRedirect`). The original Cognito-session-only guards were replaced when the account API landed |
| `src/app/App.tsx` | Routes for the account flow: `/connect-google`, `/account-status`, `/auth/callback` alongside `/login`, `/signup`, `/verify-phone` and `/student/*` |
| `src/lib/env.ts` | `cognitoEnv()` / `missingCognitoEnv()`, `accountApiEnv()`. `DEV_STUDENT_ID` / `VITE_DEV_STUDENT_ID` removed 2026-11-11 (the student id now comes from the signed-in account) |
| `src/features/student/data/http.ts`, `studentService.ts`, `src/features/student/hooks/useStudentDashboard.ts` | 2026-11-11: dashboard request and cache key use the signed-in student's `studentId` from `account.student`; the query is disabled until it is known |
| `src/test/setup.ts` | Global Amplify fake, Cognito env stubs, `ResizeObserver` polyfill, sessionStorage reset |
| `src/test/dashboardFixtures.ts`, `src/features/student/__tests__/{navigation,StudentDashboardPage,StudentDashboardPage.refetchError}.test.tsx`, `src/routes/__tests__/guards.test.tsx` | Seed the fake Cognito session instead of `hmb.mock.user` |
| `package.json`, `package-lock.json` | `aws-amplify@^6.22.2` |
| `.env.example` | Cognito placeholders + guidance. `VITE_DEV_STUDENT_ID` removed 2026-11-11 (delete it from your `.env.local`; it is ignored) |
| `.env.local` *(git-ignored, not committed)* | Appended the five `VITE_COGNITO_*` values. Existing variables untouched |
| `README.md`, `docs/BACKEND.md`, `docs/API_AND_CACHING.md` | Removed statements that auth is a mock; link here |

**Deleted:** `src/features/auth/services/MockAuthService.ts`,
`src/features/auth/services/CognitoAuthService.ts`,
`src/features/auth/__tests__/MockAuthService.test.ts`.

**Untouched by the original Cognito change:** recruiter (none exist in this
repo), student dashboard / applications / profile / notifications pages,
`http.ts` / student API (later changed to take the signed-in `studentId`, see
above), styling, PWA configuration, Java backend, MySQL schema.

---

## C. Implemented features

**Fully implemented**

- Real Google sign-in via Cognito (Authorization Code + PKCE) from the
  existing Login and Continue with Google buttons
- OAuth callback handling at `/auth/callback`
- Session restore on startup and refresh
- Expiry handling: `tokenRefresh_failure` and a re-check when the tab regains focus
- Backend account lookup (`GET /auth/me`) and student registration
  (`POST /students/register`) with the Cognito access token, routing by
  account status (dashboard, signup form, pending, restricted, error)
- Protected `/student/*` routes (active students only), return to the
  originally requested page
- Cognito sign-out from the existing profile "Sign out" button
- User-safe error handling
- Vercel SPA rewrite

**Removed**

- The development-only mock OTP (`123456`) and the mock/sample dashboard data.
  No environment has simulated data; `npm run verify:env` greps every bundle
  for their markers.

**Deferred (not implemented, by decision)**

- Real SMS OTP (Cognito SMS / Twilio / paid services / SMS sender registration)
- Server-side role checks and JWT validation on the student dashboard API
- Phone-to-Google account linking
- Production Cognito callback/sign-out URLs (the production URL is unknown)
- AWS infrastructure changes of any kind

---

## D. Authentication flow

One **Continue with Google** button serves new and returning students
(`/login`; the "Sign Up" link starts the same flow).

```text
Continue with Google (/login)
  └─ redirect intent {flow, returnTo} → signInWithRedirect({provider:'Google'})
        ↓
Cognito Hosted UI → Google → Cognito /oauth2/idpresponse
        ↓
/auth/callback?code=…   Amplify exchanges code + PKCE verifier for tokens
        ↓
GET /api/v1/auth/me     Authorization: Bearer <Cognito ACCESS token>
  ├─ DASHBOARD        → saved /student/* page or /student/dashboard   (draft cleared)
  ├─ ACCOUNT_PENDING  → /account-status "Account pending"             (draft cleared)
  ├─ SIGNUP_FORM      → /signup (draft restored only for the same Google sub)
  │                       ↓ validates names, US phone, Terms → draft in sessionStorage
  │                     /verify-phone
  │                       all environments: "SMS verification isn't available yet" → Continue
  │                       ↓
  │                     POST /api/v1/students/register  {firstName,lastName,phoneNumber,acceptedTerms}
  │                       ├─ 201 data.nextStep → dashboard / pending   (draft cleared)
  │                       ├─ 400 VALIDATION_FAILED, 409 NAME_ALREADY_REGISTERED → back to /signup, messages on fields
  │                       ├─ 409 ACCOUNT_ALREADY_REGISTERED → re-run GET /auth/me, follow it
  │                       ├─ 403 / 409 ACCOUNT_IDENTITY_CONFLICT → /account-status (draft cleared)
  │                       ├─ 401 → sign out locally, draft kept → /connect-google
  │                       └─ 5xx / network → inline error + requestId + "Try again"
  ├─ 403 / 409        → /account-status restricted screen (never the form)
  ├─ 401              → sign out locally → Continue with Google (draft kept)
  └─ 5xx / network    → /account-status "We couldn't load your account" + Try again
```

**Account state.** `AuthProvider` holds the Cognito identity *and* the
backend answer (`account.status`: `none | active | pending | unregistered |
restricted | error`), in memory only. `GET /auth/me` runs on every app start
and every Google sign-in (Hub `signedIn` / `signInWithRedirect`), and again
in the background when the tab becomes visible, so suspensions take effect
without trusting any stored flag. `routeForAccount()` in
`src/features/auth/account.ts` is the single routing rule used by the
callback, all guards, and the registration step.

**Guards** (`src/routes/guards.tsx`): `/student/*` requires `active`;
`/signup` requires `unregistered`; `/verify-phone` additionally requires a
draft written by the same Cognito `sub`; `/account-status` covers
`pending | restricted | error`; `/connect-google` is the "session ended,
continue with Google to finish" screen for a signed-out user with a draft.

**Requests** (`src/features/auth/services/studentAccountApi.ts`): the access
token is read with `fetchAuthSession()` right before every attempt (never
cached); `credentials: 'omit'`, `cache: 'no-store'`; 503 retried with 1 s /
2 s / 4 s backoff; network failures retried for the lookup only; API Gateway
401/403 bodies without `code` are treated as `UNAUTHORIZED`. Registration is
sent once: the button is disabled in flight and concurrent calls share one
promise (a duplicate would only return 409 `ACCOUNT_ALREADY_REGISTERED`).

**Draft** (`onboardingDraft.ts`): names, E.164 phone, Terms, UI phone step,
and the owning Cognito `sub`. sessionStorage, 30-min TTL. Cleared on
success, conflict, restriction and sign-out; kept on `UNAUTHORIZED`;
discarded when a different Google account comes back.

**Callback robustness.** Amplify starts the code exchange from a module-level
listener as soon as it is configured, often before React mounts the page.
The callback page handles every ordering:

1. `getAuthenticatedUser()` is **parked by Amplify** until an in-flight
   exchange settles, so an error is never shown mid-exchange.
2. Hub outcomes are recorded from before `Amplify.configure()`
   (`redirectOutcome.ts`), so an early `signInWithRedirect_failure` is not lost.
3. `?error=` params (which Amplify leaves in the URL on failure) are read
   directly.
4. An already-established session succeeds immediately.
5. React StrictMode: the work runs once and navigates exactly once (tested).

**Logout.** Profile → Sign out → app state, onboarding draft, redirect
intent, and student-dashboard cache are cleared → Amplify `signOut()`
clears tokens and revokes the refresh token → browser goes to Cognito
`/logout` → returns to `VITE_COGNITO_SIGNOUT_URL` (`/` → `/login`).

---

## Dashboard identity and where state lives

### Who owns what

| Concern | Owner |
|---|---|
| Exchange the OAuth code, store tokens, refresh them, revoke on sign-out | **Amplify** (library code) |
| Tell Amplify to use `sessionStorage` (`amplifyConfig.ts`) | App code |
| Read a token and send it as `Authorization: Bearer` (`studentAccountApi.ts`) | App code, per request, in a local variable |
| Copy identity claims (`sub`, email, names; no tokens) into React state | `AuthProvider` |
| React to Amplify `Hub` events (`signedIn`, `signedOut`, `tokenRefresh_failure`) | `AuthProvider` |

Amplify's tokens (ID, access, refresh) live in `sessionStorage` under
`CognitoIdentityServiceProvider.*`. They survive a refresh and vanish when the
tab or window closes (a new tab has no session). App code never stores them in
state, Context, the query cache or its own storage.

### What is kept after sign-in or sign-up

| Data | Where | Notes |
|---|---|---|
| `user` — `userId` (Cognito `sub`, a string), `username`, `email`, `emailVerified`, `givenName`, `familyName`, `identityProvider` | `AuthProvider` state (memory) | Claims only; display and routing |
| `account` — `status` plus, for `active`/`pending`, `student` = `{ userId, studentId, firstName, lastName, email, phoneNumber, emailVerified, phoneVerified, accountStatus, accountType }` | `AuthProvider` state (memory) | The backend's answer from `GET /auth/me` or `POST /students/register`. **Never persisted**; re-derived on every app start, Google sign-in and tab refocus, so a suspension takes effect on the next lookup |
| Dashboard response (stats, applications, `data.student`) | TanStack Query cache, `['student-dashboard', <studentId>]` | Memory only; see [`API_AND_CACHING.md`](API_AND_CACHING.md) |
| Signup form draft, redirect intent | `sessionStorage` (`hmb.onboarding.draft`, `hmb.auth.redirectIntent`) | TTL 30 min / 15 min; no tokens |

Do not confuse the two ids: `useAuth().user.userId` is the **Cognito `sub`**
(string); `useAuth().account.student.userId` / `.studentId` are the **backend**
numeric ids.

After a page refresh the order is: Amplify finds the tokens →
`getAuthenticatedUser()` rebuilds `user` → `GET /auth/me` rebuilds `account` →
guards (which wait while `isLoading`) let an `active` student through → the
dashboard query runs.

### How the student API gets the student id

The dashboard call needs to know which student it is for. Today:

1. `account.student.studentId` (from `/auth/me` or registration) is read with
   `studentIdFromAccount(account)` (`account.ts`); it is `undefined` unless the
   account is `active` and the id is a finite number.
2. `useStudentDashboard()` uses it as part of the query key and passes it to
   `studentService.getDashboard({ signal, studentId })`. The query is disabled
   until the id is known.
3. `studentHttpGet` (`src/features/student/data/http.ts`) sends
   `Authorization: Bearer <access token>` in every environment. It uses the id
   only as a guard (and, on the LOCAL dev server only, as `X-Dev-Student-Id`).

There is no student id in `.env.local` (`VITE_DEV_STUDENT_ID` was removed).
The backend derives the student from the verified token; the frontend never
relies on a client-supplied id outside LOCAL, and `X-Dev-Student-Id` is
compiled out of DEV/PROD bundles. The `studentId` remains part of the query
key so the cache is scoped per student.

---

## Error handling

| Scenario | Behaviour |
|---|---|
| User cancels at Google | If Cognito returns an error to the callback (typically `access_denied`) the page shows "Google sign-in was cancelled…" with **Try again** (back to Continue with Google or Login). If the user just presses Back, the page restored from bfcache re-enables the button and Amplify clears the in-flight flow |
| Google/Cognito OAuth failure | "Google sign-in didn't complete… your Google account may not be allowed to use HireMeBot yet." DEV builds append the OAuth error code |
| Not an allowed Google test user | Google blocks the account on its own page. If the user is returned with an error, they see the message above. Pressing Back resets the button (bfcache handler) |
| Callback URL mismatch | Detected **before** redirecting when the app origin isn't in `VITE_COGNITO_REDIRECT_URL`. DEV shows the expected vs actual origin and what to change. A URL that is missing in Cognito itself shows Cognito's own `redirect_mismatch` page (it never returns to the app) — see §F checklist |
| Missing env config | App still renders. Sign-in shows "Sign-in isn't available right now" (DEV: lists missing variable names). Console lists names only |
| Network failure | "We couldn't reach the sign-in service…". The button re-enables for retry. A failed token exchange maps to the same retryable error |
| Session expires | Amplify refreshes silently. If refresh fails, the user is cleared and guards redirect to `/login` with the return path. Re-checked when the tab regains focus |
| Refresh on dashboard | Session restored from Amplify. A splash screen shows until the check finishes (no protected-page flash, no redirect loop) |
| Logout | State cleared even if the Cognito call fails. The error is recorded |
| Phone verification (no provider) | OTP form not rendered; the screen explains verification is unavailable and offers Continue. The service rejects with `PHONE_VERIFICATION_UNAVAILABLE` in every environment |
| Duplicate Google clicks | Ref guard + disabled/loading button → exactly one `signInWithRedirect` |
| Already signed in | `UserAlreadyAuthenticatedException` → resume (success page or dashboard) |

---

## Security notes

- **No secrets in the frontend.** The Google client secret exists only in the
  Cognito Google IdP configuration. The app client is public. A bundle scan
  found no `client_secret` / `clientSecret`.
- **Tokens:** never copied into React state, Web Storage, or logs by app
  code. Amplify stores them via its sessionStorage adapter. `getAccessToken()`
  is called right before every account-API request (`studentAccountApi.ts`)
  and the result lives only in a local variable; `getIdToken()` exists for
  future use. Tests assert tokens never reach the DOM or the user object.
  Any script running on the page can still read `sessionStorage`, so this
  narrows the exposure but does not remove it (HttpOnly cookies via a
  backend-for-frontend would).
- **Claims are display-only.** Amplify decodes the ID token it received from
  Cognito over TLS but does not verify signatures. The backend must verify
  JWTs and authorize every request.
- **Identity key:** Cognito `sub` (`AuthUser.userId`). Email is never used as
  an account-linking key.
- **Open-redirect protection:** return paths must start with `/student`, and
  `//`, `..`, backslashes, whitespace, and absolute URLs are rejected.
- **No simulated OTP:** the mock OTP service was deleted. No
  `phone_verified=true` is written anywhere. Legacy `hmb.mock.*` localStorage
  keys left by the long-removed mock auth (including its fake
  `phoneVerified: true` record and fake session) are still purged at startup
  (`purgeObsoleteLocalAuthState`).
- **Onboarding draft:** sessionStorage + TTL, no tokens or identifiers. The
  request builder never includes `phoneStep`.
- **No privileged Cognito APIs in the browser** (no `AdminLinkProviderForUser`,
  no `signUp()` for SMS).

---

## E. Test results

`typecheck` and `test` were last run on 2026-11-11 (Windows). The `build`,
bundle-scan, `npm audit` and live-Cognito rows below were measured on
2026-11-06 for the original Cognito change and have **not** been re-run since.

| Check | Result |
|---|---|
| `npm run typecheck` (`tsc -b --noEmit`) | ✅ pass (2026-11-11) |
| `npm test` (Vitest) | ✅ **31 files, 274 tests passing** (2026-11-11). Original baseline was 23 files / 121 tests |
| `npm run build` | ✅ pass (2026-11-06). Bundle 674 KB / 200.5 KB gzip (before: 587 KB / 172.5 KB). Amplify auth adds about +87 KB / +28 KB gzip. Vite's ">500 KB chunk" warning **already existed** before this change |
| `npm run lint` | ❌ **pre-existing failure:** no `eslint.config.*` exists for ESLint 9. Not fixed here (it needs new dev dependencies and rules unrelated to this task) |
| Production bundle scan | ✅ No mock OTP messages, dev hint, or `INVALID_OTP_FORMAT`. The three `123456` matches are Amplify's PKCE alphabet (×2) and mock job data. Only `hmb.mock.user` is the purge routine |
| `npm audit --omit=dev` | 3 **pre-existing** findings (react-router, zod). None from `aws-amplify`. Not upgraded (breaking majors, out of scope) |

**New automated coverage** (against an in-memory Amplify fake):

- **Signup form:** fields, invalid phone, terms required, missing name
  blocked, valid submit → OTP screen, no Cognito call, prefill on return
- **Mock OTP:** correct code, incorrect code, five malformed/incomplete
  codes, resend throttle, production rejection, `dev-simulated` (never
  "verified"), production build shows no OTP form or code
- **Google:** single `signInWithRedirect({provider:'Google'})` under repeated
  clicks, start-up errors re-enable the button, already-signed-in resume,
  callback-origin mismatch error, return path preserved
- **Callback:** routing on every `nextStep` and error class, draft keep/clear/ownership, return path, StrictMode
  single redirect, no premature error during the exchange, cancellation,
  rejected account, network failure, no sign-in in progress, no token leakage
- **Provider and guards:** session restore, loading gate, unauthenticated
  redirect with return path, network failure treated as signed out, logout
  clears state/draft/intent, logout tolerates failure, `tokenRefresh_failure`,
  Hub sign-in/sign-out, phone-step gating
- **Account API and registration:** `/auth/me` and `/students/register`
  request/response handling, 503 backoff, restriction and conflict codes,
  401 handling that keeps the draft, double-submit protection
- **Student identity on the dashboard call:** the live service sends the
  `studentId` it is given in `X-Dev-Student-Id` (and ignores any env
  variable), refuses to call the backend without one, and
  `useStudentDashboard` requests with the signed-in student's `studentId` and
  does not fetch while nobody is signed in
- **Cache isolation:** logout, session end and identity change remove the
  `['student-dashboard', *]` entries
- **Config:** exact Amplify v6 config shape, configure-once, sessionStorage
  token provider, missing-env handling with names-only logging, no secret in config

**Live checks against your Cognito domain** (no credentials needed — the same
requests a browser sends):

| Request | Result |
|---|---|
| `/oauth2/authorize` with this app's client ID, callback, `identity_provider=Google`, `openid email`, PKCE | ✅ 302 to `accounts.google.com`. Callback registered, Google enabled for this client, scopes accepted. Cognito asks Google for `openid email profile` |
| Same with an unregistered callback (`localhost:4173`) | Cognito `/error?error=redirect_mismatch` (confirms mismatches never return to the app) |
| `/logout?logout_uri=http://localhost:5173/` | ✅ 302 to `http://localhost:5173/`. Sign-out URL registered |
| `npm run dev` smoke | ✅ `/auth/callback?code=…` and `/student/dashboard` serve the app. Amplify modules resolve. `.env.local` values injected |

**Not tested here:** a full interactive Google login. No browser or Google
account was available, so **end-to-end OAuth success has not been
verified.** Run the manual checklist below.

### Manual test checklist

Run `npm run dev` and use **http://localhost:5173** (not `127.0.0.1`, not
`:4173`).

1. **Signup:** `/signup` → fill in the form → Continue → `/verify-phone`
   explains SMS verification isn't available yet.
2. **Continue** → registers the student (`POST /students/register`).
3. **Google:** click → the browser goes to Google (not a Cognito-hosted form)
   → choose an allowed test account → returns to `/auth/callback` →
   `GET /auth/me` → the signup form (new student) or the dashboard. After
   registering, the app lands on the dashboard directly (there is no success
   page).
4. **Refresh** `/student/dashboard` → still signed in.
5. **New tab** → `/student/dashboard` → sent to `/login` (expected with
   sessionStorage). Continue with Google → back on the dashboard.
6. **Return path:** signed out, open `/student/applications` → `/login` →
   Google → lands on `/student/applications`.
7. **Cancel:** start Google, then cancel/back out at Google → you return to
   the app with a cancellation message or a re-enabled button.
8. **Non-test user** (if the Google app is in Testing mode): Google blocks
   the account. Confirm the app recovers.
9. **Logout:** Profile → Sign out → Cognito logout → `/login`. Opening
   `/student/dashboard` redirects to login. Signing in again works.
10. **DevTools → Application:** tokens are only under sessionStorage
    `CognitoIdentityServiceProvider.*`. No tokens in the console. Draft key
    `hmb.onboarding.draft` holds no tokens.
11. **Production preview of the phone step:** `npm run build && npx vite
    preview --port 5173 --strictPort` → `/signup` → the phone step shows "SMS
    verification isn't available yet", with no OTP inputs.
12. **Regression:** dashboard, applications, details, profile, notifications,
    theme toggle, and mobile layout look and behave as before.

---

## F. Production readiness

**Do not describe the three-step signup as production-ready.** Blockers:

| Blocker | Owner | Notes |
|---|---|---|
| Real SMS OTP verification | Backend/AWS | Requires the AWS paid plan (End User Messaging SMS) or another provider. The frontend seam is `getPhoneVerificationService()` |
| Secure phone ↔ Google account linking | Backend | Server-side only, after real verification. See below |
| Deploy the PROD API | Backend | DEV (`api-dev`) is deployed with the Cognito authorizer and correct CORS. PROD `api.copilotnora.com` has no DNS record yet: create the API Gateway custom domain and allow the origin `https://student.copilotnora.com` |
| Server-side authorization | Backend | The authorizer verifies Cognito JWTs. The Lambda must derive the student from the token, enforce STUDENT role and ownership, and ignore `X-Dev-Student-Id` outside local `sam local` |
| Production callback / sign-out URLs | You (AWS console + Vercel) | The production URL isn't in the repo. Nothing was registered or assumed |
| Google OAuth consent screen | You (Google Cloud) | In **Testing** mode only listed test users can sign in. Publish the app for general use |

> **Hosting update:** deployment now targets Cloudflare Pages with separate
> DEV and PROD projects. Wherever the checklist below says Vercel or
> `<your-vercel-domain>`, follow
> [`FRONTEND_ENVIRONMENT_AND_DEPLOYMENT.md`](FRONTEND_ENVIRONMENT_AND_DEPLOYMENT.md)
> instead (callback/sign-out URLs are fixed per environment in
> Cloudflare Pages project variables — the env files are no longer committed).

### Before the first production deployment

1. **Cognito → User pool → App client `5rgjoisv64qhe70oulfla17id9` → Login pages:**
   - Allowed callback URLs: add `https://<your-vercel-domain>/auth/callback`
   - Allowed sign-out URLs: add `https://<your-vercel-domain>/`
   - Keep the localhost entries for development. URLs must match **exactly**
     (scheme, host, port, path, trailing slash).
2. **Vercel → Project → Settings → Environment Variables (Production):**

   | Variable | Value |
   |---|---|
   | `VITE_COGNITO_USER_POOL_ID` | `us-east-2_F582IgoSY` |
   | `VITE_COGNITO_CLIENT_ID` | `5rgjoisv64qhe70oulfla17id9` |
   | `VITE_COGNITO_DOMAIN` | `us-east-2f582igosy.auth.us-east-2.amazoncognito.com` |
   | `VITE_COGNITO_REDIRECT_URL` | `https://<your-vercel-domain>/auth/callback` |
   | `VITE_COGNITO_SIGNOUT_URL` | `https://<your-vercel-domain>/` |
   | `VITE_ACCOUNT_LOOKUP_URL` | stack output `AccountLookupUrl` (or set `VITE_API_BASE_URL`) |
   | `VITE_STUDENT_REGISTRATION_URL` | stack output `StudentRegistrationUrl` |
   | `VITE_STUDENT_API_MODE` | **removed** — must not be set (the build fails if it is) |

   `VITE_*` values are embedded at **build time**, so redeploy after
   changing them. Vercel **preview** deployments use per-deployment URLs.
   Either register a stable preview domain in Cognito or expect sign-in to
   fail there with the mismatch message. Comma-separated
   `VITE_COGNITO_REDIRECT_URL` values are supported.
3. **Routing:** `vercel.json` rewrites all paths to `index.html`, so
   `/auth/callback` and `/student/*` survive full reloads. Static assets
   (`/assets`, `/sw.js`, icons) are served first by Vercel's filesystem
   precedence.
4. **Local production builds** read `.env.local`, so they embed the
   localhost callback. That is fine for `vite preview --port 5173`, wrong for
   deployment. Vercel builds don't see `.env.local`.

---

## Backend integration and account linking

**Implemented** against `STUDENT_AUTH_API.md` (2026-11-07 contract):

| Endpoint | Frontend |
|---|---|
| `GET /api/v1/auth/me` | `lookupAccount()` → `AuthProvider.refresh()` |
| `POST /api/v1/students/register` | `registerStudent()` → `AuthProvider.registerStudent()` → `VerifyPhonePage` |

Local: `sam local start-api --env-vars env.json` on `http://127.0.0.1:3000`
with `VITE_API_BASE_URL=http://127.0.0.1:3000` (the backend allows the CORS
origin `http://localhost:5173`), or leave it empty to go through the Vite
`/api` proxy.

Still open:

- The student **dashboard** API (`src/features/student/data/http.ts`) now sends
  `Authorization: Bearer <access token>` like the account API. Confirm with a
  real signed-in user that the deployed dashboard Lambda resolves the student
  from the token (see [Dashboard identity](#dashboard-identity-and-where-state-lives)).
  Its error envelope uses `error`, not `code`.
- Phone ownership is not verified (verification is deferred). The backend stores the
  phone as unverified; the frontend never sends OTP values or a verified flag.

**Account linking rules (future, server-side only).** Two real verified
identities don't exist yet (the phone is simulated or deferred), so nothing
is linked today. When real phone verification exists:

1. The backend verifies phone ownership itself (OTP issued and checked
   server-side).
2. The backend associates the verified phone with the Cognito `sub` from a
   verified token. If two Cognito users must be merged,
   `AdminLinkProviderForUser` runs **server-side** with IAM credentials,
   never from React.
3. Never link on email alone or on an unverified phone number.

---

## G. Commands

```bash
# Install dependencies (aws-amplify is already in package.json)
npm install

# Configure local env (already done in this checkout's .env.local)
cp .env.example .env.local      # then set the VITE_COGNITO_* values

# Start the app — must be http://localhost:5173 for the Cognito callback
npm run dev

# Run tests
npm test                # once
npm run test:watch      # watch mode
npm run typecheck

# Production build (+ local preview on the registered port)
npm run build
npx vite preview --port 5173 --strictPort
```

---

## Known limitations

- **Session lifetime:** sessionStorage means each new tab, browser restart,
  or PWA relaunch needs one "Continue with Google" click. To persist
  sessions, remove `setKeyValueStorage(sessionStorage)` in
  `amplifyConfig.ts`; Amplify then uses localStorage (XSS-readable, contrary
  to the current project rule). The robust option is HttpOnly cookies via a
  backend-for-frontend.
- **Installed iOS PWA:** OAuth redirects out of a standalone PWA can open in
  an in-app browser context with separate storage. Test on a device before
  relying on installed-PWA sign-in.
- **Port must match:** use `localhost:5173`. Other ports and `127.0.0.1`
  show the configuration error.
- **`given_name` / `family_name`:** only present if Cognito attribute
  mapping provides them (Cognito asks Google for `profile`). The app treats
  them as optional. `fetchUserAttributes()` is not used because it needs the
  `aws.cognito.signin.user.admin` scope, which this client doesn't request.
- **Lint:** `npm run lint` fails until an ESLint 9 flat config is added (pre-existing).
- **Bundle size:** the single chunk was already over 500 KB. Consider
  code-splitting the student pages separately.

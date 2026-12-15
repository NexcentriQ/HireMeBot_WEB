# HireMeBot — Frontend

Mobile-first React PWA for the HireMeBot student authentication, onboarding and
dashboard. Built with Vite, TypeScript, Tailwind CSS, Radix primitives, and
TanStack Query. Sign-in uses **Amazon Cognito + Google** through AWS Amplify
v6; see [`docs/COGNITO_GOOGLE_AUTH.md`](docs/COGNITO_GOOGLE_AUTH.md) for the
integration, its limits, and production steps.

| Doc | What it covers |
| --- | --- |
| [`docs/COGNITO_GOOGLE_AUTH.md`](docs/COGNITO_GOOGLE_AUTH.md) | Google sign-in, account lookup/registration flow, token storage, production checklist |
| [`docs/API_AND_CACHING.md`](docs/API_AND_CACHING.md) | Student dashboard API call, TanStack Query cache, refresh/invalidation |
| [`docs/BACKEND.md`](docs/BACKEND.md) | Backend endpoints the frontend uses today, Cognito settings, deferred work |
| [`docs/FRONTEND_ENVIRONMENT_AND_DEPLOYMENT.md`](docs/FRONTEND_ENVIRONMENT_AND_DEPLOYMENT.md) | LOCAL / DEV / PROD configuration, build guards, Cloudflare Pages setup, CORS, rollback |

## Environments

One codebase, three environments, selected by the Vite mode of the npm script:

| Environment | Command | Backend | Deployed to |
| --- | --- | --- | --- |
| LOCAL | `npm run dev` | localhost / Vite `/api` proxy | your laptop |
| DEV | `npm run build:dev` | `https://api-dev.copilotnora.com` | Cloudflare `nora-student-dev` → `student-dev.copilotnora.com` (branch `develop`) |
| PROD | `npm run build:prod` | `https://api.copilotnora.com` | Cloudflare `nora-student-prod` → `student.copilotnora.com` (branch `master`) |

Builds fail if the configuration does not match the mode (e.g. a production
build pointing at the DEV or localhost API) — see
[`config/envRules.ts`](config/envRules.ts). `npm run build` is disabled on
purpose; pick `build:dev` or `build:prod`.

## Quick start

```bash
npm install
cp .env.example .env.local   # then fill in the VITE_COGNITO_* values
npm run dev
```

Then open http://localhost:5173 (the Cognito callback is registered for this
exact origin).

**Real backend only.** There is no mock or sample-data mode: LOCAL, DEV and
PROD all call a real backend, and a failed request shows an error with Retry —
it is never replaced by placeholder data. `VITE_STUDENT_API_MODE` no longer
exists; the build and dev server fail if it is still set anywhere.

| | Backend |
| --- | --- |
| LOCAL | `VITE_API_BASE_URL` (`http://127.0.0.1:3000`), or empty to use the Vite `/api` proxy → `VITE_API_PROXY_TARGET` (default `http://127.0.0.1:3000`; may be the DEV API, never PROD) |
| DEV | `https://api-dev.copilotnora.com` (mandatory; no same-origin or localhost fallback) |
| PROD | `https://api.copilotnora.com` (mandatory; no fallback) |

**Authentication.** Sign-in is real Cognito Google sign-in. Every API call
(`GET /api/v1/auth/me`, `POST /api/v1/students/register`,
`GET /api/v1/student/applications`) carries `Authorization: Bearer <Cognito
access token>`; the backend derives the student from the verified token. The
only extra is on the **LOCAL dev server**: the dashboard request also sends
`X-Dev-Student-Id` (the signed-in student's `studentId`) because a backend
started with `sam local` has no Cognito authorizer. That header is compiled
out of DEV/PROD bundles (`npm run verify:env` asserts it).

**Phone verification.** No SMS provider exists in any environment. The signup
phone step tells the student verification isn't available yet; the backend
stores the phone as unverified. There is no simulated OTP code.

## Scripts

| Command             | Purpose                                                     |
| ------------------- | ----------------------------------------------------------- |
| `npm run dev`       | Start the Vite dev server with HMR (mode `localdev`)        |
| `npm run build:dev` | Regenerate icons, type-check, build the DEV bundle (mode `development`, incl. PWA) |
| `npm run build:prod`| Same for PROD (mode `production`)                           |
| `npm run build:local`| Localhost-only bundle for `npm run preview` (never deploy) |
| `npm run build`     | Disabled on purpose (prints the commands above)             |
| `npm run verify:env`| Real builds of every pass/fail environment scenario into `dist-verify/` |
| `npm run preview`   | Serve the last build in `dist/` locally                     |
| `npm run typecheck` | Run only TypeScript project references                      |
| `npm run test`      | Run the Vitest suite once                                   |
| `npm run test:watch`| Run Vitest in watch mode                                    |
| `npm run icons`     | Regenerate the PWA icons (`scripts/generate-icons.mjs`)     |

`npm run lint` is listed in `package.json` but does not work yet: ESLint 9 is
installed and there is no `eslint.config.*` file.

## Project structure

```
src/
├── app/              App shell (App.tsx routes), ThemeProvider
├── components/
│   ├── common/       Logo, backdrop, ToastProvider, theme toggle, Google mark, ComingSoonDialog
│   ├── layout/       AuthLayout, StudentLayout
│   └── ui/           Button, Input, Checkbox, Select, Label, Dialog, Badge primitives
├── features/
│   ├── auth/         AuthProvider, account state, pages, OTP components,
│   │                 services (Amplify/Cognito, account API, signup draft,
│   │                 redirect intent, phone verification), zod schemas
│   └── student/      Dashboard pages, hooks (TanStack Query), data layer
│                     (HTTP helper, API service), date/target helpers
├── lib/              env.ts (typed VITE_* reader), utils (cn, maskPhone, sleep)
├── routes/           Route guards + NotFound page
├── styles/           Global Tailwind layer + CSS variables
└── test/             Vitest setup, in-memory Amplify + account-API fakes, render helpers
```

## State management

There is **no Redux, Zustand or other global store**. State is split by where
it comes from:

| State | Where it lives | Lifetime |
| --- | --- | --- |
| Cognito tokens (ID / access / refresh) | **Amplify**, in `sessionStorage` | Page refresh survives; tab close ends the session. App code never copies tokens. |
| Signed-in identity (`user`) and backend account (`account`, incl. `account.student.studentId`) | `AuthProvider` React Context (`useState`) | In memory only; rebuilt from the Amplify session + `GET /auth/me` on every app start, Google sign-in and tab refocus |
| Student dashboard response (stats, applications, `data.student`) | TanStack Query cache, key `['student-dashboard', <studentId>]` | In memory; 1 h fresh, 2 h GC, hourly refetch while visible, midnight invalidation; cleared on logout |
| Theme | `ThemeProvider` Context | Persisted in `localStorage` (`hiremebot-theme`) |
| Toasts | `ToastProvider` Context | In memory, 4 s auto-dismiss |
| Signup form draft | `sessionStorage` `hmb.onboarding.draft` | 30 min TTL; cleared on registration, restriction, conflict and logout |
| OAuth redirect intent (flow + return path) | `sessionStorage` `hmb.auth.redirectIntent` | 15 min TTL |
| Forms and UI state (pagination, search, dialogs, tabs) | Component-local `useState`; signup form uses react-hook-form + zod | Component lifetime |

How the pieces connect: after Google sign-in, `AuthProvider` asks the backend
who the identity is (`GET /auth/me`). The answer (`account.status`:
`none | unregistered | pending | active | restricted | error`) drives routing
through the guards. For an `active` student, `account.student.studentId` is
passed to the dashboard query, which both scopes the cache key and is sent in
the request header. Nothing about the account is persisted, so a suspension
takes effect on the next lookup. Details: [`docs/COGNITO_GOOGLE_AUTH.md`](docs/COGNITO_GOOGLE_AUTH.md)
and [`docs/API_AND_CACHING.md`](docs/API_AND_CACHING.md).

## Theming

- Themes: `light`, `dark`, and `system` (default). The chosen value persists
  in `localStorage` under `hiremebot-theme`.
- The initial theme is applied synchronously in `index.html` to avoid a flash
  of the wrong theme on first paint.
- Colors are defined as HSL CSS variables in `src/styles/globals.css` and
  consumed through Tailwind tokens — no hardcoded hex values in components.

## Mobile & PWA

- Viewport is `width=device-width, initial-scale=1, viewport-fit=cover` with
  safe-area padding utilities (`.safe-top`, `.safe-bottom`).
- Bottom navigation only appears on authenticated student routes.
- Service worker is generated by `vite-plugin-pwa` with `registerType:
  autoUpdate`. **It never caches API responses or JWTs** — `/api/*` and
  `/auth/callback` are in the `navigateFallbackDenylist`, `/api/*` has an
  explicit `NetworkOnly` runtime rule, and no rule targets authenticated
  requests.
- Install prompt is handled by the browser; valid icons at 192/512 and a
  maskable 512 variant are generated by `scripts/generate-icons.mjs`.
- Hosting is Cloudflare Pages, which serves `index.html` for unknown paths
  (SPA mode) so deep links such as `/auth/callback` survive a full reload;
  `public/_headers` adds security headers. `vercel.json` is a leftover from the
  previous host and is not used by Cloudflare.

## Authentication

- `src/features/auth/amplifyConfig.ts` — configures Amplify once at startup
  (tokens in `sessionStorage`).
- `src/features/auth/services/authService.ts` — Google sign-in, session,
  tokens, sign-out, and OAuth callback completion.
- `src/features/auth/services/studentAccountApi.ts` — `GET /api/v1/auth/me`
  and `POST /api/v1/students/register`, sent with the Cognito access token as
  a Bearer token.
- `src/features/auth/AuthProvider.tsx` — React auth state: `user`,
  `isAuthenticated`, `account`, `isLoading`, `error`, plus `loginWithGoogle`,
  `logout`, `refresh` and `registerStudent`.
- `src/features/auth/account.ts` — `AccountState`, `routeForAccount()` (the
  single "where does this account belong?" rule) and `studentIdFromAccount()`.
- `src/routes/guards.tsx` — guards driven by `account.status`: `/student/*`
  requires an `active` student.
- `src/features/auth/services/phoneVerification.ts` — phone verification
  seam; every environment currently reports it as unavailable (no SMS
  provider, no simulated OTP).

Full details: [`docs/COGNITO_GOOGLE_AUTH.md`](docs/COGNITO_GOOGLE_AUTH.md).

## Testing

```bash
npm run test
```

Vitest + React Testing Library cover:

- Build-time environment rules (`config/__tests__/envRules.test.ts`): DEV/PROD/LOCAL
  isolation, missing/invalid variables, secret-looking variables, Cloudflare branch guard

- `signupSchema` validation (names, terms, phone normalization)
- Cognito auth service, Amplify config, OAuth callback, auth provider, and the
  signup → phone step → Google → register flow (against in-memory Amplify and
  account-API fakes)
- The account API client (`/auth/me`, `/students/register`, error mapping)
- Phone verification service (always "unavailable"; no simulated OTP in any environment)
- `OtpInput` typing, paste, non-numeric filtering, `onComplete`
- `useResendCountdown` ticking + restart
- `ThemeProvider` dark class + persistence
- Route guards redirecting by account status
- Student dashboard: shared cache (one request across pages), profile as a
  selector over the dashboard query, midnight invalidation, refetch-error
  banner, logout cache isolation, and the HTTP helper (Bearer token on every
  call, no dev header outside LOCAL, no same-origin fallback in DEV/PROD)
- Environment guards (the removed `VITE_STUDENT_API_MODE` is rejected; DEV/PROD
  can only use their own backend)

Unit tests cannot call a real API, so they run the real service and HTTP code
against in-memory fakes under `src/test/` (`fakeStudentDashboardApi.ts`,
`fakeStudentAccountApi.ts`, `fakeAmplifyAuth.ts`, test-only fixtures). Nothing
in `src/test/` is imported by application code or shipped in a bundle.

## Student dashboard

Screens under `/student/*`. They are reachable only by a registered, `active`
student (see the guards). All of them read from the
single dashboard query documented in
[`docs/API_AND_CACHING.md`](docs/API_AND_CACHING.md).

- `/student/dashboard` — greeting from `data.student`, monthly and today's
  progress cards (server-supplied values), statistics cards (the In Review /
  Interviews / Offers tiles are previews that open a shared `ComingSoonDialog`),
  weekly activity chart, and a Refresh button
- `/student/applications` — "Today's Applications": search by company or job
  title across **all** pages, client-side pagination, empty state, and a
  "showing previously loaded data" banner if a refresh fails
- `/student/applications/:id` — company header, job-posting link, job details,
  resume / cover-letter document links, and an "unavailable" state
- `/student/profile` — name, email, phone and verification from
  `data.student` (never from the Cognito session); Theme cycles System → Light
  → Dark; Help, Privacy and Terms open placeholder dialogs; Edit opens a
  coming-soon dialog; Sign out
- `/student/notifications` — All / Application Updates / System tabs, each
  rendering a tab-specific empty state (no fake notification records)

### Targets math

`src/features/student/lib/targets.ts` holds pure helpers
(`countWeekdaysInMonth`, `computeDailyTarget`, `computeMonthlyTarget`:
50 applications per weekday, 0 on weekends, percent clamped to 100). They are
unit-tested, but the dashboard displays the **server's** `monthlyProgress` /
`todayProgress` values as returned.

### Data source

- All data comes from the real backend's `GET /api/v1/student/applications`;
  a failed request shows an error card with Retry and never placeholder data.
- Preview tiles (In Review / Interviews / Offers / Rejected) show no numbers —
  the backend does not return them yet. They are marked "Coming Soon" and open
  `ComingSoonDialog`. They never navigate.

## What is **not** implemented (yet)

- Real SMS phone verification and secure phone ↔ Google account linking — see
  `docs/COGNITO_GOOGLE_AUTH.md` (Production readiness).
- Backend deployment for PROD: `api.copilotnora.com` has no DNS record yet, so
  a PROD bundle cannot reach its API until the API Gateway custom domain exists.
- Deployment of the account API (`/auth/me`, `/students/register`) — the
  frontend is integrated; the production URL and CORS origin still need to be
  configured.
- Live notifications (no polling / WebSocket / push). Bell navigates to the
  future-release Notifications page.
- Profile editing (Edit opens a coming-soon dialog).
- Real interview, offer, or review tracking (preview placeholders only).
- Cache persistence across reloads (`persistQueryClient` is not used).
- Recruiter and Manager experiences (restricted — not part of this phase).
- Email/password signup, forgot-password, and email OTP (intentionally out of
  scope per spec).

See [`docs/BACKEND.md`](docs/BACKEND.md) for the full list of backend
dependencies and Cognito configuration still required.

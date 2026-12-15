# Frontend environments and deployment (LOCAL / DEV / PROD)

Student frontend of Nora (NexcentriQ Pvt Ltd) — React + Vite, hosted on
Cloudflare Pages. This file is the single reference for how configuration is
split across environments, how builds are protected against pointing at the
wrong backend, and what has to be entered in Cloudflare / AWS by hand.

## 1. Architecture overview

```
Browser ──► Cloudflare Pages (static React bundle, one project per environment)
   │
   ├──► AWS Cognito (Google sign-in, Authorization Code + PKCE)   one user pool per environment
   └──► Backend API  https://api[-dev].copilotnora.com  (AWS API Gateway + Java Lambda ──► Railway MySQL)
```

* One codebase, three environments. The **Vite mode** chosen by the npm script
  is the single, explicit selector of the environment.
* **Every environment uses a real backend.** There is no mock / sample-data
  mode, no "data mode" variable and no simulated OTP. If a request fails the UI
  shows an error with Retry, never placeholder data.
* The browser only ever talks to the backend and Cognito. The database is
  reached exclusively by the backend.
* Everything `VITE_*` is public (it is compiled into the bundle). The frontend
  config is **not** a security boundary — the backend must authorize every call.

## 2. The three environments

| | LOCAL | DEV | PROD |
|---|---|---|---|
| Purpose | Laptop development | Deployed test environment | Real customers |
| Command | `npm run dev` | `npm run build:dev` | `npm run build:prod` |
| Vite mode | `localdev` | `development` | `production` |
| Variables come from | your git-ignored `.env.local` (template `.env.example`) | Cloudflare project `nora-student-dev` | Cloudflare project `nora-student-prod` |
| Student app URL | `http://localhost:5173` | `https://student-dev.copilotnora.com` | `https://student.copilotnora.com` |
| Backend | localhost (`http://127.0.0.1:3000` or Vite `/api` proxy) | `https://api-dev.copilotnora.com` | `https://api.copilotnora.com` |
| Cloudflare project | – | `nora-student-dev` | `nora-student-prod` |
| Git branch | any | `develop` | `master` |

Other planned apps (not part of this repo, listed for CORS/cookie planning):
website `dev.copilotnora.com` / `copilotnora.com`, recruiter
`recruiter-dev.copilotnora.com` / `recruiter.copilotnora.com`. The student app
does not reference them today, so no variable exists for them.

### Where each value is maintained (one source of truth per environment)

Env files are **not committed** (removed from git); each environment gets its
whole set from exactly one place:

| Environment | Source | Contains |
|---|---|---|
| LOCAL | `.env.local` (git-ignored; copy `.env.example`) | `VITE_APP_ENV=local`, optional API/proxy URLs, your Cognito values |
| DEV | Cloudflare project `nora-student-dev` → Variables (Production **and** Preview) | all seven variables below |
| PROD | Cloudflare project `nora-student-prod` → Variables (Production only) | all seven variables below |

The seven DEV / PROD variables: `VITE_APP_ENV`, `VITE_API_BASE_URL`,
`VITE_COGNITO_USER_POOL_ID`, `VITE_COGNITO_CLIENT_ID`, `VITE_COGNITO_DOMAIN`,
`VITE_COGNITO_REDIRECT_URL`, `VITE_COGNITO_SIGNOUT_URL`. Values are in §3.

> Nothing is guessed if one is missing: the build fails
> (`VITE_API_BASE_URL is required…`, `VITE_APP_ENV is missing…`) rather than
> falling back to localhost or same-origin. The build also checks every value
> against the **mode**, so a DEV value pasted into the PROD project is rejected.

### Vite precedence (why `.env.local` needs care)

Highest first: real environment variables (Cloudflare) → `.env.[mode].local` →
`.env.[mode]` → `.env.local` → `.env`.

* `.env.local` is loaded in **every** mode except `test` — it is not
  LOCAL-only. That is why LOCAL has its own mode (`localdev`) and why DEV/PROD
  values are validated against the mode instead of trusted.
* Cloudflare builds from a clean Git checkout, so your laptop files never reach
  them. **Never deploy a `dist/` built on a laptop.**

## 3. Environment variable reference

| Variable | Purpose | Required | Public? | LOCAL | DEV | PROD | Read in |
|---|---|---|---|---|---|---|---|
| `VITE_APP_ENV` | Environment label; must equal the mode | Yes | Public | `local` | `development` | `production` | `config/envRules.ts`, `src/lib/env.ts` (`appEnvironment()`) |
| `VITE_API_BASE_URL` | Backend base URL (also enforced at runtime: DEV/PROD bundles never fall back to same-origin/localhost) | DEV/PROD: yes. LOCAL: optional (empty = Vite `/api` proxy) | Public | `http://127.0.0.1:3000` or empty | `https://api-dev.copilotnora.com` | `https://api.copilotnora.com` | `src/lib/env.ts` (`apiBaseUrl()`, `accountApiEnv()`) → `studentAccountApi.ts`, `http.ts` |
| `VITE_ACCOUNT_LOOKUP_URL` / `VITE_STUDENT_REGISTRATION_URL` | Full-URL overrides for `/auth/me` and `/students/register` (both or neither) | No | Public | unset (localhost only) | unset | unset | `src/lib/env.ts` |
| `VITE_COGNITO_USER_POOL_ID` | Cognito user pool | DEV/PROD: yes | Public | your pool | DEV pool | PROD pool | `src/lib/env.ts` → `amplifyConfig.ts` |
| `VITE_COGNITO_CLIENT_ID` | Cognito public app client | DEV/PROD: yes | Public | your client | DEV client | PROD client | same |
| `VITE_COGNITO_DOMAIN` | Cognito hosted domain (no scheme) | DEV/PROD: yes | Public | your domain | DEV domain | PROD domain | same |
| `VITE_COGNITO_REDIRECT_URL` | OAuth callback (must be registered on the app client) | DEV/PROD: yes | Public | `http://localhost:5173/auth/callback` | `https://student-dev.copilotnora.com/auth/callback` | `https://student.copilotnora.com/auth/callback` | same, `authService.ts` |
| `VITE_COGNITO_SIGNOUT_URL` | OAuth sign-out URL (must be registered) | DEV/PROD: yes | Public | `http://localhost:5173/` | `https://student-dev.copilotnora.com/` | `https://student.copilotnora.com/` | same |
| `VITE_API_PROXY_TARGET` | Vite dev proxy target | No | Public | unset (→ `http://127.0.0.1:3000`) | n/a | n/a | `vite.config.ts` (dev server only) |
| `VITE_STUDENT_API_MODE` | **Removed.** Used to select mock data. The build and dev server **fail** if it is set to anything | – | – | forbidden | forbidden | forbidden | `config/envRules.ts` |
| `VITE_DEV_STUDENT_ID` | **Obsolete** (ignored by the code; may linger in old `.env.local`) | No | – | remove | forbidden | forbidden | – |

No variable here is secret.

## 4. Local development

```bash
npm install
cp .env.example .env.local        # fill VITE_COGNITO_* with your pool values (keep VITE_APP_ENV=local)
npm run dev                       # http://localhost:5173  (mode "localdev")
```

* The dev server refuses any mode other than `localdev` (`npx vite` alone fails
  with a message pointing here).
* API: leave `VITE_API_BASE_URL` empty to use the `/api` proxy, or set
  `http://127.0.0.1:3000`. `VITE_API_PROXY_TARGET` may be localhost or the DEV
  API, never PROD. To develop against the real DEV backend, set
  `VITE_API_PROXY_TARGET=https://api-dev.copilotnora.com` (the Cognito token is
  sent; your localhost callback must be registered on that app client).
* Dev-only student header: against a local `sam local` backend (no Cognito
  authorizer) the dashboard request additionally carries `X-Dev-Student-Id`.
  It is gated by `import.meta.env.DEV` and `VITE_APP_ENV=local`, so it is
  compiled out of every built bundle (`npm run verify:env` checks this).
* `npm run build:local && npm run preview` serves a localhost-only bundle at
  `http://localhost:4173` — note the Cognito callback is registered for `:5173`
  so sign-in is not testable on the preview port.
* `npm run build` is **disabled on purpose** (prints the three valid commands).

## 5. DEV build

```bash
npm run build:dev        # icons → tsc -b → vite build --mode development → dist/
```

Requires all seven variables in the environment (Cloudflare provides them from
the project variables; see §2). The bundle calls only
`https://api-dev.copilotnora.com`.

## 6. PROD build

```bash
npm run build:prod       # icons → tsc -b → vite build --mode production → dist/
```

Same with the PROD project's variables; the bundle calls only
`https://api.copilotnora.com`. On Cloudflare it additionally refuses to run
unless the branch is `master` (`CF_PAGES_BRANCH`).

### What the build rejects (`config/envRules.ts`, enforced in `vite.config.ts`)

The expected environment comes from the **mode**, not from the variables.

* unsupported mode; missing/unsupported/mismatching `VITE_APP_ENV`
* DEV↔PROD cross-pointing, either environment pointing at localhost
* missing `VITE_API_BASE_URL` in DEV/PROD (no localhost or same-origin fallback)
* invalid URL, non-HTTPS remote API, API URL with path/query/credentials, look-alike hosts
* Cognito callback/sign-out URLs on another environment's origin; missing Cognito variables; `.env.example` placeholders
* account API URL overrides that leave the environment's API origin, or are set singly
* `VITE_STUDENT_API_MODE` set to anything, in any mode, build or dev server (the mock switch no longer exists)
* secret-looking `VITE_*` names (`SECRET`, `TOKEN`, `API_KEY`, `PASSWORD`, …) and any `VITE_DEV_*` in DEV/PROD
* on Cloudflare: `localdev` builds, and `production` builds of any branch other than `master`

Error messages name the variable and never print its value.

## 7. Cloudflare Pages

Two independent Pages projects connected to the **same** GitHub repository
(`NexcentriQ/HireMeBot_WEB`). Nothing has been created or deployed by this work.

| Setting | DEV | PROD |
|---|---|---|
| Project name | `nora-student-dev` | `nora-student-prod` |
| Production branch | `develop` (exact, lowercase — see note) | `master` |
| Framework preset | React (Vite) | React (Vite) |
| Root directory | `/` (leave empty — the app is at the repo root) | `/` |
| Build command | `npm run build:dev` | `npm run build:prod` |
| Build output directory | `dist` | `dist` |
| Node.js | 22 via `.node-version` (committed) | 22 |
| Variables → Production | all seven (§2), DEV values: `https://api-dev.copilotnora.com`, `https://student-dev.copilotnora.com/auth/callback`, … (DEV pool) | all seven, PROD values (PROD pool) |
| Variables → Preview | same seven as Production (DEV) | **none** |
| Preview deployments | Enabled for non-production branches (they build with `build:dev`, so they hit only the DEV API) | **Disabled** (Settings → Builds → Branch control → Preview branches: None) |
| Custom domain | `student-dev.copilotnora.com` | `student.copilotnora.com` |
| Backend | `https://api-dev.copilotnora.com` | `https://api.copilotnora.com` |

Notes:

* **Branch names are case-sensitive.** The GitHub remote currently has both
  `develop` (the real, current branch) and `Develop` (stale, points at the
  initial commit). Pick `develop` in Cloudflare and consider deleting `Develop`.
  The repository's main branch is `master` (not `main`).
* **Preview safety.** A preview build uses its project's build command: in the
  DEV project that is `build:dev` (DEV backend only); in the PROD project
  previews are off, and even if someone turns them on the build fails for any
  branch other than `master`. The two projects must never share values; the
  build rejects a value that belongs to the other environment.
* Previews live on `*.pages.dev` URLs, which are not registered Cognito
  callbacks: sign-in there shows the app's "callback origin mismatch" message.
  Use them for visual review only (or protect them with Cloudflare Access).
* Do not add `VITE_*` secrets to Cloudflare. Secrets stay in AWS Secrets Manager.

## 8. Domain mapping

| App | DEV | PROD |
|---|---|---|
| Main website | dev.copilotnora.com | copilotnora.com |
| **Student application (this repo)** | **student-dev.copilotnora.com** | **student.copilotnora.com** |
| Recruiter application | recruiter-dev.copilotnora.com | recruiter.copilotnora.com |
| Backend API | api-dev.copilotnora.com | api.copilotnora.com |

DNS (Cloudflare) and API Gateway custom domains are **not** created by this
work. Attaching a custom domain to a Pages project creates its CNAME.

## 9. Backend integration requirements

All remote calls are `fetch` with `credentials: 'omit'` (no cookies).

| Call | Method / path | Headers sent |
|---|---|---|
| Account lookup | `GET {API}/api/v1/auth/me` | `Authorization: Bearer <Cognito access token>`, `Accept` |
| Registration | `POST {API}/api/v1/students/register` | same + `Content-Type: application/json` |
| Dashboard | `GET {API}/api/v1/student/applications` | `Authorization: Bearer <Cognito access token>`, `Accept` (LOCAL dev server only: plus `X-Dev-Student-Id`) |

**CORS allowed origins** (exact origins, no wildcard; the app sends no cookies,
so `Access-Control-Allow-Credentials` is not needed):

| Environment | Allowed origin |
|---|---|
| LOCAL | `http://localhost:5173` |
| DEV | `https://student-dev.copilotnora.com` |
| PROD | `https://student.copilotnora.com` |

Allowed methods: `GET, POST, OPTIONS`; allowed request headers:
`Authorization, Content-Type` (`Accept` is CORS-safelisted; add `X-Dev-Student-Id` only for LOCAL against a backend without an authorizer — deployed APIs must not honour it).
No other origin is required: the website/recruiter apps do not call this
frontend, and there are no WebSockets, payments, uploads or presigned-URL
fetches in the code (documents are plain links returned by the API).

**Cognito (per environment, separate user pool / app client recommended):**

| | DEV | PROD |
|---|---|---|
| Allowed callback URL | `https://student-dev.copilotnora.com/auth/callback` | `https://student.copilotnora.com/auth/callback` |
| Allowed sign-out URL | `https://student-dev.copilotnora.com/login` | `https://student.copilotnora.com/login` |
| OAuth | Authorization code + PKCE, scopes `openid email`, provider Google, public client (no secret) |

**Backend status (probed 2026-12-15 with unauthenticated requests):**

| | DEV `https://api-dev.copilotnora.com` | PROD `https://api.copilotnora.com` |
|---|---|---|
| DNS | resolves (API Gateway) | **no DNS record** — host does not resolve |
| `GET /api/v1/student/applications`, `GET /api/v1/auth/me`, `POST /api/v1/students/register` | `401 {"message":"Unauthorized"}` (routes exist; unknown route → `404`) | unreachable |
| CORS preflight from the student origin | `204`, `Access-Control-Allow-Origin: https://student-dev.copilotnora.com`, methods `GET,OPTIONS,POST`, headers `authorization,content-type`; a foreign origin gets no CORS headers | unreachable |

* A call with a real Cognito token (full sign-in → dashboard) has not been exercised
  from this repo; do it once in the browser (checklist §12) to confirm the Lambda
  resolves the student from the token alone.
* PROD needs the API Gateway custom domain, certificate and DNS record for
  `api.copilotnora.com` (with CORS for `https://student.copilotnora.com`) before a
  PROD build can work end-to-end.
* Cognito user pools/app clients for DEV and PROD with the URLs above, and Google IdP configured in each.

## 10. Security considerations

* VITE variables are public. Do not add AWS keys, DB credentials, JWT secrets,
  OAuth client secrets, AI or payment secret keys. The build rejects secret-looking names.
* `.gitignore` ignores every `.env*` file except the non-secret template
  `.env.example`. DEV/PROD values live in the Cloudflare projects, never in Git.
* Student API calls authenticate with the Cognito Bearer token in every
  environment. `X-Dev-Student-Id` is LOCAL-only and compiled out of built bundles.
* Hosting headers: `public/_headers` sets `X-Content-Type-Options`,
  `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, and
  `X-Robots-Tag: noindex` on `*.pages.dev` and `student-dev`. A
  Content-Security-Policy is **not** enabled yet: roll one out as
  `Content-Security-Policy-Report-Only` first. It must allow `connect-src`
  for the environment's API origin and `https://<cognito-domain>` and
  `https://cognito-idp.<region>.amazonaws.com`, `style-src`/`font-src` for
  `fonts.googleapis.com`/`fonts.gstatic.com` (used by `index.html`), and
  `worker-src 'self'` for the PWA service worker.
* Tokens stay in Amplify's `sessionStorage` (unchanged); the service worker
  never caches `/api/*`.
* Environment isolation is enforced at build time and by Cloudflare branch
  controls; the backend must still authorize each request and use per-environment
  Cognito pools, so a DEV token is not valid on PROD.

## 11. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `Environment validation failed for mode "…"` | Read the listed bullets; fix the variable named. Values are never printed. |
| `VITE_… is required` / `VITE_APP_ENV is missing` on Cloudflare | Add the missing variable (all seven, §2) in the project's *Production* (and, for DEV, *Preview*) variables. |
| `VITE_DEV_STUDENT_ID is a development-only variable` when running `build:dev` on a laptop | Leftover in your personal `.env.local`; delete the line (the code ignores it). |
| `VITE_STUDENT_API_MODE was removed` | The mock/live switch no longer exists. Delete the variable from `.env.local`, your shell and the Cloudflare project. |
| Dashboard shows an error card (401/403) | The API rejected the Cognito token: check the user pool the API's authorizer trusts matches this environment's `VITE_COGNITO_*`. Data is never faked. |
| `A PROD build on Cloudflare Pages is only allowed for the "master" branch` | The PROD project is building a non-master branch (previews on) or the DEV project uses `build:prod`. Fix branch control / build command. |
| `npm run build` exits with a message | Intentional; use `build:dev`, `build:prod` or `build:local`. |
| `The dev server only runs in mode "localdev"` | Use `npm run dev`. |
| Browser CORS error against the API | The API's allowed origin list is missing this environment's student origin (section 9). |
| Cognito `redirect_mismatch` | The callback/sign-out URL is not registered on that environment's app client. |
| Direct link `/student/dashboard` 404s | Do not add a `404.html`; Pages then serves `index.html` (SPA mode). |

## 12. Deployment validation checklist

- [ ] `npm ci && npm run typecheck && npm test` pass on a clean checkout
- [ ] `npm run verify:env` → all scenarios behave as required
- [ ] DEV/PROD Cloudflare build logs show the right command and finish
- [ ] Bundle contains only the environment's API origin (the build artifacts in `dist-verify/` after `verify:env`)
- [ ] Custom domain active and HTTPS valid
- [ ] `https://<student-domain>/student/dashboard` loads on a hard refresh (SPA fallback)
- [ ] Response headers from `_headers` present (`curl -I`)
- [ ] CORS preflight from the student origin succeeds; other origins are rejected
- [ ] Google sign-in round-trip works and returns to `/auth/callback`
- [ ] `GET /api/v1/auth/me` returns 200/expected status with a valid token
- [ ] Signed in on DEV, the dashboard shows the student's real data (network tab: `GET api-dev…/api/v1/student/applications` → 200, no `X-Dev-Student-Id`, `Authorization: Bearer …` present)
- [ ] No request from DEV hits `api.copilotnora.com` and vice-versa (browser network tab)
- [ ] PROD project has previews disabled

## 13. Rollback recommendations

* Cloudflare Pages keeps every deployment: Deployments → pick the last good
  production deployment → **Rollback to this deployment**. No rebuild needed.
* Or `git revert` the bad commit on `master`/`develop` and let Cloudflare rebuild.
* Roll back the frontend before the backend when an API change is breaking; keep
  the API backward-compatible across one release so the old bundle keeps working.
* The PWA service worker (`autoUpdate`) picks up a rolled-back bundle on the
  next load; users on a stale worker refresh once.

## 14. Known limitations

* `npm run lint` has never worked (ESLint 9, no `eslint.config.*`); not changed here.
* PROD API `api.copilotnora.com` has no DNS record yet (see §9).
* No SMS provider exists: every environment skips the OTP step and stores the phone as unverified.
* No Content-Security-Policy yet (see section 10).
* `vercel.json` is unused by Cloudflare and kept untouched; remove it when Vercel is retired.
* Node 22 is pinned for Cloudflare; the local verification ran on Node 24.13.
* `npm audit --omit=dev` reports 4 advisories (react-router, react-router-dom,
  zod, fast-xml-parser) — pre-existing, not addressed here (no dependency upgrades).
* `npm run verify:env` builds unbundled copies on the machine it runs on; it
  proves guard behaviour, not the Cloudflare dashboard settings.

## 15. Remaining infrastructure dependencies

1. Create Cognito pools/app clients (DEV, PROD) and Google IdP; register callback/sign-out URLs (section 9).
2. Deploy the account API and dashboard API behind the `api.` custom domain (`api-dev.` already exists) with the CORS list above.
3. Create the two Cloudflare Pages projects and custom domains (section 7).
4. Enter the seven variables per project (§2).
5. Create `api.copilotnora.com` (API Gateway custom domain + DNS) for PROD.
6. Decide on CSP rollout and, optionally, Cloudflare Access for previews.

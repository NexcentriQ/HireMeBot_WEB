# Backend & Cognito dependencies

> **Status (2026-12-24):** the **mobile app** (Expo / React Native, see
> [`MOBILE_ARCHITECTURE.md`](MOBILE_ARCHITECTURE.md)) signs students in with
> Google through the Amazon Cognito Hosted UI (Authorization Code + PKCE, a
> **public mobile app client**, system browser) and is integrated with the
> student account API (`GET /api/v1/auth/me`, `POST /api/v1/students/register`)
> and the student dashboard API (`GET /api/v1/student/applications`). The
> registration/OTP endpoints in the last sections are the **deferred**
> reference design for server-side phone verification; the app does not call
> them. The earlier web client (AWS Amplify, `sessionStorage`) is retired on
> this branch and remains only on `master` / `develop`.
>
> **Deployment status (last checked 2026-12-15, not re-checked):** on
> `https://api-dev.copilotnora.com` the three routes above exist behind a
> Cognito authorizer (tokenless calls returned `401`, unknown routes `404`).
> `https://api.copilotnora.com` had **no DNS record yet**, so PROD cannot work
> until that API Gateway custom domain exists. A call with a real user token
> has not been exercised from this repository, and it is **unconfirmed that the
> authorizer accepts the new mobile app client**. Everything the mobile app
> needs from the backend and Cognito is listed in
> [`BACKEND_CHANGE_REQUIREMENTS.md`](BACKEND_CHANGE_REQUIREMENTS.md); the sign-in
> flow is in [`MOBILE_AUTHENTICATION.md`](MOBILE_AUTHENTICATION.md).

This document captures what the real backend and the Cognito User Pool must
provide, and where the integration seams live in the frontend code.

## Amazon Cognito User Pool

| Setting                | Value                                                   |
| ---------------------- | ------------------------------------------------------- |
| User pool type         | Standard, with Google as a federated identity provider  |
| App client (mobile)    | A **separate public app client per environment** (no client secret: an app cannot keep one). The web app client is not reused or changed |
| Auth flows             | OAuth 2.0 Authorization Code + PKCE (S256), authorization code grant only |
| Hosted UI domain       | e.g. `<prefix>.auth.us-east-2.amazoncognito.com`        |
| Allowed callback URL   | DEV `hiremebot-dev://oauthredirect`, PROD `hiremebot://oauthredirect` (exact match) |
| Allowed sign-out URL   | DEV `hiremebot-dev://signout`, PROD `hiremebot://signout` |
| App client scopes      | `openid email` — must match `COGNITO_OAUTH_SCOPES` in `src/services/auth/cognitoOAuth.ts` |
| Token revocation       | Enabled (the app revokes its refresh token on sign-out) |
| Identity provider      | Google (OIDC with verified email claim required)        |
| Attribute mapping      | Map Google `sub` → Cognito `sub`; `email` → `email`; `given_name` / `family_name` if available (Cognito asks Google for `openid email profile`) |

Notes:

- Email **must** come from Google and the backend must independently check
  the `email_verified` claim before trusting it.
- Use the Cognito stable `sub` as the identity reference everywhere — never
  the email string.
- The mobile app uses a public app client without a client secret. Access and
  ID tokens live in memory only; the refresh token is kept in the iOS Keychain /
  Android Keystore. Tokens are never copied into React state, caches or logs; see
  [`MOBILE_AUTHENTICATION.md`](MOBILE_AUTHENTICATION.md).

## Endpoints the frontend uses today

Base URL: `API_BASE_URL` (build-time, public). It is mandatory and fixed per
environment: DEV `https://api-dev.copilotnora.com`, PROD
`https://api.copilotnora.com`; the app refuses to build or start with any other
origin there (see [`MOBILE_ARCHITECTURE.md`](MOBILE_ARCHITECTURE.md#7-environments)).
Only LOCAL builds may use `localhost`, `127.0.0.1`, `10.0.2.2` (Android
emulator) or a LAN address. A native app sends no browser `Origin`, so **no
CORS configuration is needed for it**; the web CORS settings are not affected.

### `GET /api/v1/auth/me` — account lookup

Client: `lookupAccount()` in `src/services/auth/studentAccountApi.ts`,
called by `AuthProvider.refresh()` on app start, on every Google sign-in, and
when the app returns to the foreground (at most every 30 s). It never creates an account.

- Auth: `Authorization: Bearer <Cognito ACCESS token>`, read from the session
  manager right before every attempt (it renews an expired token). Identity comes only from the token; no email, `sub` or
  "verified" flag is ever sent.
- Responses the client accepts (anything else is `INVALID_RESPONSE`):

  | Body | Meaning | Frontend `account.status` / route |
  |---|---|---|
  | `{ success: true, registered: true, nextStep: 'DASHBOARD', user }` | Registered, active student | `active` → `/home` (tabs) |
  | `{ success: true, registered: true, nextStep: 'ACCOUNT_PENDING', user }` | Registered, pending | `pending` → `/account-status` |
  | `{ success: true, registered: false, nextStep: 'SIGNUP_FORM', message? }` | Google identity, not a student yet | `unregistered` → `/signup` |

- `user` is validated as `{ userId: number, studentId: number, firstName,
  lastName, email, phoneNumber, emailVerified, phoneVerified, accountStatus,
  accountType }`. `userId` must be a number or the response is rejected.
  **`studentId` is what the dashboard request uses** (see below), so the
  backend must return it for every registered student.
- Network failures and 503s are retried (1 s / 2 s / 4 s for 503).

### `POST /api/v1/students/register` — student registration

Client: `registerStudent()`, called by `AuthProvider.registerStudent()` from
the Verify Phone screen, only after a lookup answered `SIGNUP_FORM`.

- Auth: same Bearer access token.
- Body (exactly these four fields): `{ firstName, lastName, phoneNumber
  (E.164, e.g. +17135550101), acceptedTerms: true }`. No OTP value and no
  "phone verified" flag are ever sent; the backend stores the phone as
  unverified.
- Success: `{ success: true, data: { nextStep: 'DASHBOARD' | 'ACCOUNT_PENDING',
  userId, studentId, firstName, lastName, email, phoneNumber, emailVerified,
  phoneVerified, accountStatus, accountType } }`. The frontend stores the
  student in `account.student` and goes straight to the dashboard (or
  `/account-status`).
- A 503 is retried with backoff; network failures are **not** retried
  automatically (the UI offers "Try again"). Retrying is safe: a duplicate
  answers `409 ACCOUNT_ALREADY_REGISTERED` and creates nothing.

### Error contract for the account endpoints

Errors use `{ success: false, code, message, requestId, fieldErrors? }`;
the client branches on `code` (not `error`). `fieldErrors` is an array of
`{ field, message }`; the frontend maps `firstName`, `lastName`,
`phoneNumber` and `acceptedTerms` onto the signup form. API Gateway 401/403
bodies without a `code` are treated as `UNAUTHORIZED`. An unknown or missing
code is classified by status (401 → `UNAUTHORIZED`, 503 → `SERVICE_UNAVAILABLE`,
5xx → `INTERNAL_ERROR`, otherwise `INVALID_RESPONSE`).

| Code | Frontend behaviour |
|---|---|
| `UNAUTHORIZED` (and client-side `NO_SESSION`) | Sign out locally, keep the signup draft, send to Continue with Google (`/connect-google` if a draft exists, else `/login`) |
| `ACCOUNT_SUSPENDED`, `ACCOUNT_DELETED`, `ACCOUNT_TYPE_MISMATCH`, `GOOGLE_ACCOUNT_REQUIRED`, `EMAIL_NOT_VERIFIED`, `ACCOUNT_IDENTITY_CONFLICT` | "Restricted" account screen; never the signup form; draft cleared |
| `ACCOUNT_ALREADY_REGISTERED` | Re-run `GET /auth/me` and follow it |
| `NAME_ALREADY_REGISTERED`, `VALIDATION_FAILED` | Back to `/signup` with messages on the matching fields |
| `INVALID_REQUEST`, `PAYLOAD_TOO_LARGE`, `UNSUPPORTED_MEDIA_TYPE` | Generic "try again" message |
| `SERVICE_UNAVAILABLE`, `INTERNAL_ERROR`, client-side `NETWORK` / `INVALID_RESPONSE` | Retryable: inline error with `requestId` and "Try again" (`/account-status` for a failed lookup) |

### `GET /api/v1/student/applications` — student dashboard

Client: `studentService.getDashboard()` →
`studentHttpGet()` (`src/services/api/httpClient.ts`) — the only data
source in every environment (there is no mock mode). One response feeds every student page (stats,
applications, and the `student` profile object). Caching is described in
[`API_AND_CACHING.md`](API_AND_CACHING.md).

- No query parameters (the backend rejects `date`, `page`, `size`, `week`,
  `month`).
- **Auth:** `Authorization: Bearer <Cognito ACCESS token>` in every environment.
  The backend (API Gateway Cognito authorizer + Lambda) must derive the student
  from the verified token and ignore any client-supplied student id. Requests
  without a valid token must get 401 — verified against `api-dev` on 2026-12-15
  (`401 {"message":"Unauthorized"}`).
- **No student-id header.** The mobile app never sends `X-Dev-Student-Id` (the
  web client's LOCAL-only header was removed from the code entirely). A backend
  run with `sam local` has no authorizer, so for LOCAL development it must
  either simulate the authorizer's identity or accept that Bearer-token calls
  are not verified; the deployed APIs must not honour that header.
- Success: `{ success: true, data: DashboardResponse }` (see
  `src/types/api.ts`): `studentId`, `date`, `student`
  (`firstName`, `lastName`, `email`, `phoneE164 | null`, `phoneVerified`),
  `totalApplications`, `pageSize`, `totalPages`, `pages` (keyed by page
  number), and `statistics` (timezone, monthly/today progress, weekly
  activity).
- Errors use a **different** envelope from the account API:
  `{ success: false, error, message, details? }` (branch on `error`, e.g.
  `BAD_REQUEST`, `VALIDATION_ERROR`, `FORBIDDEN`, `NOT_FOUND`,
  `SERVICE_UNAVAILABLE`). The frontend shows an error card with Retry and
  never falls back to placeholder data.

## Security requirements

- OTP generation, expiry, resend limits, attempt limits and single-use
  invalidation live on the backend. The frontend's 60-second countdown is a
  UX convenience only.
- Verify Cognito JWTs on every protected API (API Gateway Cognito authorizer
  or a JWT check in Lambda): signature, issuer, `token_use`, client and
  scopes. The mobile app validates claims it receives from the token endpoint
  but does **not** verify signatures, so the app's guards are UX, not security.
- Authorize by the identity in the verified token. Never trust a student id,
  `registrationId` or other identifier supplied by the client.
- Reject any Google identity whose `email_verified` claim is not `true`.
- Role authorization lives server-side. The frontend does not fabricate a
  role; `account.status` only decides which screen to show.
- Public signup must only ever create `STUDENT` users. Recruiter/Manager
  provisioning is out-of-band.
- Tokens are never stored in AsyncStorage or plain files. The mobile app keeps
  access and ID tokens in memory and the refresh token in OS-backed secure
  storage (Keychain / Keystore); see [`MOBILE_SECURITY.md`](MOBILE_SECURITY.md).

## Deferred: server-side phone verification & account linking (reference design)

Not used by the current frontend. Today (in every environment) the phone step
is a notice that SMS verification is unavailable, and the backend stores the
phone as unverified. There is no simulated OTP. When real
verification is added, the capabilities below are needed. Shapes may evolve
during API design — the point is which capabilities exist.

### `POST /auth/registrations`

Starts a pending student registration.

- Body: `{ firstName, lastName, phoneE164 }`
- Response: `{ registrationId }`
- Must enforce: name validation, E.164 phone validation, rate limiting per IP
  and per phone, duplicate-registration throttling.

### `POST /auth/registrations/{id}/otp:send`

Sends (or re-sends) an SMS OTP for a pending registration.

- Response: `{ nextResendInSeconds }`
- Must enforce: server-side resend throttle (do not trust the UI's 60s
  countdown), OTP code generation, expiry window, delivery via SNS/Pinpoint.

### `POST /auth/registrations/{id}/otp:verify`

Verifies an OTP for a pending registration.

- Body: `{ code }`
- Response: `{ phoneVerified: true }`
- Must enforce: attempt limits, expiry, lockout, single-use codes.

### `POST /auth/registrations/{id}/google:start`

Returns the Cognito hosted-UI authorize URL for Google federation and binds a
server-side nonce to the pending registration so the callback cannot be
hijacked.

- Response: `{ redirectUrl }`
- Must enforce: registration must have `phoneVerified = true`; nonce stored
  server-side keyed to registration.

### `POST /auth/callback`

Exchanges the Cognito authorization code for tokens (ideally server-side via
a BFF), reads the Google `email_verified` claim, and binds the Cognito `sub`
to the pending registration.

- Must enforce: PKCE verifier match, Google `email_verified = true`, that no
  other activated account already owns this `sub` (reject with
  `ACCOUNT_CONFLICT` otherwise).

### `POST /auth/registrations/{id}/activate`

Finalizes account activation: creates the `STUDENT` row in MySQL, deletes
the pending registration, and returns the activated student.

### Notes

- `GET /auth/me` and `POST /auth/logout` from the earlier design are
  superseded: lookup is `GET /api/v1/auth/me` (above) and sign-out revokes the
  refresh token at `/oauth2/revoke` and then ends the Hosted UI session at
  `/logout` in the system browser.
- The `registrationId` returned to the app must be an opaque token with
  no privileges beyond "may call OTP + activation endpoints for this
  registration until it expires." The server binds it to the Cognito `sub`
  via the signed-in callback — never trust an `?id=` URL parameter.
- If two Cognito users must be merged, `AdminLinkProviderForUser` runs
  **server-side** with IAM credentials, never from React. Never link on email
  alone or on an unverified phone number.

## App configuration and remaining backend work

The mobile app's build-time variables are public values embedded in the binary.
LOCAL values come from `.env.local` (template: `.env.example`); DEV and PROD
come from the EAS build profile and EAS environment variables. Full reference:
[`MOBILE_ARCHITECTURE.md`](MOBILE_ARCHITECTURE.md#7-environments).

| Variable | Purpose |
|---|---|
| `APP_ENV` | `local` / `development` / `production`; must match the EAS profile |
| `API_BASE_URL` | Backend origin (fixed per environment; LOCAL may use localhost / emulator / LAN) |
| `COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID`, `COGNITO_DOMAIN` | Cognito (public values; the client id is the **mobile** app client) |
| `DOCUMENT_HOST_ALLOWLIST` | Hosts résumé / cover-letter links may load from (empty blocks all) |

There is no student-id variable (the student is the signed-in user) and no
data-mode variable (`STUDENT_API_MODE` and the dev-header variables were
removed; builds fail if they are set).

Remaining backend work (details and owners in
[`BACKEND_CHANGE_REQUIREMENTS.md`](BACKEND_CHANGE_REQUIREMENTS.md)):

1. **Accept the mobile Cognito client** in the API authorizer, on `api-dev.`
   first.
2. **Deploy `api.copilotnora.com`** (custom domain and PROD authorizer).
3. **Account deletion endpoint**, document URLs in the applications response,
   and (conditionally) Sign in with Apple support.
4. **Real SMS verification:** return the real provider from
   `getPhoneVerificationService()` (`src/features/onboarding/phoneVerification.ts`);
   the Verify Phone screen only depends on the `PhoneVerificationService`
   interface.

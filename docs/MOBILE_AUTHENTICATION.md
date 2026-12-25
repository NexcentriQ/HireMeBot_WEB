# Mobile authentication

How a student signs in, how the session is kept, and what the backend must provide. Code: `src/services/auth/*`, `src/providers/AuthProvider.tsx`, `src/features/auth/*`. Backend contracts: [`BACKEND.md`](BACKEND.md). Threat model and controls: [`MOBILE_SECURITY.md`](MOBILE_SECURITY.md).

Last reviewed: 2026-12-24.

> **Verification status.** The whole flow is covered by unit and component tests with a fake browser and fake token endpoint (`sessionManager.test.ts`, `cognitoOAuth.test.ts`, `idTokenClaims.test.ts`, `AuthProvider.test.tsx`: 106 tests). It has **not** been run against a real Cognito pool, Google or a device. Three assumptions must be confirmed on DEV, listed in [Open assumptions](#open-assumptions-to-confirm-on-dev).

## Summary

| | |
|---|---|
| Identity provider | Google, federated through **Amazon Cognito** |
| Protocol | OAuth 2.0 **Authorization Code + PKCE (S256)** via the Cognito **Hosted UI**, in the **system browser** (`ASWebAuthenticationSession` / Chrome Custom Tabs). Never an embedded WebView. |
| Client | A **public mobile app client** per environment: no client secret, ever |
| Library | `expo-auth-session` for the authorize step only; token calls and session handling are our own (`tokenEndpoint.ts`, `sessionManager.ts`) |
| API credential | the Cognito **access token** as `Authorization: Bearer …` (never the ID token) |
| Persisted credential | the **refresh token only**, in iOS Keychain / Android Keystore via `expo-secure-store` |
| Not implemented | Sign in with Apple, email/password, account deletion (see [`BACKEND_CHANGE_REQUIREMENTS.md`](BACKEND_CHANGE_REQUIREMENTS.md)) |

## Sign-in flow

```text
Login screen ──"Continue with Google"──► AuthProvider.loginWithGoogle
   │  saveRedirectIntent(flow, returnTo)           (memory; returnTo checked against an allowlist)
   ▼
SessionManager.signIn()            one at a time; a second call shares the first
   ▼
authorizeWithGoogle()              AuthRequest: PKCE S256 · random state (auto) · random 128-bit nonce
   │   scopes "openid email" · identity_provider=Google · redirect <scheme>://oauthredirect
   ▼
system browser ► Cognito Hosted UI /oauth2/authorize ► Google ► Cognito
   ▼
<scheme>://oauthredirect?code=…&state=…
   │   AuthSession rejects a returned `state` that does not match THIS request
   │   (the code is read from this call's result, never from the router)
   ▼
POST {domain}/oauth2/token         grant_type=authorization_code + code_verifier + client_id (no secret)
   ▼
validate tokens                    access: iss · exp · sub · token_use=access · client_id · scope∋openid
   │                               id:     iss · exp · sub · token_use=id · aud=client · nonce = ours
   │                               access.sub must equal id.sub
   ▼
refresh token ► SecureStore        access + id tokens stay in memory only
   ▼
SessionManager emits signedIn ► AuthProvider.refresh() ► GET /api/v1/auth/me ► routeForAccount()
```

Rules that follow from this:

- A cancelled or dismissed browser is a quiet "cancelled" (no error screen). A callback that does not belong to a pending request is ignored (the code is only ever read from the pending request's own result). A wrong `state`, a missing code or a failed validation is a safe, generic failure with no raw OAuth text.
- Tapping the button twice in the same frame cannot start two sign-ins (`useSingleFlight` gate plus the manager's single-flight).
- A second sign-in while signed in is rejected (`ALREADY_SIGNED_IN`).
- Every Google sign-in re-runs `GET /auth/me` **before anyone is routed**. The Cognito session alone never opens the student area.

## Account lifecycle (backend-driven)

`GET /api/v1/auth/me` decides where the student goes. Its answer lives in memory only and is never trusted from persisted state, so a suspension takes effect on the next lookup.

| Backend answer | `account.status` | Route |
|---|---|---|
| `registered`, `nextStep: DASHBOARD` | `active` | `/home` (or the validated `returnTo`) |
| `registered`, `nextStep: ACCOUNT_PENDING` | `pending` | `/account-status` |
| `registered: false`, `nextStep: SIGNUP_FORM` | `unregistered` | `/signup` |
| 403/409 restriction codes (`ACCOUNT_SUSPENDED`, `ACCOUNT_DELETED`, `ACCOUNT_TYPE_MISMATCH`, `GOOGLE_ACCOUNT_REQUIRED`, `EMAIL_NOT_VERIFIED`, `ACCOUNT_IDENTITY_CONFLICT`) | `restricted` | `/account-status` (never the signup form) |
| network / 5xx / invalid response | `error` | `/account-status` with Try again |
| no session | `none` | `/login` |

- **App start:** restore the signup draft, restore the session from the refresh token, ask the backend. Guards wait on `isLoading`.
- **Foreground:** returning to the app re-checks `/auth/me` (not more than once per 30 s). A *transient* failure in that background check keeps the last known state for the same identity instead of kicking the student out; a 401 ends the session.
- **Offline is not signed out.** On a cold start without connectivity the refresh token cannot be exchanged. The app shows `account-status` ("Try again"), not the login screen, and **keeps** the stored token. It never treats an unreachable server as a rejected session.
- **401 from any API call:** local sign-out (no browser step), a "session expired" notice, the signup draft is kept so the student can resume after signing in again.
- **Registration** (`POST /api/v1/students/register`, only after `SIGNUP_FORM`): body is exactly `firstName`, `lastName`, `phoneNumber` (E.164), `acceptedTerms: true`. One request at a time; **never auto-retried after a network failure** (the first attempt may have created the student); a duplicate answers `409 ACCOUNT_ALREADY_REGISTERED` and the app re-reads `/auth/me`. No OTP and no "phone verified" flag is ever sent.

## Session and token handling

`SessionManager` owns the session.

| Item | Where | Notes |
|---|---|---|
| Access token | memory | ~60-minute Cognito default; treated as expired 60 s early |
| ID token | memory | used once to read identity (`sub`, email, names, provider); not sent to any API |
| Refresh token | SecureStore, key `hmb.auth.refresh` | `WHEN_UNLOCKED_THIS_DEVICE_ONLY`: readable only while unlocked, excluded from backups, never restored to another device. Chunked (1,400 bytes) with chunk-first / count-last writes so an interrupted write is read as absent, not truncated. |
| Identity for the UI | React state (`user`) | `sub`, email, names: display and routing only, no tokens |
| Account state | React state | from `/auth/me`; memory only |
| Signup draft | memory + SecureStore, 30 min TTL | bound to the Cognito `sub` that typed it; holds a name and phone number, no credentials |
| Return path | memory | exact allowlist; lost if the app is killed mid sign-in |

- **Refresh** is single-flight: concurrent callers share one `refresh_token` grant. A `generation` counter increments on every sign-in / sign-out, and a refresh that finishes after the session changed is discarded, so a late response can never resurrect a signed-out session or leak into another student's.
- **Rejected vs transient.** A 4xx from the token endpoint (e.g. `invalid_grant`) means the refresh token is dead: the session ends, storage is cleared, the UI shows "session expired". A 5xx, 429 or network failure is *transient*: the session is kept and the caller gets a `NETWORK` error.
- **Identity can never change silently.** A refreshed session whose `sub` differs from the previous one, or whose access and ID tokens disagree, is refused.
- **Refresh-token rotation** is supported: a new refresh token in a response replaces the stored one.
- **Storage failure fails closed.** If SecureStore cannot be read, the student is treated as signed out (the stored value is left alone). If it cannot be written, the session works until the app closes and the student signs in again. There is **no fallback** to AsyncStorage or a file.

### Token validation: what the client checks and what it does not

The app receives tokens straight from the token endpoint over TLS in exchange for a PKCE-bound code. Per OpenID Connect Core §3.1.3.7, TLS server validation then stands in for signature verification, so the client **does not verify JWT signatures**. It checks issuer, audience / `client_id`, `token_use`, expiry (60 s skew), subject, scope and nonce, which defend against a wrong pool or client, token substitution, replay and expiry. These checks are **not** an authorization boundary: the backend verifies signatures, issuer, token use, client and scopes on every API call, and must keep doing so.

## Sign-out

1. Memory and SecureStore are cleared first, so the UI reacts immediately (and the dashboard cache, signup draft and return path are dropped).
2. The refresh token is revoked at `/oauth2/revoke` (best effort; it expires on its own if that fails).
3. The Hosted UI session is ended in the system browser (`/logout?client_id&logout_uri=<scheme>://signout`). Without this the browser's Cognito cookie would sign the next person in silently as the same student, making account switching impossible.

Sign-out is also triggered, without the browser step, when the backend answers 401.

## Account switching

When a different Cognito user is found (a re-check or a new sign-in), every `student-dashboard` query is cancelled and removed before the new identity is shown. Cache keys are also scoped per `studentId`, so isolation has two layers. Covered by `AuthProvider.test.tsx` and `useStudentDashboard.test.tsx`.

## Cognito configuration

Create **one public mobile app client per user pool** (DEV and PROD). Do not reuse or change the web app client.

| Setting | Value |
|---|---|
| Client type | Public client, **no client secret** |
| Allowed OAuth flow | Authorization code grant only (no implicit) |
| Allowed scopes | `openid`, `email` (the app requests exactly these; the access token must carry `openid`) |
| Identity providers | Google (and no others until Apple is added) |
| Allowed callback URLs | DEV: `hiremebot-dev://oauthredirect` · PROD: `hiremebot://oauthredirect` |
| Allowed sign-out URLs | DEV: `hiremebot-dev://signout` · PROD: `hiremebot://signout` |
| Token revocation | Enabled (the app calls `/oauth2/revoke` on sign-out) |
| Token lifetimes | Your policy. The app handles any access / ID lifetime; a rejected refresh token signs the student out. |
| Refresh-token rotation | Optional; supported |
| Hosted UI domain | Same pool; its region must match the pool's (the app checks) |

Redirect URIs must match **exactly** (scheme, host, path, no trailing slash). The app config derives them from the scheme, so the same strings appear in `src/config/envRules.ts`.

Google side (unchanged from the web app): Cognito's Google identity provider holds the Google client secret; the app never sees it. While the Google OAuth consent screen is in **Testing** mode only listed test users can sign in; publish it before the PROD release. Attribute mapping: Google `sub` → Cognito `sub`; `email`; `given_name` / `family_name` if provided (the app treats names as optional).

Backend identity rules that still apply: the Cognito **`sub`** is the identity key everywhere, never the email; the backend must itself reject any identity whose `email_verified` claim is not true; two Cognito users are only ever linked server-side (`AdminLinkProviderForUser` with IAM credentials), never on email alone and never on an unverified phone number.

## Open assumptions to confirm on DEV

1. **The nonce is echoed in the ID token for the Google-federated flow.** The app sends a `nonce` and rejects an ID token without it. If Cognito does not echo it for federated sign-in, every sign-in will fail with a generic error; the fix would be to relax the nonce check (state + PKCE already bind the flow).
2. **The API authorizer accepts the mobile client.** A Cognito REST authorizer trusts the whole pool; an HTTP-API JWT authorizer needs the mobile client id in its audience list; a Lambda that checks `client_id` must allow it. Until confirmed, every API call may return 401.
3. **Android deep-link return** from Custom Tabs and the iOS `ASWebAuthenticationSession` return work with the registered custom scheme on real devices.

## Tests

| Area | File (tests) |
|---|---|
| Authorize request: PKCE S256, scopes, nonce freshness, cancel / dismiss / locked / state mismatch / no code, no raw error text, hosted sign-out | `cognitoOAuth.test.ts` (12) |
| Token claims: issuer, audience, `token_use`, expiry, nonce, scope, malformed | `idTokenClaims.test.ts` (30) |
| Session: restore, refresh single-flight, race with sign-out, rejected vs transient, rotation, identity change, storage failure, sign-out ordering | `sessionManager.test.ts` (34) |
| Provider: restore, offline restore, 401, foreground re-check, sign-in errors, account switch, cache isolation, registration single-flight / 409 / restriction | `AuthProvider.test.tsx` (30) |
| Account API: contract, retry, error mapping | `studentAccountApi.test.ts` (18) |
| Guards, redirect allowlist, signup draft | `guards.test.ts` (16), `redirectIntent.test.ts` (31), `onboardingDraft.test.ts` (10) |

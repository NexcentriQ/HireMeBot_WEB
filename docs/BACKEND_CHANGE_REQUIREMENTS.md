# Backend, Cognito and external changes required

Everything the mobile app needs from systems outside this repository. **Nothing here has been done or verified**: the independent backend repository and the AWS account were not touched, and per the project rules they must not be changed without explicit owner approval. Request shapes marked *proposed* are suggestions for discussion, not an agreed contract.

Last reviewed: 2026-12-24.

**Legend.** *Blocks*: **sign-in** (nobody can use the app), **PROD** (blocks the production release), **store** (blocks store approval), **feature** (blocks one feature). *Status*: Not started = no evidence anything exists; Unverified = might already be true, needs a check.

## Summary

| # | Change | Owner | Blocks | Status |
|---|---|---|---|---|
| C1 | Public **mobile** app client per user pool (DEV, PROD) | AWS / Cognito admin | sign-in | Not started |
| C2 | Register the exact callback and sign-out URLs on each mobile client | AWS / Cognito admin | sign-in | Not started |
| C3 | Google identity provider enabled for the mobile client; consent screen published for PROD | AWS + Google Cloud | sign-in, PROD | Unverified |
| C4 | Confirm Cognito returns the `nonce` in the ID token for federated sign-in | AWS / Cognito admin | sign-in | Unverified |
| B1 | API authorizer accepts the mobile client | Backend | sign-in | Unverified |
| B2 | PROD API reachable at `https://api.copilotnora.com` | Backend / DNS | PROD | Not started (no DNS record at the last check, 2026-12-15) |
| B3 | Account deletion endpoint | Backend | store | Not started |
| B4 | Return `resumeUrl` / `coverLetterUrl` as short-lived signed HTTPS links | Backend | feature | Not started |
| B5 | Sign in with Apple: Cognito Apple IdP and identity-linking rules | AWS + Backend | store (conditional) | Not started |
| B6 | Device-token endpoints for push | Backend | feature (deferred) | Not started |
| B7 | Real SMS phone verification | Backend / AWS | feature (deferred) | Not started |
| B8 | Keep server-side verification strict; never honour `X-Dev-Student-Id` | Backend | security | Unverified |
| E1 | Apple Developer Program, Google Play Console, EAS project | Owner | store | Not started |
| E2 | Privacy policy and Terms of Service at public URLs | Owner / legal | store | Not started |

## Cognito (AWS)

### C1. A mobile app client for each user pool

Create a new app client on the DEV pool and another on the PROD pool. **Do not reuse or modify the web app client**: its callback URLs are HTTPS web URLs and it must keep working for the web app.

| Setting | Value |
|---|---|
| Client type | Public, **no client secret** (a secret cannot be kept in a mobile app) |
| OAuth grant | Authorization code grant only; implicit disabled |
| Scopes | `openid`, `email` |
| Identity providers | Google |
| Token revocation | Enabled (the app revokes the refresh token on sign-out) |

The resulting client id goes into the build configuration (`COGNITO_CLIENT_ID`, per environment). Token lifetimes and refresh-token rotation are your policy; the app copes with any of them.

### C2. Callback and sign-out URLs

Exact strings, per environment, on the matching mobile client:

| Environment | Allowed callback URL | Allowed sign-out URL |
|---|---|---|
| DEV | `hiremebot-dev://oauthredirect` | `hiremebot-dev://signout` |
| PROD | `hiremebot://oauthredirect` | `hiremebot://signout` |

Cognito matches these exactly (scheme, host, path, no trailing slash). LOCAL development builds reuse the DEV scheme and therefore the DEV client.

### C3. Google

The Google identity provider in each pool must be enabled for the new client (it holds the Google client secret; the app never sees it). In Google Cloud, while the OAuth consent screen is in **Testing** mode only listed test users can sign in; publish it before PROD. Attribute mapping as for the web client: Google `sub` to Cognito `sub`, `email`, and `given_name` / `family_name` if available (the app treats names as optional).

### C4. The nonce

The app sends a random `nonce` in the authorize request and **rejects any ID token that does not echo it**. Confirm on DEV that Cognito's federated flow includes it. If it does not, sign-in will fail for everyone; the remedy is an app change (relax the nonce check; state and PKCE still bind the flow), not a Cognito change.

## API and backend (independent repository: owner approval required)

### B1. The authorizer must accept the mobile client

The app sends the Cognito **access token** as `Authorization: Bearer …` to `GET /api/v1/auth/me`, `POST /api/v1/students/register` and `GET /api/v1/student/applications`. How to allow the new client depends on the authorizer:

- **REST API, Cognito user-pool authorizer**: trusts every client of the pool, so likely no change.
- **HTTP API, JWT authorizer**: add the mobile client id to the allowed audience / client list.
- **Lambda code that checks `client_id`**: allow the mobile client id.

Check on DEV with a real token. Until then every call may return `401`, and the app will show "session expired".

### B2. PROD API

At the last documented check (2026-12-15) `api-dev.copilotnora.com` existed behind a Cognito authorizer (tokenless calls returned 401, unknown routes 404) but **`api.copilotnora.com` had no DNS record**. Create the API Gateway custom domain, deploy the three routes behind the PROD pool's authorizer, and confirm B1 for the PROD client. The app is hard-wired to refuse any other API origin in a PROD build.

CORS is **not** needed for the native app (there is no browser origin); leave the web CORS configuration alone.

### B3. Account deletion (store requirement)

Apple (guideline 5.1.1(v)) and Google Play require apps that let people create an account to let them delete it from inside the app. The app has no delete button yet because no endpoint exists. *Proposed*:

- `DELETE /api/v1/students/me`, authenticated by the Bearer access token; the student is derived from the verified token only.
- Server side: delete or anonymise the student's data per your retention policy, delete the Cognito user (`AdminDeleteUser`, with IAM credentials, never from the app), and revoke sessions.
- Idempotent; answers `202` or `204`; error envelope as the account API (`{ success: false, code, message, requestId }`).
- A published statement of what is deleted and what is retained and for how long (also needed for the store privacy forms).

### B4. Résumé and cover-letter links

The client is ready (host allowlist, size cap, private download, sharing), but `GET /student/applications` does not return `resumeUrl` / `coverLetterUrl` yet, so the Documents card never appears. Needed: optional string fields on each application; **HTTPS, short-lived signed URLs**; a stable host list (for example `*.s3.us-east-2.amazonaws.com` or a CloudFront domain) to put into `DOCUMENT_HOST_ALLOWLIST`; file extension `.pdf` or `.docx` so the app picks view vs download. No public buckets: links must expire. The app never sends the Cognito token to these hosts, so the signature in the URL is the only credential.

### B5. Sign in with Apple (conditional)

Apple guideline 4.8 requires an equivalent privacy-preserving login whenever an iOS app offers a third-party login such as Google. Before an App Store submission either add Sign in with Apple or confirm in writing that an exemption applies. Needed: an Apple Developer account, a Services ID and key, an Apple identity provider in Cognito, and backend linking rules: Apple may supply a private-relay email, the name only on the first authorization, and a different `sub` for the same person, so **never link accounts by email alone** (use the server-side linking rules below). The app deliberately shows no Apple button today (`CAPABILITIES.signInWithApple` is `false`).

### B6. Push notifications (deferred)

`expo-notifications` is intentionally not installed. When push is wanted: endpoints to register, rotate and delete a device token (authenticated, tied to the student), APNs / FCM credentials owned by the backend, and a **payload policy with no personal data or application details** in the push body (fetch details after the app opens). Then enable `CAPABILITIES.pushNotifications`, add the module and the store disclosures together.

### B7. SMS phone verification (deferred)

Unchanged from the web app: no SMS provider exists, the app shows "unavailable" and the backend stores the phone as unverified. When a provider is ready, return the real implementation from `getPhoneVerificationService()` (`src/features/onboarding/phoneVerification.ts`); the Verify Phone screen depends only on the `PhoneVerificationService` interface. OTP generation, expiry, attempt limits and single use must live on the backend. The reference design is in [`BACKEND.md`](BACKEND.md).

### B8. Server-side rules that must keep holding

- Verify the JWT signature, issuer, `token_use`, client and scopes on **every** call. The app does not verify signatures ([`MOBILE_AUTHENTICATION.md`](MOBILE_AUTHENTICATION.md#token-validation-what-the-client-checks-and-what-it-does-not)).
- Derive the student from the token; ignore any client-supplied student id. The mobile app never sends `X-Dev-Student-Id`; deployed APIs must not honour it.
- Reject identities whose `email_verified` is not true; `STUDENT` only for public signup; use the Cognito `sub` as the identity key.
- Link two Cognito identities only server-side (`AdminLinkProviderForUser` with IAM credentials), never on email alone or an unverified phone.
- Account-state codes (`ACCOUNT_SUSPENDED`, …) must keep their current meaning: the app routes on them.

### Optional: minimum supported app version

Because there is no OTA channel, consider a version check (a response header or a small config endpoint) so a broken release can be forced to upgrade. Not required for launch.

## External accounts and content (not backend)

| # | Need | Notes |
|---|---|---|
| E1 | **Apple Developer Program** (iOS builds, TestFlight, App Store), **Google Play Console**, an **Expo / EAS** project | Signing credentials are created by EAS on request; none are in the repository |
| E2 | **Privacy policy** and **Terms of Service** at stable public HTTPS URLs | The in-app dialogs currently say "being finalized"; replace them with links before release |
| E3 | Store listing assets, screenshots, a **reviewer test account**, support URL and contact | See [`APP_STORE_READINESS.md`](APP_STORE_READINESS.md) |
| E4 | Optional: a verified domain for **App Links / Universal Links** | Would let sign-in return over HTTPS instead of a custom scheme; needs a matching Cognito HTTPS callback |

## Order of work

1. **To sign in on DEV:** C1, C2, C3, then confirm C4 and B1 with one real sign-in.
2. **To test the product on DEV:** nothing else; B2 is PROD only.
3. **To release:** B2, B3, E1, E2, E3, B5 (or an exemption), and the PROD versions of C1 to C3.
4. **Later:** B4 (documents), B6 (push), B7 (SMS), E4.

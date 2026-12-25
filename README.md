# HireMeBot Student: mobile app

The student app for HireMeBot, for **Android and iOS** only. It is an Expo / React Native / TypeScript app (Expo Router, TanStack Query, React Hook Form + Zod). There is no web build, no PWA and no WebView wrapper.

Students sign in with **Google through Amazon Cognito** (Authorization Code + PKCE, in the system browser), then see their dashboard, applications and profile from the existing HireMeBot backend. This repository contains only the app; the backend is a separate, independent repository and is not changed here.

> **Status.** Everything is implemented and checked by automated tests and static checks. It has **not yet been run on a device or emulator, or against the real Cognito/API**, and it is **not ready for public release**. See [`docs/MIGRATION_COMPLETION_REPORT.md`](docs/MIGRATION_COMPLETION_REPORT.md) and [`docs/APP_STORE_READINESS.md`](docs/APP_STORE_READINESS.md).

## Documentation

| Doc | What it covers |
| --- | --- |
| [`docs/MIGRATION_COMPLETION_REPORT.md`](docs/MIGRATION_COMPLETION_REPORT.md) | What was migrated, what was verified (and what was not), feature-parity matrix, deviations, blockers |
| [`docs/MOBILE_ARCHITECTURE.md`](docs/MOBILE_ARCHITECTURE.md) | Architecture decisions, repository layout, navigation, **environments (LOCAL / DEV / PROD)**, build and deployment, rollback |
| [`docs/MOBILE_AUTHENTICATION.md`](docs/MOBILE_AUTHENTICATION.md) | Cognito + Google sign-in flow, token storage, account lifecycle, Cognito configuration |
| [`docs/MOBILE_SECURITY.md`](docs/MOBILE_SECURITY.md) | Security controls by OWASP MASVS category, residual risks, dependency audit |
| [`docs/MOBILE_TESTING.md`](docs/MOBILE_TESTING.md) | Test strategy, results, what needs a device, the manual test plan |
| [`docs/API_AND_CACHING.md`](docs/API_AND_CACHING.md) | The dashboard API call, query cache policy, refresh and invalidation |
| [`docs/BACKEND.md`](docs/BACKEND.md) | Backend endpoints the app uses and the Cognito settings it relies on |
| [`docs/BACKEND_CHANGE_REQUIREMENTS.md`](docs/BACKEND_CHANGE_REQUIREMENTS.md) | Cognito, backend and external changes still needed (none done by this repo) |
| [`docs/APP_STORE_READINESS.md`](docs/APP_STORE_READINESS.md) | Apple / Google Play blockers and the pre-submission runbook |
| [`docs/MOBILE_MIGRATION_AUDIT.md`](docs/MOBILE_MIGRATION_AUDIT.md) | The original web-to-mobile file-by-file audit |

## Development

### Prerequisites

- **Node 22** (`.node-version`). `verify:env` and `verify:source` need 22.18 or newer.
- **Android:** Android Studio (SDK + an emulator, or a USB device) and the JDK that Expo SDK 58 requires.
- **iOS:** macOS with Xcode for local builds. From Windows or Linux, build iOS with EAS (see [Builds](#builds)).
- A **mobile Cognito app client** for the environment you target (a *public* client, no secret). The app cannot sign in without one: see [`docs/MOBILE_AUTHENTICATION.md`](docs/MOBILE_AUTHENTICATION.md#cognito-configuration).

The app needs a **development build** (it uses native modules); Expo Go is not supported.

### First run

```bash
npm install
cp .env.example .env.local     # git-ignored; then fill in the three COGNITO_* values
npm run android                # or: npm run ios   (macOS)
```

The first `android` / `ios` run generates the native project (`expo prebuild`), compiles it and installs a debug build. After that, `npm start` reconnects Metro to the installed build.

**Windows:** use `npm run android:win` instead of `npm run android`. `expo prebuild` hangs on Windows because of a path-separator bug in a dependency; this script applies a verified workaround (details in [`docs/MOBILE_ARCHITECTURE.md`](docs/MOBILE_ARCHITECTURE.md#8-android-and-ios-development)). EAS cloud builds are not affected.

### Configuration

All configuration is build-time and **public** (it ends up in the app binary). Never put secrets in it.

| Variable | Meaning |
| --- | --- |
| `APP_ENV` | `local`, `development` or `production` |
| `API_BASE_URL` | Backend origin. DEV: `https://api-dev.copilotnora.com`. PROD: `https://api.copilotnora.com`. LOCAL: `http://10.0.2.2:3000` (Android emulator), `http://127.0.0.1:3000` (iOS simulator) or a LAN address |
| `COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID`, `COGNITO_DOMAIN` | The matching environment's pool and its **mobile** public app client |
| `DOCUMENT_HOST_ALLOWLIST` | Comma-separated hosts documents may be downloaded from. Empty blocks all downloads |

| Environment | App name | Application id / bundle id | URL scheme | Backend |
| --- | --- | --- | --- | --- |
| DEV (also used by LOCAL) | HireMeBot Dev | `com.copilotnora.student.dev` | `hiremebot-dev` | `https://api-dev.copilotnora.com` |
| PROD | HireMeBot | `com.copilotnora.student` | `hiremebot` | `https://api.copilotnora.com` |

The template defaults to `APP_ENV=development` with the DEV API: run on your own emulator against DEV. For a backend on your own machine, set `APP_ENV=local` **and** a local `API_BASE_URL` together. The build refuses mismatched pairs (for example a LOCAL build pointing at the DEV or PROD API, or a PROD build pointing anywhere but the PROD API), and the app shows a configuration screen instead of starting if the values are missing or wrong. There is no mock mode and no auth bypass in any environment. The full rules are in [`docs/MOBILE_ARCHITECTURE.md`](docs/MOBILE_ARCHITECTURE.md#7-environments).

Register these exact redirect URIs on the environment's mobile Cognito client: `hiremebot-dev://oauthredirect` and `hiremebot-dev://signout` (DEV), `hiremebot://oauthredirect` and `hiremebot://signout` (PROD).

### Scripts

| Command | Purpose |
| --- | --- |
| `npm start` | Start Metro for the installed development build |
| `npm run android` / `npm run ios` | Generate the native project if needed, build and run on an emulator or device |
| `npm run android:win` | Same as `android`, with the Windows prebuild workaround |
| `npm run typecheck` | `tsc --noEmit` (strict) |
| `npm run lint` | ESLint (`no-console` is an error in app code) |
| `npm test` | Jest + React Native Testing Library |
| `npm run test:watch` | Jest in watch mode |
| `npm run verify:env` | Checks the LOCAL / DEV / PROD configuration matrix, including real `expo config` builds |
| `npm run verify:env:rules` | The same rules only, without the `expo config` builds (about a second) |
| `npm run verify:source` | Forbidden APIs, confined call sites, no tracked secrets, mobile-only tree |
| `npm run doctor` | `expo-doctor` |

Before pushing a change, run the full gate: `npm run typecheck && npm run lint && npm test && npm run verify:env && npm run verify:source`.

## Builds

Release builds use **EAS Build**; profiles are in [`eas.json`](eas.json).

| Profile | Environment | Output |
| --- | --- | --- |
| `development` | DEV | Dev client (Android APK, iOS simulator build) |
| `preview` | DEV | Tester build (Android APK) |
| `production` | PROD | Store build (Android app bundle, iOS archive) |

```bash
npm install -g eas-cli && eas login && eas init     # one-time
eas build --profile development --platform android
eas build --profile preview     --platform android
eas build --profile production  --platform android
eas build --profile production  --platform ios
```

The Cognito values for each profile are EAS environment variables (public values, not secrets). Store submission, signing credentials and CI are not set up by this repository. Before the first PROD build, work through the checklist in [`docs/MOBILE_ARCHITECTURE.md`](docs/MOBILE_ARCHITECTURE.md#9-build-and-deployment) and [`docs/APP_STORE_READINESS.md`](docs/APP_STORE_READINESS.md).

## Project structure

```
app/                    Expo Router routes (thin): (auth), (onboarding), (student)/(tabs), oauthredirect, signout
src/
├── components/         Design-system primitives and shared UI
├── config/             Typed environment config and its validation rules
├── features/           auth, onboarding, dashboard, applications, profile, notifications (screens, hooks, logic)
├── hooks/              Shared hooks
├── providers/          AuthProvider, QueryProvider, ThemeProvider
├── services/           api (HTTP client, student service), auth (Cognito OAuth, session manager),
│                       storage (SecureStore, signup draft), documents (validated download/share)
├── theme/              Light and dark design tokens
├── types/ validation/ utils/
tests/                  Test setup and shared test helpers (tests of a unit sit next to it)
scripts/                Environment and source verifiers, asset generator, Windows prebuild workaround
docs/                   Documentation (index above)
```

## How it fits together

- **Auth.** The app signs in through the Cognito Hosted UI in the system browser (never an embedded WebView) with PKCE S256, and validates `state` and `nonce`. The API `Authorization: Bearer` token is the Cognito **access** token. Access and ID tokens live in memory only; the refresh token is the one secret persisted, in the platform secure store (Keychain / Keystore), and is device-bound.
- **Account state comes from the backend.** `GET /api/v1/auth/me` decides where a signed-in student goes (active, pending, restricted, not registered, error). It is re-checked when the app returns to the foreground, and nothing about the account is trusted from storage.
- **Data and cache.** One dashboard query per student (`['student-dashboard', studentId]`): fresh for 1 h, garbage-collected after 2 h, refetched hourly while the app is in the foreground, and invalidated at the student's reporting-date rollover. It is in memory only and is cancelled and cleared on sign-out or when a different account signs in.
- **Documents.** Résumé and cover-letter links are opened or downloaded only if they are HTTPS and on the allowlist. The Cognito token is never sent to them, and temporary files are removed afterwards.
- **Not available yet, by design:** SMS phone verification (the app says so; it never fakes a code or marks a phone verified), push notifications, profile editing, Sign in with Apple, in-app account deletion. See [`docs/BACKEND_CHANGE_REQUIREMENTS.md`](docs/BACKEND_CHANGE_REQUIREMENTS.md).

## Testing

```bash
npm test
```

503 tests in 38 suites cover configuration rules, the OAuth and session core, the account and guard logic, every screen, the data layer, caching rules and document handling. They run against the real service and HTTP code with in-memory test doubles that live only under `tests/` and next to the tests; none of it is part of the app bundle. What cannot be checked this way (real sign-in, device behaviour, accessibility with a screen reader) is listed with a manual test plan in [`docs/MOBILE_TESTING.md`](docs/MOBILE_TESTING.md).

# App Store and Google Play readiness

An honest assessment of what stands between this build and a public release on the Apple App Store and Google Play.

Last reviewed: 2026-12-24. Store policies change; check the current Apple App Store Review Guidelines and Google Play policies at submission time. Items marked *policy* come from those policies as understood at this date.

## Verdict

**Not ready for public release.** The app is implemented and locally verified, but it has not run on a device, sign-in has not been tried against real Cognito, and several store requirements are open. The blockers:

| # | Blocker | Store | Owner |
|---|---|---|---|
| 1 | **No in-app account deletion** (no backend endpoint) | Apple 5.1.1(v), Google Play | Backend ([B3](BACKEND_CHANGE_REQUIREMENTS.md#b3-account-deletion-store-requirement)) |
| 2 | **Sign in with Apple** is not offered although Google sign-in is | Apple 4.8 | AWS + Backend ([B5](BACKEND_CHANGE_REQUIREMENTS.md#b5-sign-in-with-apple-conditional)) |
| 3 | **No privacy policy or Terms URL.** The in-app dialogs say "being finalized" | both | Owner / legal |
| 4 | **PROD backend is not reachable** (`api.copilotnora.com` had no DNS record) and the PROD Cognito mobile client does not exist | both | Backend / AWS |
| 5 | **No Apple Developer / Play Console / EAS accounts and no signing set up** | both | Owner |
| 6 | **No reviewer access.** Reviewers need a working Google account and a student account that is ACTIVE | both | Owner |
| 7 | **Never tested on a device.** Nothing in [`MOBILE_TESTING.md`](MOBILE_TESTING.md#what-needs-a-device-or-the-real-backend) has been exercised | both | Dev |
| 8 | **"Coming soon" content** (Notifications screen, unavailable phone verification) may be judged placeholder content (Apple 2.1) | Apple | Product decision |
| 9 | Store listing: screenshots, description, support URL, age rating, privacy / data-safety answers | both | Owner |

## What is already in good shape

| Area | Status | Evidence |
|---|---|---|
| Real native app (not a website wrapper) | Done | React Native screens, no WebView, no PWA (`verify:source`) |
| Sign-in in the system browser, as Google requires | Done | Hosted UI via `expo-auth-session`, never an embedded WebView |
| Identifiers and names | Done | PROD `com.copilotnora.student`, "HireMeBot", scheme `hiremebot`; DEV `com.copilotnora.student.dev`, "HireMeBot Dev" |
| HTTPS only in DEV / PROD, no ATS exceptions, Android cleartext off | Done | `verify:env`, prebuild manifests |
| No sensitive permissions, no tracking SDKs, no ads, no analytics | Done | manifest inspected; dependency list |
| Export compliance | Set | `ITSAppUsesNonExemptEncryption: false` (only standard HTTPS/TLS); confirm when answering Apple's questions |
| iPhone only, portrait only | Set | `supportsTablet: false`, `orientation: portrait` |
| Android `allowBackup=false`, predictive back enabled | Set | `app.config.ts` |
| No in-app purchases | n/a | none exist |
| Dark mode, text scaling cap, 44 pt touch targets, accessibility labels | Implemented | tests; **not audited** with TalkBack / VoiceOver |
| EAS profiles for DEV and PROD, store build type for PROD | Done | `eas.json`; **no build has been produced** |

## Apple App Store

- **4.8 Sign in with Apple** (*policy*): an app that offers Google (a third-party, non-Apple login) must also offer an equivalent login service with limited data collection, or qualify for an exemption. Not implemented; see [B5](BACKEND_CHANGE_REQUIREMENTS.md#b5-sign-in-with-apple-conditional). Do not ship a fake Apple button; `CAPABILITIES.signInWithApple` stays `false` until it works end to end.
- **5.1.1(v) Account deletion** (*policy*): the app lets people create an account (signup), so deletion must be possible in the app. Blocked on the backend endpoint ([B3](BACKEND_CHANGE_REQUIREMENTS.md#b3-account-deletion-store-requirement)). Plan a "Delete account" row in Profile with a confirmation step once the endpoint exists.
- **5.1.1 Privacy policy:** a public URL is required in App Store Connect and should be reachable in the app. The Login and Signup screens currently open "being finalized" dialogs (`src/features/auth/LegalDialogs.tsx`); replace them with links.
- **App Privacy ("nutrition label"):** see the [data inventory](#data-inventory-for-the-privacy-forms).
- **2.1 App completeness:** reviewers may object to a screen that only says "Coming Soon" (Notifications) and to a registration step that explains phone verification is unavailable. Options: hide the Notifications entry until it works (recommended), or accept the risk. Decide with the product owner.
- **Reviewer access:** Google sign-in needs a real Google account the reviewer can use (without two-factor prompts) that is already registered as an ACTIVE student in the PROD environment. There is deliberately **no demo mode or fake login** in the app, so provide credentials in the App Review notes and keep that account working during review.
- **Builds:** iOS builds need EAS (or a Mac). `eas build --profile production --platform ios` then `eas submit`, with an Apple Developer account. Use TestFlight before submitting.
- **Age rating, category, screenshots** for the required iPhone sizes, support URL, copyright, contact details.

## Google Play

- **Data safety form** and **privacy policy URL**: see the data inventory.
- **Account deletion** (*policy*): apps that allow account creation need an in-app deletion path **and** a web link where a user can request deletion without the app. Both depend on B3.
- **App access:** provide login credentials for reviewers (same account as above).
- **Build format:** the `production` EAS profile builds an Android App Bundle. Use Play App Signing.
- **Testing track:** new developer accounts may be required to run a closed test with a minimum number of testers for a minimum period before production access (*policy*; check the current numbers).
- **Target API level, content rating questionnaire, store listing** (icon, feature graphic, screenshots, short and full description), **permissions declarations** (the app requests only normal permissions: network, network state, Wi-Fi state, vibrate).

## Data inventory for the privacy forms

Draft inputs; confirm with whoever owns legal and privacy before submitting.

| Data | Source | Used for | Stored on device | Shared |
|---|---|---|---|---|
| Name, email address, phone number | The student (signup) and the backend | Account, app functionality | Not persisted (memory); signup draft in secure storage for up to 30 minutes | HireMeBot backend (AWS) |
| Google account identifier and email, via Cognito | Google through Cognito | Authentication | Refresh token in Keychain / Keystore | Google (sign-in), Amazon Cognito (processor) |
| Job application history (company, title, location, date, link) | The backend | App functionality | Memory only | HireMeBot backend |
| Resume / cover letter (when links exist) | The backend (signed URLs) | App functionality | Private temporary file, deleted after use | HireMeBot backend / its storage host |
| Theme preference | The student | Personalisation | Secure storage | No |
| Diagnostics, analytics, crash reports, advertising ID | **Not collected** | – | – | – |

Collected data is encrypted in transit (HTTPS). It is **not** used for tracking or advertising. Deletion: depends on B3.

## Technical checklist

| Item | Status |
|---|---|
| Unique app ids, display names, schemes per environment | Done |
| Icon, adaptive icon, splash generated and committed (`assets/images`) | Done. The artwork is generated by `scripts/generate-assets.mjs` from the briefcase mark; have design review it and the 1024 px store icon |
| Version and build numbers | `version` is `0.1.0`; the `production` profile auto-increments the build number from the EAS remote source |
| Release build uses Hermes, no dev menu, logging silent | By default for release builds; **not verified on a device** |
| Config error screen if mis-built | Done (`ConfigErrorScreen`); build refuses invalid DEV/PROD config anyway |
| Crash-free first launch on a clean install, upgrade path, offline launch | **Not tested** |
| Android 64-bit, target SDK, iOS minimum version | Provided by Expo SDK 58 defaults; confirm against current store minimums at submission |
| Support for the latest OS versions, small screens, large text | **Not tested** |

## Pre-submission runbook

1. Close blockers 1 to 6 in the table above (accounts, policy URLs, backend, PROD Cognito client, reviewer account).
2. DEV: complete the manual plan in [`MOBILE_TESTING.md`](MOBILE_TESTING.md#manual-test-plan-dev-environment) on at least one iOS and one Android device (a small and a large phone).
3. PROD: `eas build --profile production` for each platform; install the artefact internally (TestFlight / internal testing track) and repeat the sign-in, signup and dashboard scenarios against PROD.
4. Run `npm audit`, `npm run verify:env`, `npm run verify:source`, `npm test`.
5. Fill in the privacy forms from the inventory above; add privacy policy, terms, support and deletion URLs; supply review notes and credentials.
6. Submit, using phased / staged rollout so a problem can be halted.
7. Keep the previous store build available for [rollback](MOBILE_ARCHITECTURE.md#11-rollback).

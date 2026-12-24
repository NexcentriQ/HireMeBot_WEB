/**
 * Features that are deliberately NOT available in this release.
 *
 * These are constants, not environment variables: a build can never switch a
 * half-finished feature on by configuration. Flip a flag only in the change that
 * delivers the whole feature (UI, backend contract, tests, store disclosures).
 *
 * Phone verification has its own gate, `getPhoneVerificationService().available`
 * (see `features/onboarding/phoneVerification.ts`); it is also unavailable.
 *
 * Push notifications
 *   `expo-notifications` is intentionally NOT installed. Before enabling, the
 *   backend needs device-token register / rotate / delete endpoints and a payload
 *   policy (no PII or application details in push payloads). See
 *   docs/BACKEND_CHANGE_REQUIREMENTS.md.
 *
 * Sign in with Apple
 *   Required by App Store guideline 4.8 when another third-party login is
 *   offered. Needs an Apple Developer account, an Apple identity provider in
 *   Cognito and identity-linking rules. The sign-in screen never shows an Apple
 *   button until this is true.
 *
 * Account deletion
 *   Required by App Store 5.1.1(v) and Google Play for apps with accounts.
 *   Needs a backend deletion endpoint.
 */
export type Capabilities = {
  readonly pushNotifications: boolean
  readonly signInWithApple: boolean
  readonly accountDeletion: boolean
}

export const CAPABILITIES: Capabilities = {
  pushNotifications: false,
  signInWithApple: false,
  accountDeletion: false
}

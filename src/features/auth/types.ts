/**
 * Identity of the signed-in user as reported by Amazon Cognito.
 *
 * Built from the Cognito ID token received directly from the Cognito token
 * endpoint over TLS. Fields are for display and routing only: the app does not
 * verify JWT signatures, so every authorization decision (student role,
 * onboarding state, phone verification) is made by the backend after it
 * verifies the access token.
 *
 * Deliberately absent: `role`, `activated`, `phoneVerified`. Cognito does not
 * issue those claims and the app must not invent them.
 */
export type AuthUser = {
  /** Cognito `sub`: the immutable, canonical identity key. Never link accounts by email. */
  userId: string
  /** Cognito username (federated users look like `google_1234…`). */
  username: string
  email: string | null
  /** `email_verified` claim as issued by Cognito (display hint only). */
  emailVerified: boolean | null
  givenName: string | null
  familyName: string | null
  /** Federated provider name from the `identities` claim, e.g. `Google`. */
  identityProvider: string | null
}

/** Which UI journey started a Google sign-in. */
export type SignInFlow = 'login' | 'signup'

export type AuthErrorCode =
  | 'NOT_CONFIGURED'
  | 'REDIRECT_MISMATCH'
  | 'GOOGLE_CANCELLED'
  | 'GOOGLE_SIGN_IN_FAILED'
  | 'ALREADY_SIGNED_IN'
  | 'SIGN_IN_IN_PROGRESS'
  | 'SIGN_IN_INTERRUPTED'
  | 'INVALID_STATE'
  | 'INVALID_TOKEN'
  | 'SESSION_UNAVAILABLE'
  | 'SESSION_EXPIRED'
  | 'NETWORK'
  | 'INVALID_OTP'
  | 'INVALID_OTP_FORMAT'
  | 'RESEND_THROTTLED'
  | 'PHONE_VERIFICATION_UNAVAILABLE'
  | 'UNKNOWN'

/**
 * User-safe error. `message` is always suitable for display: it never contains
 * tokens, OAuth codes, URLs or raw exception text.
 */
export class AuthServiceError extends Error {
  code: AuthErrorCode

  constructor(code: AuthErrorCode, message: string) {
    super(message)
    this.code = code
    this.name = 'AuthServiceError'
  }
}

export type ResendOtpResult = {
  nextResendInSeconds: number
}

/**
 * Result of a phone-code check by a real provider. The app only uses it to
 * advance the signup UI; it is never persisted or sent to the backend as
 * `phone_verified=true`: the backend remains the source of truth.
 */
export type PhoneCodeCheckResult = {
  outcome: 'checked'
}

/**
 * Seam for phone verification so a real SMS provider (Cognito SMS, a backend
 * OTP endpoint, …) can be plugged in without touching the Verify Phone screen.
 */
export interface PhoneVerificationService {
  /** `false` when no verification provider exists (every environment today). */
  readonly available: boolean
  sendCode(phoneE164: string): Promise<ResendOtpResult>
  resendCode(phoneE164: string): Promise<ResendOtpResult>
  verifyCode(phoneE164: string, code: string): Promise<PhoneCodeCheckResult>
}

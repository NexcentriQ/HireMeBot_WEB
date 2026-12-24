import { AuthServiceError } from '@/features/auth/types'
import { logger } from '@/utils/logger'

/**
 * Translates OAuth / token-endpoint / network failures into user-safe
 * `AuthServiceError`s. Raw exception text is never surfaced and never logged
 * (it can carry URLs, authorization codes or token fragments).
 */

const CANCEL_PATTERN = /cancel|access_denied/i

export const AUTH_MESSAGES = {
  cancelled: 'Google sign-in was cancelled. You can try again when you’re ready.',
  googleFailed:
    'Google sign-in didn’t complete. Please try again. If this keeps happening, your Google account may not be allowed to use HireMeBot yet.',
  network: 'We couldn’t reach the sign-in service. Check your connection and try again.',
  notConfigured: 'Sign-in isn’t available right now. Please try again later.',
  redirectMismatch: 'Sign-in isn’t configured correctly for this version of the app.',
  inProgress: 'A sign-in is already in progress.',
  interrupted: 'Your sign-in was interrupted. Please try again.',
  invalidState: 'We couldn’t verify that sign-in response. Please try again.',
  invalidToken: 'We couldn’t verify your sign-in. Please try again.',
  sessionUnavailable: 'We couldn’t complete your sign-in. Please try again.',
  sessionExpired: 'Your session has ended. Please continue with Google again.',
  unknown: 'Something went wrong while signing in. Please try again.'
} as const

export function notConfiguredError(): AuthServiceError {
  return new AuthServiceError('NOT_CONFIGURED', AUTH_MESSAGES.notConfigured)
}

/**
 * Error returned to the redirect URI by Cognito (`error=…&error_description=…`),
 * e.g. when the user cancels at Google or the identity provider rejects the account.
 */
export function oauthCallbackError(error: string, description?: string | null): AuthServiceError {
  if (CANCEL_PATTERN.test(error) || CANCEL_PATTERN.test(description ?? '')) {
    return new AuthServiceError('GOOGLE_CANCELLED', AUTH_MESSAGES.cancelled)
  }
  if (/redirect_mismatch|invalid_request/i.test(error) && /redirect/i.test(description ?? '')) {
    return new AuthServiceError('REDIRECT_MISMATCH', AUTH_MESSAGES.redirectMismatch)
  }
  if (error === 'state_mismatch') return new AuthServiceError('INVALID_STATE', AUTH_MESSAGES.invalidState)
  return new AuthServiceError('GOOGLE_SIGN_IN_FAILED', AUTH_MESSAGES.googleFailed)
}

export function toAuthServiceError(err: unknown): AuthServiceError {
  if (err instanceof AuthServiceError) return err
  const name = err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : ''
  if (name === 'SecureStorageError') {
    return new AuthServiceError('SESSION_UNAVAILABLE', AUTH_MESSAGES.sessionUnavailable)
  }
  if (name === 'AbortError' || err instanceof TypeError) {
    return new AuthServiceError('NETWORK', AUTH_MESSAGES.network)
  }
  return new AuthServiceError('UNKNOWN', AUTH_MESSAGES.unknown)
}

/** Development-only diagnostic: context + error *name*, never the error object or message. */
export function logAuthIssue(context: string, err: unknown): void {
  logger.warn(`[auth] ${context}`, err)
}

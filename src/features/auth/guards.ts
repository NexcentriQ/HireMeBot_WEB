import {
  ACCOUNT_STATUS_PATH,
  CONNECT_GOOGLE_PATH,
  LOGIN_PATH,
  SIGNUP_PATH,
  routeForAccount,
  type AccountState,
  type AccountStatus
} from './account'
import { readOnboardingDraft } from '@/services/storage/onboardingDraft'

/**
 * Route guards as pure functions (the React wrapper is `RouteGuard`).
 *
 * Authorization is driven by the backend account state (`GET /auth/me`), not by
 * the mere presence of a Cognito session: a Google user that is not a
 * registered, active student never reaches the student screens. Every student
 * API still enforces this server-side; these guards are UX, not security.
 *
 * Offline is not signed out: on a cold start without connectivity the stored
 * session cannot be renewed, so the account state is `error` while there is no
 * user. That state belongs on the account-status screen (with "Try again"), not
 * on the login screen.
 */

export type GuardInput = {
  isLoading: boolean
  isAuthenticated: boolean
  account: AccountState
  /** Cognito `sub` of the signed-in identity, for owner-bound drafts. */
  userId?: string
}

export type GuardDecision =
  | { type: 'wait' }
  | { type: 'allow' }
  | { type: 'redirect'; to: string; params?: Record<string, string> }

const WAIT: GuardDecision = { type: 'wait' }
const ALLOW: GuardDecision = { type: 'allow' }

function redirect(to: string, params?: Record<string, string>): GuardDecision {
  return params ? { type: 'redirect', to, params } : { type: 'redirect', to }
}

/** Signed out: resume an interrupted signup if its draft is still here, else log in. */
export function signedOutTarget(): string {
  return readOnboardingDraft() ? CONNECT_GOOGLE_PATH : LOGIN_PATH
}

function requireAccount(
  input: GuardInput,
  allow: readonly AccountStatus[],
  options: { rememberPath?: string } = {}
): GuardDecision {
  if (input.isLoading) return WAIT
  if (!input.isAuthenticated) {
    if (input.account.status === 'error') {
      return allow.includes('error') ? ALLOW : redirect(ACCOUNT_STATUS_PATH)
    }
    if (options.rememberPath) return redirect(LOGIN_PATH, { from: options.rememberPath })
    return redirect(signedOutTarget())
  }
  if (!allow.includes(input.account.status)) return redirect(routeForAccount(input.account))
  return ALLOW
}

/** Student screens: registered, ACTIVE students only (`nextStep: DASHBOARD`). */
export function guardStudent(input: GuardInput, options: { rememberPath?: string } = {}): GuardDecision {
  return requireAccount(input, ['active'], options)
}

/** Signup form: a Google identity the backend answered `SIGNUP_FORM` for. */
export function guardSignupForm(input: GuardInput): GuardDecision {
  return requireAccount(input, ['unregistered'])
}

/** Registration step: `SIGNUP_FORM` plus a signup draft written by this identity. */
export function guardPendingRegistration(input: GuardInput): GuardDecision {
  const decision = requireAccount(input, ['unregistered'])
  if (decision.type !== 'allow') return decision
  return readOnboardingDraft(input.userId) ? ALLOW : redirect(SIGNUP_PATH)
}

/** Pending, restricted and "couldn't load your account" screens. */
export function guardAccountStatus(input: GuardInput): GuardDecision {
  return requireAccount(input, ['pending', 'restricted', 'error'])
}

function guestRedirect(input: GuardInput): GuardDecision | null {
  if (input.isAuthenticated) {
    const to = routeForAccount(input.account)
    // `none` + a user would otherwise loop back to the login screen.
    return to === LOGIN_PATH ? null : redirect(to)
  }
  if (input.account.status === 'error') return redirect(ACCOUNT_STATUS_PATH)
  return null
}

/** Login: signed-out users only. Signed-in users go wherever their account belongs. */
export function guardGuestOnly(input: GuardInput): GuardDecision {
  if (input.isLoading) return WAIT
  return guestRedirect(input) ?? ALLOW
}

/**
 * "Continue with Google to finish signing up": the session ended mid-signup and
 * the draft is kept (contract §7).
 */
export function guardInterruptedSignup(input: GuardInput): GuardDecision {
  if (input.isLoading) return WAIT
  const away = guestRedirect(input)
  if (away) return away
  return readOnboardingDraft() ? ALLOW : redirect(LOGIN_PATH)
}

/** `/`: send everyone to the right starting point. */
export function guardRoot(input: GuardInput): GuardDecision {
  if (input.isLoading) return WAIT
  const away = guestRedirect(input)
  if (away) return away
  return redirect(signedOutTarget())
}

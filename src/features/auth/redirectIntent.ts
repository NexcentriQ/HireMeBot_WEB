import type { SignInFlow } from './types'

/**
 * Remembers *why* the student started Google sign-in so that, once signed in,
 * they land back where they were headed.
 *
 * Memory only: it holds a flow name and an app-relative route, never tokens or
 * personal data. If the app process is killed during sign-in the intent is
 * simply lost and the student lands on their home screen.
 */
/** A sign-in that takes longer than this is treated as abandoned. */
export const REDIRECT_INTENT_TTL_MS = 15 * 60 * 1000

export type RedirectIntent = {
  flow: SignInFlow
  /** Validated in-app route to resume after login, e.g. `/applications`. */
  returnTo: string | null
  createdAt: number
}

const STUDENT_ROUTES: readonly string[] = ['/home', '/applications', '/profile', '/notifications']

/**
 * Only protected student screens are valid resume targets (an exact allowlist,
 * no query strings). This blocks open redirects (`//evil`, `https://…`,
 * `/\evil`, `javascript:`) and auth routes that would loop.
 */
export function isSafeReturnPath(path: unknown): path is string {
  if (typeof path !== 'string') return false
  return STUDENT_ROUTES.includes(path) || /^\/application\/[1-9]\d{0,11}$/.test(path)
}

let current: RedirectIntent | null = null

export function saveRedirectIntent(flow: SignInFlow, returnTo?: string | null): void {
  current = { flow, returnTo: isSafeReturnPath(returnTo) ? returnTo : null, createdAt: Date.now() }
}

export function readRedirectIntent(): RedirectIntent | null {
  if (!current) return null
  if (Date.now() - current.createdAt > REDIRECT_INTENT_TTL_MS) {
    current = null
    return null
  }
  return current
}

export function clearRedirectIntent(): void {
  current = null
}

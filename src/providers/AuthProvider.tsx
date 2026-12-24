import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { AppState } from 'react-native'
import { useQueryClient } from '@tanstack/react-query'
import { session } from '@/services/auth/session'
import * as accountApi from '@/services/auth/studentAccountApi'
import { AccountApiError, type StudentRegistrationInput } from '@/services/auth/studentAccountApi'
import { AUTH_MESSAGES, logAuthIssue, toAuthServiceError } from '@/services/auth/authErrors'
import { clearRedirectIntent, readRedirectIntent, saveRedirectIntent } from '@/features/auth/redirectIntent'
import { clearOnboardingDraft, loadOnboardingDraft } from '@/services/storage/onboardingDraft'
import {
  NO_ACCOUNT,
  accountFromError,
  accountFromLookup,
  accountFromRegistration,
  type AccountState
} from '@/features/auth/account'
import { STUDENT_DASHBOARD_KEY } from '@/features/dashboard/queryKeys'
import type { AuthServiceError, AuthUser, SignInFlow } from '@/features/auth/types'

export type SessionSnapshot = { user: AuthUser | null; account: AccountState }

export type SignInResult = SessionSnapshot & {
  /** Validated in-app route the student was headed to before signing in, if any. */
  returnTo: string | null
}

type AuthContextValue = {
  /** Cognito identity (display/routing only; never an authorization decision). */
  user: AuthUser | null
  isAuthenticated: boolean
  /** Backend account state from `GET /api/v1/auth/me`. `none` when signed out. */
  account: AccountState
  /** True until the initial session restore AND account lookup finish. Guards wait on it. */
  isLoading: boolean
  /** Last session-check failure (never contains tokens). */
  error: AuthServiceError | null
  /** Why the student was signed out without asking to be (expired/revoked session). */
  notice: string | null
  dismissNotice: () => void
  /**
   * Google sign-in through the Cognito Hosted UI. Resolves with the signed-in
   * identity and the backend's account state; rejects with `AuthServiceError`
   * (cancelled, interrupted, offline, …).
   */
  loginWithGoogle: (options: { flow: SignInFlow; returnTo?: string | null }) => Promise<SignInResult>
  /** Full sign-out: clears the signup draft and redirect intent, revokes tokens, ends the browser session. */
  logout: () => Promise<void>
  /** Re-reads the session and re-runs `GET /auth/me`. */
  refresh: (options?: { background?: boolean }) => Promise<SessionSnapshot>
  /**
   * `POST /api/v1/students/register` for the signed-in identity. Resolves with
   * the resulting account state. Rejects with `AccountApiError` for
   * VALIDATION_FAILED, NAME_ALREADY_REGISTERED, retryable failures and
   * UNAUTHORIZED (after the session has been ended, draft kept). Concurrent
   * calls share one request.
   */
  registerStudent: (input: StudentRegistrationInput) => Promise<AccountState>
}

const AuthContext = createContext<AuthContextValue | null>(null)

const SIGNED_OUT: SessionSnapshot = { user: null, account: NO_ACCOUNT }

/** Foreground transitions closer together than this don't re-ask the backend. */
const FOREGROUND_RECHECK_MIN_MS = 30_000

/**
 * Application auth state.
 *
 * - The session manager (Cognito, secure storage) is the source of truth for
 *   the *session*. This provider mirrors the identity (no tokens) into React state.
 * - The backend is the source of truth for the *account*. It is asked on every
 *   app start, every Google sign-in and every return to the foreground, and the
 *   answer lives only in memory, so suspensions take effect on the next lookup.
 */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUserState] = useState<AuthUser | null>(null)
  const [account, setAccountState] = useState<AccountState>(NO_ACCOUNT)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<AuthServiceError | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const queryClient = useQueryClient()

  // Drops results from stale overlapping checks (sign-out / identity change while one is running).
  const checkSeq = useRef(0)
  const refreshInFlight = useRef<Promise<SessionSnapshot> | null>(null)
  const registerInFlight = useRef<Promise<AccountState> | null>(null)
  const userRef = useRef<AuthUser | null>(null)
  const accountRef = useRef<AccountState>(NO_ACCOUNT)
  const lastCheckAt = useRef(0)

  const setUser = useCallback((next: AuthUser | null) => {
    userRef.current = next
    setUserState(next)
  }, [])
  const setAccount = useCallback((next: AccountState) => {
    accountRef.current = next
    setAccountState(next)
  }, [])

  const dropStudentCache = useCallback(() => {
    // A different (or no) identity must never read a prior student's data, and an
    // in-flight request must not repopulate the cache after sign-out.
    void queryClient.cancelQueries({ queryKey: [STUDENT_DASHBOARD_KEY] })
    queryClient.removeQueries({ queryKey: [STUDENT_DASHBOARD_KEY] })
  }, [queryClient])

  const clearSessionState = useCallback(() => {
    checkSeq.current++
    refreshInFlight.current = null
    setUser(null)
    setAccount(NO_ACCOUNT)
    dropStudentCache()
  }, [dropStudentCache, setAccount, setUser])

  /**
   * The backend rejected the session (401), or there is no access token.
   * Contract §3/§7: sign out locally, keep the signup draft, and send the
   * student to Continue with Google.
   */
  const endRejectedSession = useCallback(
    async (err: AccountApiError) => {
      clearRedirectIntent()
      clearSessionState()
      setNotice(AUTH_MESSAGES.sessionExpired)
      if (err.code === 'NO_SESSION') return // The session manager already holds no tokens.
      try {
        // Clears the tokens so Continue with Google can start again (no browser step needed).
        await session.signOut({ hostedLogout: false })
      } catch (logoutErr) {
        logAuthIssue('sign-out after 401 failed', logoutErr)
      }
    },
    [clearSessionState]
  )

  const refresh = useCallback(
    (options: { background?: boolean } = {}): Promise<SessionSnapshot> => {
      if (refreshInFlight.current) return refreshInFlight.current
      const seq = ++checkSeq.current
      const isCurrent = () => seq === checkSeq.current

      const run = async (): Promise<SessionSnapshot> => {
        let nextUser: AuthUser | null
        try {
          nextUser = await session.restore()
        } catch (err) {
          logAuthIssue('session check failed', err)
          const mapped = toAuthServiceError(err)
          if (!isCurrent()) return SIGNED_OUT
          // Offline while renewing the session. The stored session is kept: a background
          // re-check keeps the last known state, a cold start shows a retryable screen.
          if (mapped.code === 'NETWORK') {
            if (options.background && userRef.current) return { user: userRef.current, account: accountRef.current }
            setUser(null)
            setAccount({ status: 'error', message: mapped.message, requestId: null })
            setError(mapped)
            dropStudentCache()
            return { user: null, account: accountRef.current }
          }
          // A session we can't confirm is treated as signed out.
          setUser(null)
          setAccount(NO_ACCOUNT)
          setError(mapped)
          dropStudentCache()
          return SIGNED_OUT
        }

        if (!nextUser) {
          if (isCurrent()) {
            if (userRef.current) dropStudentCache()
            setUser(null)
            setAccount(NO_ACCOUNT)
            setError(null)
          }
          return SIGNED_OUT
        }

        let nextAccount: AccountState
        try {
          nextAccount = accountFromLookup(await accountApi.lookupAccount())
        } catch (err) {
          const apiErr =
            err instanceof AccountApiError ? err : new AccountApiError({ status: 0, code: 'INVALID_RESPONSE' })
          logAuthIssue('account lookup failed', err)
          if (apiErr.isUnauthorized) {
            if (isCurrent()) await endRejectedSession(apiErr)
            return SIGNED_OUT
          }
          nextAccount = accountFromError(apiErr)
          // A background re-check that hits a transient failure keeps the last
          // known state for the same identity instead of kicking the student out.
          const previous = accountRef.current
          if (
            options.background &&
            nextAccount.status === 'error' &&
            userRef.current?.userId === nextUser.userId &&
            previous.status !== 'none'
          ) {
            nextAccount = previous
          }
        }

        if (isCurrent()) {
          if (userRef.current && userRef.current.userId !== nextUser.userId) dropStudentCache()
          lastCheckAt.current = Date.now()
          setUser(nextUser)
          setAccount(nextAccount)
          setError(null)
        }
        return { user: nextUser, account: nextAccount }
      }

      const promise = run().finally(() => {
        if (refreshInFlight.current === promise) refreshInFlight.current = null
      })
      refreshInFlight.current = promise
      return promise
    },
    [dropStudentCache, endRejectedSession, setAccount, setUser]
  )

  const registerStudent = useCallback(
    (input: StudentRegistrationInput): Promise<AccountState> => {
      if (registerInFlight.current) return registerInFlight.current

      const run = async (): Promise<AccountState> => {
        try {
          const next = accountFromRegistration(await accountApi.registerStudent(input))
          clearOnboardingDraft()
          setAccount(next)
          return next
        } catch (err) {
          if (!(err instanceof AccountApiError)) throw err
          if (err.code === 'ACCOUNT_ALREADY_REGISTERED') {
            // Double submit or a lost 201: ask the backend and follow it.
            clearOnboardingDraft()
            return (await refresh()).account
          }
          if (err.isUnauthorized) {
            await endRejectedSession(err) // draft intentionally kept
            throw err
          }
          if (err.isRestriction) {
            clearOnboardingDraft()
            const restricted = accountFromError(err)
            setAccount(restricted)
            return restricted
          }
          throw err
        }
      }

      const promise = run().finally(() => {
        if (registerInFlight.current === promise) registerInFlight.current = null
      })
      registerInFlight.current = promise
      return promise
    },
    [refresh, endRejectedSession, setAccount]
  )

  const logout = useCallback(async () => {
    clearOnboardingDraft()
    clearRedirectIntent()
    setNotice(null)
    clearSessionState()
    try {
      await session.signOut()
    } catch (err) {
      logAuthIssue('sign-out failed', err)
      setError(toAuthServiceError(err))
    }
  }, [clearSessionState])

  const loginWithGoogle = useCallback(
    async ({ flow, returnTo }: { flow: SignInFlow; returnTo?: string | null }): Promise<SignInResult> => {
      saveRedirectIntent(flow, returnTo)
      setNotice(null)
      try {
        await session.signIn()
      } catch (err) {
        const mapped = toAuthServiceError(err)
        // Keep the intent when already signed in: the caller resumes from it.
        if (mapped.code !== 'ALREADY_SIGNED_IN') clearRedirectIntent()
        throw mapped
      }
      // Every Google sign-in re-runs GET /auth/me before anyone is routed.
      const snapshot = await refresh()
      const intent = readRedirectIntent()
      clearRedirectIntent()
      return { ...snapshot, returnTo: intent?.returnTo ?? null }
    },
    [refresh]
  )

  // App start: restore the draft and the session, then ask the backend.
  useEffect(() => {
    let active = true
    void (async () => {
      await loadOnboardingDraft().catch(() => undefined)
      await refresh()
    })().finally(() => {
      if (active) setIsLoading(false)
    })
    return () => {
      active = false
    }
  }, [refresh])

  // Keep context in sync with the session's own lifecycle (expired/revoked refresh token, sign-out).
  useEffect(() => {
    return session.subscribe((event) => {
      if (event.type === 'signedOut') {
        if (event.reason === 'expired') setNotice(AUTH_MESSAGES.sessionExpired)
        clearSessionState()
      }
    })
  }, [clearSessionState])

  // Notice expiry, suspension, or a changed identity when the app returns to the foreground.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || !userRef.current) return
      if (Date.now() - lastCheckAt.current < FOREGROUND_RECHECK_MIN_MS) return
      void refresh({ background: true })
    })
    return () => subscription.remove()
  }, [refresh])

  const dismissNotice = useCallback(() => setNotice(null), [])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: user !== null,
      account,
      isLoading,
      error,
      notice,
      dismissNotice,
      loginWithGoogle,
      logout,
      refresh,
      registerStudent
    }),
    [user, account, isLoading, error, notice, dismissNotice, loginWithGoogle, logout, refresh, registerStudent]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}

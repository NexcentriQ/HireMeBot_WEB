import type { AccountState } from '@/features/auth/account'
import { NO_ACCOUNT } from '@/features/auth/account'
import type { AuthUser } from '@/features/auth/types'

/**
 * A controllable stand-in for `useAuth()` in screen tests:
 *
 *   jest.mock('@/providers/AuthProvider', () => require('@/../tests/helpers/authMock').moduleMock)
 *   …
 *   setAuth({ account: activeAccount() })
 *
 * The real provider (session restore, refresh, single-flight) is covered by its
 * own tests; screens only need the context shape.
 */

export const TEST_USER: AuthUser = {
  userId: 'sub-1',
  username: 'google_123',
  email: 'ada@example.com',
  emailVerified: true,
  givenName: 'Ada',
  familyName: 'Lovelace',
  identityProvider: 'Google'
}

export function activeAccount(studentId = 7): AccountState {
  return {
    status: 'active',
    student: {
      userId: 1,
      studentId,
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'ada@example.com',
      phoneNumber: '+14155550123',
      emailVerified: true,
      phoneVerified: false,
      accountStatus: 'ACTIVE',
      accountType: 'STUDENT'
    }
  }
}

type AuthValue = {
  user: AuthUser | null
  isAuthenticated: boolean
  account: AccountState
  isLoading: boolean
  error: null
  notice: string | null
  dismissNotice: jest.Mock
  loginWithGoogle: jest.Mock
  logout: jest.Mock
  refresh: jest.Mock
  registerStudent: jest.Mock
}

function fresh(): AuthValue {
  return {
    user: null,
    isAuthenticated: false,
    account: NO_ACCOUNT,
    isLoading: false,
    error: null,
    notice: null,
    dismissNotice: jest.fn(),
    loginWithGoogle: jest.fn(),
    logout: jest.fn(async () => undefined),
    refresh: jest.fn(),
    registerStudent: jest.fn()
  }
}

export const authMock: { current: AuthValue } = { current: fresh() }

export function resetAuth(): void {
  authMock.current = fresh()
}

export function setAuth(patch: Partial<AuthValue>): void {
  authMock.current = { ...authMock.current, ...patch }
}

/** Signed in as an active student. */
export function signInAsStudent(studentId = 7): void {
  setAuth({ user: TEST_USER, isAuthenticated: true, account: activeAccount(studentId) })
}

export const moduleMock = { useAuth: () => authMock.current, AuthProvider: ({ children }: { children: React.ReactNode }) => children }

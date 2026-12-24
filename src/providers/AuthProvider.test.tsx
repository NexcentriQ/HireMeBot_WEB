import { AppState } from 'react-native'
import { act, render, screen, waitFor } from '@testing-library/react-native'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider, useAuth } from './AuthProvider'
import { AccountApiError } from '@/services/auth/studentAccountApi'
import * as accountApi from '@/services/auth/studentAccountApi'
import { session } from '@/services/auth/session'
import { AuthServiceError, type AuthUser } from '@/features/auth/types'
import { readRedirectIntent, saveRedirectIntent } from '@/features/auth/redirectIntent'
import {
  readOnboardingDraft,
  resetOnboardingDraftForTests,
  saveOnboardingDraft
} from '@/services/storage/onboardingDraft'
import { studentDashboardKey } from '@/features/dashboard/queryKeys'

jest.mock('@/services/auth/session', () => require('@/../tests/helpers/fakeSession'))
jest.mock('@/services/auth/studentAccountApi', () => ({
  ...jest.requireActual('@/services/auth/studentAccountApi'),
  lookupAccount: jest.fn(),
  registerStudent: jest.fn()
}))

const fakeSession = session as unknown as typeof import('../../tests/helpers/fakeSession').session
const lookupAccount = accountApi.lookupAccount as jest.Mock
const registerStudent = accountApi.registerStudent as jest.Mock

const ADA: AuthUser = {
  userId: 'sub-ada',
  username: 'google_1',
  email: 'ada@example.com',
  emailVerified: true,
  givenName: 'Ada',
  familyName: 'Lovelace',
  identityProvider: 'Google'
}
const GRACE: AuthUser = { ...ADA, userId: 'sub-grace', email: 'grace@example.com' }

const STUDENT = {
  userId: 1,
  studentId: 7,
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  phoneNumber: '+14155550123',
  emailVerified: true,
  phoneVerified: false,
  accountStatus: 'ACTIVE',
  accountType: 'STUDENT'
}
const dashboardLookup = { registered: true, nextStep: 'DASHBOARD', user: STUDENT }
const signupLookup = { registered: false, nextStep: 'SIGNUP_FORM', message: null }

type Auth = ReturnType<typeof useAuth>
let auth: Auth
let client: QueryClient

// Test probe: captures the latest context value so assertions can read it.
function Probe() {
  // eslint-disable-next-line react-hooks/globals -- intentional capture in a test-only component
  auth = useAuth()
  return null
}

async function mount() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
  const utils = await render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>
  )
  await waitFor(() => expect(auth.isLoading).toBe(false))
  return utils
}

function saveDraft(ownerSub = ADA.userId) {
  saveOnboardingDraft({ ownerSub, firstName: 'Ada', lastName: 'Lovelace', phoneE164: '+14155550123', acceptedTerms: true })
}

let appStateHandler: ((state: string) => void) | undefined

beforeEach(() => {
  jest.clearAllMocks()
  fakeSession.__listeners.clear()
  resetOnboardingDraftForTests()
  fakeSession.restore.mockResolvedValue(null)
  fakeSession.signOut.mockResolvedValue(undefined)
  appStateHandler = undefined
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, handler: (s: string) => void) => {
    appStateHandler = handler
    return { remove: jest.fn() }
  }) as never)
})

afterEach(() => jest.restoreAllMocks())

describe('session restore', () => {
  it('starts loading, then restores an existing session and asks the backend who it is', async () => {
    fakeSession.restore.mockResolvedValue(ADA)
    lookupAccount.mockResolvedValue(dashboardLookup)
    await mount()
    expect(auth.isAuthenticated).toBe(true)
    expect(auth.user?.userId).toBe('sub-ada')
    expect(auth.account).toMatchObject({ status: 'active' })
    expect(lookupAccount).toHaveBeenCalledTimes(1)
  })

  it('stays loading until the account lookup answers', async () => {
    fakeSession.restore.mockResolvedValue(ADA)
    let answer: (v: unknown) => void = () => undefined
    lookupAccount.mockReturnValue(new Promise((r) => (answer = r)))
    await render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <Probe />
        </AuthProvider>
      </QueryClientProvider>
    )
    await act(async () => undefined)
    expect(auth.isLoading).toBe(true)
    await act(async () => answer(dashboardLookup))
    await waitFor(() => expect(auth.isLoading).toBe(false))
  })

  it('does not call the backend when there is no session', async () => {
    await mount()
    expect(auth.isAuthenticated).toBe(false)
    expect(auth.account).toEqual({ status: 'none' })
    expect(lookupAccount).not.toHaveBeenCalled()
  })

  it('offline at start is "could not load", not signed out: the stored session is kept', async () => {
    fakeSession.restore.mockRejectedValue(new AuthServiceError('NETWORK', 'We couldn’t reach the sign-in service.'))
    await mount()
    expect(auth.isAuthenticated).toBe(false)
    expect(auth.account).toMatchObject({ status: 'error' })
    expect(fakeSession.signOut).not.toHaveBeenCalled()
  })

  it('treats a session that cannot be verified for another reason as signed out', async () => {
    fakeSession.restore.mockRejectedValue(new AuthServiceError('SESSION_UNAVAILABLE', 'x'))
    await mount()
    expect(auth.account).toEqual({ status: 'none' })
    expect(auth.error?.code).toBe('SESSION_UNAVAILABLE')
  })

  it('reports SIGNUP_FORM as an unregistered account', async () => {
    fakeSession.restore.mockResolvedValue(ADA)
    lookupAccount.mockResolvedValue(signupLookup)
    await mount()
    expect(auth.account).toEqual({ status: 'unregistered' })
  })

  it('maps a restriction to the restricted state', async () => {
    fakeSession.restore.mockResolvedValue(ADA)
    lookupAccount.mockRejectedValue(new AccountApiError({ status: 403, code: 'ACCOUNT_SUSPENDED', requestId: 'r1' }))
    await mount()
    expect(auth.account).toMatchObject({ status: 'restricted', code: 'ACCOUNT_SUSPENDED', requestId: 'r1' })
  })

  it('on 401 from /auth/me signs out locally and keeps the signup draft', async () => {
    saveDraft()
    fakeSession.restore.mockResolvedValue(ADA)
    lookupAccount.mockRejectedValue(new AccountApiError({ status: 401, code: 'UNAUTHORIZED' }))
    await mount()
    expect(auth.isAuthenticated).toBe(false)
    expect(auth.account).toEqual({ status: 'none' })
    expect(auth.notice).toMatch(/session has ended/i)
    expect(fakeSession.signOut).toHaveBeenCalledWith({ hostedLogout: false })
    expect(readOnboardingDraft(ADA.userId)).not.toBeNull()
  })
})

describe('foreground re-check', () => {
  async function foreground(msLater: number) {
    const now = Date.now()
    jest.spyOn(Date, 'now').mockReturnValue(now + msLater)
    await act(async () => appStateHandler?.('active'))
  }

  it('applies a suspension on the next lookup after returning to the app', async () => {
    fakeSession.restore.mockResolvedValue(ADA)
    lookupAccount.mockResolvedValueOnce(dashboardLookup)
    await mount()
    expect(auth.account.status).toBe('active')

    lookupAccount.mockRejectedValueOnce(new AccountApiError({ status: 403, code: 'ACCOUNT_SUSPENDED' }))
    await foreground(60_000)
    await waitFor(() => expect(auth.account.status).toBe('restricted'))
  })

  it('does not re-ask the backend for quick successive foregrounds', async () => {
    fakeSession.restore.mockResolvedValue(ADA)
    lookupAccount.mockResolvedValue(dashboardLookup)
    await mount()
    await foreground(5_000)
    expect(lookupAccount).toHaveBeenCalledTimes(1)
  })

  it('keeps the last known account when a background re-check fails temporarily', async () => {
    fakeSession.restore.mockResolvedValue(ADA)
    lookupAccount.mockResolvedValueOnce(dashboardLookup)
    await mount()

    lookupAccount.mockRejectedValueOnce(new AccountApiError({ status: 503, code: 'SERVICE_UNAVAILABLE' }))
    await foreground(60_000)
    await waitFor(() => expect(lookupAccount).toHaveBeenCalledTimes(2))
    expect(auth.account.status).toBe('active')
  })

  it('keeps the signed-in state when the session cannot be renewed offline', async () => {
    fakeSession.restore.mockResolvedValueOnce(ADA)
    lookupAccount.mockResolvedValueOnce(dashboardLookup)
    await mount()

    fakeSession.restore.mockRejectedValueOnce(new AuthServiceError('NETWORK', 'offline'))
    await foreground(60_000)
    await waitFor(() => expect(fakeSession.restore).toHaveBeenCalledTimes(2))
    expect(auth.isAuthenticated).toBe(true)
    expect(auth.account.status).toBe('active')
  })

  it('does nothing while signed out', async () => {
    await mount()
    await foreground(120_000)
    expect(fakeSession.restore).toHaveBeenCalledTimes(1)
  })
})

describe('sign-in', () => {
  it('re-runs GET /auth/me after Google and returns the remembered destination once', async () => {
    fakeSession.signIn.mockResolvedValue(ADA)
    fakeSession.restore.mockResolvedValueOnce(null).mockResolvedValue(ADA)
    lookupAccount.mockResolvedValue(dashboardLookup)
    await mount()

    let result: Awaited<ReturnType<Auth['loginWithGoogle']>> | undefined
    await act(async () => {
      result = await auth.loginWithGoogle({ flow: 'login', returnTo: '/application/12' })
    })
    expect(result).toMatchObject({ returnTo: '/application/12', account: { status: 'active' } })
    expect(auth.isAuthenticated).toBe(true)
    expect(readRedirectIntent()).toBeNull() // consumed
  })

  it('maps a cancelled browser session to a user-safe error and forgets the intent', async () => {
    fakeSession.signIn.mockRejectedValue(new AuthServiceError('GOOGLE_CANCELLED', 'cancelled'))
    await mount()
    await act(async () => {
      await expect(auth.loginWithGoogle({ flow: 'login', returnTo: '/home' })).rejects.toMatchObject({ code: 'GOOGLE_CANCELLED' })
    })
    expect(readRedirectIntent()).toBeNull()
    expect(lookupAccount).not.toHaveBeenCalled()
  })

  it('turns an unexpected failure into a generic message that carries no raw text', async () => {
    fakeSession.signIn.mockRejectedValue(new Error('https://x/?code=SECRETCODE'))
    await mount()
    await act(async () => {
      const err = await auth.loginWithGoogle({ flow: 'login' }).catch((e: unknown) => e)
      expect(err).toBeInstanceOf(AuthServiceError)
      expect((err as Error).message).not.toContain('SECRETCODE')
    })
  })

  it('keeps the intent when the user is already signed in so the caller can resume', async () => {
    fakeSession.signIn.mockRejectedValue(new AuthServiceError('ALREADY_SIGNED_IN', 'x'))
    await mount()
    await act(async () => {
      await auth.loginWithGoogle({ flow: 'login', returnTo: '/profile' }).catch(() => undefined)
    })
    expect(readRedirectIntent()?.returnTo).toBe('/profile')
  })

  it('re-evaluates the account when a different Google identity signs in and drops the previous cache', async () => {
    fakeSession.restore.mockResolvedValueOnce(ADA)
    lookupAccount.mockResolvedValueOnce(dashboardLookup)
    await mount()
    client.setQueryData(studentDashboardKey(7), { studentId: 7 })

    fakeSession.signIn.mockResolvedValue(GRACE)
    fakeSession.restore.mockResolvedValue(GRACE)
    lookupAccount.mockResolvedValue({ ...dashboardLookup, user: { ...STUDENT, studentId: 9 } })
    await act(async () => {
      await auth.loginWithGoogle({ flow: 'login' })
    })
    expect(auth.user?.userId).toBe('sub-grace')
    expect(client.getQueryData(studentDashboardKey(7))).toBeUndefined()
  })
})

describe('logout and cache isolation', () => {
  it('clears auth state, the signup draft, the redirect intent and every cached student entry', async () => {
    saveDraft()
    saveRedirectIntent('login', '/home')
    fakeSession.restore.mockResolvedValue(ADA)
    lookupAccount.mockResolvedValue(dashboardLookup)
    await mount()
    client.setQueryData(studentDashboardKey(7), { studentId: 7 })
    client.setQueryData(studentDashboardKey(8), { studentId: 8 })
    client.setQueryData(['unrelated'], 'keep')

    await act(async () => {
      await auth.logout()
    })
    expect(fakeSession.signOut).toHaveBeenCalledTimes(1)
    expect(auth.isAuthenticated).toBe(false)
    expect(auth.account).toEqual({ status: 'none' })
    expect(readOnboardingDraft()).toBeNull()
    expect(readRedirectIntent()).toBeNull()
    expect(client.getQueryData(studentDashboardKey(7))).toBeUndefined()
    expect(client.getQueryData(studentDashboardKey(8))).toBeUndefined()
    expect(client.getQueryData(['unrelated'])).toBe('keep')
  })

  it('cancels an in-flight dashboard request so it cannot repopulate the cache after sign-out', async () => {
    fakeSession.restore.mockResolvedValue(ADA)
    lookupAccount.mockResolvedValue(dashboardLookup)
    await mount()
    let aborted = false
    void client.fetchQuery({
      queryKey: studentDashboardKey(7),
      queryFn: ({ signal }) =>
        new Promise((_, reject) => {
          signal.addEventListener('abort', () => {
            aborted = true
            reject(new Error('aborted'))
          })
        })
    }).catch(() => undefined)

    await act(async () => {
      await auth.logout()
    })
    expect(aborted).toBe(true)
    expect(client.getQueryData(studentDashboardKey(7))).toBeUndefined()
  })

  it('still clears local state when the Cognito sign-out fails', async () => {
    fakeSession.restore.mockResolvedValue(ADA)
    lookupAccount.mockResolvedValue(dashboardLookup)
    await mount()
    fakeSession.signOut.mockRejectedValue(new Error('network'))
    await act(async () => {
      await auth.logout()
    })
    expect(auth.isAuthenticated).toBe(false)
    expect(auth.account).toEqual({ status: 'none' })
  })

  it('drops the user when the session reports an expired refresh token', async () => {
    fakeSession.restore.mockResolvedValue(ADA)
    lookupAccount.mockResolvedValue(dashboardLookup)
    await mount()
    await act(async () => fakeSession.__emit({ type: 'signedOut', reason: 'expired' }))
    expect(auth.isAuthenticated).toBe(false)
    expect(auth.notice).toMatch(/session has ended/i)
  })

  it('does not show an "expired" notice for a deliberate sign-out event', async () => {
    fakeSession.restore.mockResolvedValue(ADA)
    lookupAccount.mockResolvedValue(dashboardLookup)
    await mount()
    await act(async () => fakeSession.__emit({ type: 'signedOut', reason: 'user' }))
    expect(auth.isAuthenticated).toBe(false)
    expect(auth.notice).toBeNull()
  })
})

describe('registerStudent', () => {
  const input = { firstName: 'Ada', lastName: 'Lovelace', phoneNumber: '+14155550123', acceptedTerms: true } as const

  async function mountUnregistered() {
    fakeSession.restore.mockResolvedValue(ADA)
    lookupAccount.mockResolvedValue(signupLookup)
    saveDraft()
    await mount()
  }

  it('shares one in-flight POST between concurrent calls', async () => {
    await mountUnregistered()
    let finish: (v: unknown) => void = () => undefined
    registerStudent.mockReturnValue(new Promise((r) => (finish = r)))
    let a: Promise<unknown> = Promise.resolve()
    let b: Promise<unknown> = Promise.resolve()
    await act(async () => {
      a = auth.registerStudent({ ...input })
      b = auth.registerStudent({ ...input })
      finish({ nextStep: 'DASHBOARD', student: STUDENT })
      await Promise.all([a, b])
    })
    expect(registerStudent).toHaveBeenCalledTimes(1)
    expect(auth.account.status).toBe('active')
    expect(readOnboardingDraft(ADA.userId)).toBeNull()
  })

  it('on 409 ACCOUNT_ALREADY_REGISTERED asks the backend again and follows it', async () => {
    await mountUnregistered()
    registerStudent.mockRejectedValue(new AccountApiError({ status: 409, code: 'ACCOUNT_ALREADY_REGISTERED' }))
    lookupAccount.mockResolvedValue(dashboardLookup)
    await act(async () => {
      await auth.registerStudent({ ...input })
    })
    expect(auth.account.status).toBe('active')
    expect(readOnboardingDraft(ADA.userId)).toBeNull()
  })

  it('on a restriction clears the draft and reports it', async () => {
    await mountUnregistered()
    registerStudent.mockRejectedValue(new AccountApiError({ status: 403, code: 'ACCOUNT_TYPE_MISMATCH' }))
    await act(async () => {
      await auth.registerStudent({ ...input })
    })
    expect(auth.account).toMatchObject({ status: 'restricted', code: 'ACCOUNT_TYPE_MISMATCH' })
    expect(readOnboardingDraft(ADA.userId)).toBeNull()
  })

  it('on 401 ends the session, keeps the draft, and rejects so the screen stops', async () => {
    await mountUnregistered()
    registerStudent.mockRejectedValue(new AccountApiError({ status: 401, code: 'UNAUTHORIZED' }))
    await act(async () => {
      await expect(auth.registerStudent({ ...input })).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    })
    expect(auth.isAuthenticated).toBe(false)
    expect(readOnboardingDraft(ADA.userId)).not.toBeNull()
  })

  it('passes validation failures to the caller without touching the account state', async () => {
    await mountUnregistered()
    registerStudent.mockRejectedValue(new AccountApiError({ status: 400, code: 'VALIDATION_FAILED' }))
    await act(async () => {
      await expect(auth.registerStudent({ ...input })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    })
    expect(auth.account).toEqual({ status: 'unregistered' })
    expect(readOnboardingDraft(ADA.userId)).not.toBeNull()
  })

  it('never retries a failed POST on its own', async () => {
    await mountUnregistered()
    registerStudent.mockRejectedValue(new AccountApiError({ status: 503, code: 'SERVICE_UNAVAILABLE' }))
    await act(async () => {
      await expect(auth.registerStudent({ ...input })).rejects.toBeInstanceOf(AccountApiError)
    })
    expect(registerStudent).toHaveBeenCalledTimes(1)
  })
})

it('renders children (smoke)', async () => {
  await render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>
  )
  expect(screen.toJSON()).toBeNull()
})

import {
  guardAccountStatus,
  guardGuestOnly,
  guardInterruptedSignup,
  guardPendingRegistration,
  guardRoot,
  guardSignupForm,
  guardStudent,
  type GuardInput
} from './guards'
import { NO_ACCOUNT, type AccountState } from './account'
import { resetOnboardingDraftForTests, saveOnboardingDraft } from '@/services/storage/onboardingDraft'

const student = { studentId: 7 } as never
const active: AccountState = { status: 'active', student }
const pending: AccountState = { status: 'pending', student }
const unregistered: AccountState = { status: 'unregistered' }
const restricted: AccountState = { status: 'restricted', code: 'ACCOUNT_SUSPENDED', message: 'x', requestId: null }
const failed: AccountState = { status: 'error', message: 'offline', requestId: null }

function input(account: AccountState, over: Partial<GuardInput> = {}): GuardInput {
  return { isLoading: false, isAuthenticated: account.status !== 'none' && account !== failed, account, userId: 'sub-1', ...over }
}

function saveDraft(ownerSub = 'sub-1') {
  saveOnboardingDraft({ ownerSub, firstName: 'Ada', lastName: 'Lovelace', phoneE164: '+14155550123', acceptedTerms: true })
}

beforeEach(() => resetOnboardingDraftForTests())

describe('guardStudent', () => {
  it('waits while the session and account are loading', () => {
    expect(guardStudent(input(active, { isLoading: true }))).toEqual({ type: 'wait' })
  })

  it('allows only ACTIVE students', () => {
    expect(guardStudent(input(active))).toEqual({ type: 'allow' })
  })

  it.each([
    [pending, '/account-status'],
    [restricted, '/account-status'],
    [unregistered, '/signup']
  ])('sends %j to its own screen', (account, to) => {
    expect(guardStudent(input(account))).toEqual({ type: 'redirect', to })
  })

  it('remembers the requested path for a signed-out deep link', () => {
    expect(guardStudent(input(NO_ACCOUNT, { isAuthenticated: false }), { rememberPath: '/application/12' })).toEqual({
      type: 'redirect',
      to: '/login',
      params: { from: '/application/12' }
    })
  })

  it('does not remember a path after an in-app sign-out', () => {
    expect(guardStudent(input(NO_ACCOUNT, { isAuthenticated: false }))).toEqual({ type: 'redirect', to: '/login' })
  })

  it('resumes an interrupted signup instead of showing login', () => {
    saveDraft()
    expect(guardStudent(input(NO_ACCOUNT, { isAuthenticated: false }))).toEqual({ type: 'redirect', to: '/connect-google' })
  })

  it('treats a cold start without connectivity as "could not load", not signed out', () => {
    expect(guardStudent(input(failed, { isAuthenticated: false }))).toEqual({ type: 'redirect', to: '/account-status' })
  })
})

describe('onboarding guards', () => {
  it('signup form needs a Google identity the backend does not know yet', () => {
    expect(guardSignupForm(input(unregistered))).toEqual({ type: 'allow' })
    expect(guardSignupForm(input(active))).toEqual({ type: 'redirect', to: '/home' })
    expect(guardSignupForm(input(NO_ACCOUNT, { isAuthenticated: false }))).toEqual({ type: 'redirect', to: '/login' })
  })

  it('verify-phone needs this identity\'s own draft', () => {
    expect(guardPendingRegistration(input(unregistered))).toEqual({ type: 'redirect', to: '/signup' })
    saveDraft('someone-else')
    expect(guardPendingRegistration(input(unregistered))).toEqual({ type: 'redirect', to: '/signup' })
    saveDraft('sub-1')
    expect(guardPendingRegistration(input(unregistered))).toEqual({ type: 'allow' })
  })

  it('account status serves pending, restricted and error only', () => {
    expect(guardAccountStatus(input(pending))).toEqual({ type: 'allow' })
    expect(guardAccountStatus(input(restricted))).toEqual({ type: 'allow' })
    expect(guardAccountStatus(input(failed, { isAuthenticated: true }))).toEqual({ type: 'allow' })
    expect(guardAccountStatus(input(failed, { isAuthenticated: false }))).toEqual({ type: 'allow' })
    expect(guardAccountStatus(input(active))).toEqual({ type: 'redirect', to: '/home' })
  })
})

describe('guest-only and root', () => {
  it('login is for signed-out users', () => {
    const out = input(NO_ACCOUNT, { isAuthenticated: false })
    expect(guardGuestOnly(out)).toEqual({ type: 'allow' })
    expect(guardGuestOnly(input(active))).toEqual({ type: 'redirect', to: '/home' })
    expect(guardGuestOnly(input(unregistered))).toEqual({ type: 'redirect', to: '/signup' })
    expect(guardGuestOnly(input(failed, { isAuthenticated: false }))).toEqual({ type: 'redirect', to: '/account-status' })
  })

  it('an authenticated user with no account state never loops back to login', () => {
    expect(guardGuestOnly(input(NO_ACCOUNT, { isAuthenticated: true }))).toEqual({ type: 'allow' })
  })

  it('connect-google needs a kept draft', () => {
    const out = input(NO_ACCOUNT, { isAuthenticated: false })
    expect(guardInterruptedSignup(out)).toEqual({ type: 'redirect', to: '/login' })
    saveDraft()
    expect(guardInterruptedSignup(out)).toEqual({ type: 'allow' })
  })

  it('root routes by account and waits while loading', () => {
    expect(guardRoot(input(active, { isLoading: true }))).toEqual({ type: 'wait' })
    expect(guardRoot(input(active))).toEqual({ type: 'redirect', to: '/home' })
    expect(guardRoot(input(NO_ACCOUNT, { isAuthenticated: false }))).toEqual({ type: 'redirect', to: '/login' })
  })
})

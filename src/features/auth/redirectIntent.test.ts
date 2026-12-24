import {
  REDIRECT_INTENT_TTL_MS,
  clearRedirectIntent,
  isSafeReturnPath,
  readRedirectIntent,
  saveRedirectIntent
} from './redirectIntent'

afterEach(() => {
  clearRedirectIntent()
  jest.useRealTimers()
})

describe('isSafeReturnPath (open-redirect / deep-link allowlist)', () => {
  it.each(['/home', '/applications', '/profile', '/notifications', '/application/42', '/application/123456789012'])(
    'accepts the student screen %s',
    (path) => expect(isSafeReturnPath(path)).toBe(true)
  )

  it.each([
    '//evil.example',
    'https://evil.example',
    'javascript:alert(1)',
    '/\\evil',
    '/login',
    '/signup',
    '/account-status',
    '/oauthredirect',
    '/home?next=https://evil.example',
    '/home/../login',
    '/application/',
    '/application/abc',
    '/application/0',
    '/application/-1',
    '/application/1/../../login',
    '/application/1234567890123',
    '/application/12 ',
    '',
    null,
    undefined,
    42
  ])('rejects %j', (path) => expect(isSafeReturnPath(path)).toBe(false))
})

describe('redirect intent', () => {
  it('remembers the flow and a safe return path', () => {
    saveRedirectIntent('login', '/applications')
    expect(readRedirectIntent()).toMatchObject({ flow: 'login', returnTo: '/applications' })
  })

  it('drops an unsafe return path but keeps the flow', () => {
    saveRedirectIntent('signup', 'https://evil.example')
    expect(readRedirectIntent()).toMatchObject({ flow: 'signup', returnTo: null })
  })

  it('expires an abandoned sign-in', () => {
    jest.useFakeTimers()
    saveRedirectIntent('login', '/home')
    jest.advanceTimersByTime(REDIRECT_INTENT_TTL_MS + 1)
    expect(readRedirectIntent()).toBeNull()
  })

  it('can be cleared', () => {
    saveRedirectIntent('login', '/home')
    clearRedirectIntent()
    expect(readRedirectIntent()).toBeNull()
  })
})

/**
 * Global Jest setup.
 *
 * - SecureStore is replaced by an in-memory fake (the real one needs the
 *   native Keychain/Keystore). Tests can inspect it through `__secureStoreData`.
 * - Nothing here is a runtime implementation: mocks exist only for tests.
 */
const mockStore = new Map<string, string>()

jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'WHEN_UNLOCKED_THIS_DEVICE_ONLY',
  getItemAsync: jest.fn(async (key: string) => mockStore.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockStore.set(key, value)
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockStore.delete(key)
  })
}))

export const __secureStoreData = mockStore

beforeEach(() => {
  mockStore.clear()
})

// Every QueryClient created by a test is cleared afterwards. Query gc timers (and
// observer intervals) would otherwise keep the Jest process alive after the suite.
const mockQueryClients: { clear: () => void }[] = []

jest.mock('@tanstack/react-query', () => {
  const actual = jest.requireActual('@tanstack/react-query')
  class TrackedQueryClient extends actual.QueryClient {
    constructor(...args: unknown[]) {
      super(...args)
      mockQueryClients.push(this as unknown as { clear: () => void })
    }
  }
  return { ...actual, QueryClient: TrackedQueryClient }
})

afterEach(() => {
  for (const client of mockQueryClients.splice(0)) client.clear()
})

// Keep dev-only diagnostics out of test output. `logger.test.ts` exercises the real implementation.
jest.mock('@/utils/logger', () => ({ logger: { warn: jest.fn(), error: jest.fn() } }))

// ---------------------------------------------------------------------------
// expo-router: screens are tested without a native navigator. `mockRouter`
// records navigation, `mockRouteParams` / `mockPathname` feed the hooks.
// ---------------------------------------------------------------------------
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) }
const mockRoute: { params: Record<string, string | string[] | undefined>; pathname: string } = { params: {}, pathname: '/' }

export { mockRouter, mockRoute }

jest.mock('expo-router', () => {
  const React = require('react')
  const { Text } = require('react-native')
  return {
    useRouter: () => mockRouter,
    useLocalSearchParams: () => mockRoute.params,
    usePathname: () => mockRoute.pathname,
    Redirect: ({ href }: { href: unknown }) =>
      React.createElement(Text, { testID: 'redirect' }, typeof href === 'string' ? href : JSON.stringify(href)),
    Stack: Object.assign(() => null, { Screen: () => null }),
    Tabs: Object.assign(() => null, { Screen: () => null })
  }
})

beforeEach(() => {
  mockRouter.push.mockClear()
  mockRouter.replace.mockClear()
  mockRouter.back.mockClear()
  mockRoute.params = {}
  mockRoute.pathname = '/'
})

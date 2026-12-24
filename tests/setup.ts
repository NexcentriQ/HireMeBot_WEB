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

// Keep dev-only diagnostics out of test output. `logger.test.ts` exercises the real implementation.
jest.mock('@/utils/logger', () => ({ logger: { warn: jest.fn(), error: jest.fn() } }))

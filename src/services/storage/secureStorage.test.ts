import * as SecureStore from 'expo-secure-store'
import { SecureStorageError, secureDelete, secureGet, secureSet } from './secureStorage'

const mocked = SecureStore as unknown as {
  getItemAsync: jest.Mock
  setItemAsync: jest.Mock
  deleteItemAsync: jest.Mock
}

describe('secure storage', () => {
  it('round-trips short and empty values', async () => {
    await secureSet('k', 'hello')
    expect(await secureGet('k')).toBe('hello')
    await secureSet('k', '')
    expect(await secureGet('k')).toBe('')
  })

  it('splits a long value (a ~2 KB refresh token) into chunks and reassembles it exactly', async () => {
    const long = Array.from({ length: 4321 }, (_, i) => String.fromCharCode(33 + (i % 90))).join('')
    await secureSet('k', long)
    const writes = mocked.setItemAsync.mock.calls.filter(([key]) => /^k\.\d+$/.test(key))
    expect(writes.length).toBeGreaterThan(1)
    expect(writes.every(([, value]) => value.length <= 1400)).toBe(true)
    expect(await secureGet('k')).toBe(long)
  })

  it('always writes with the device-only, unlocked-only accessibility', async () => {
    await secureSet('k', 'v')
    for (const call of mocked.setItemAsync.mock.calls) {
      expect(call[2]).toMatchObject({ keychainAccessible: 'WHEN_UNLOCKED_THIS_DEVICE_ONLY' })
    }
  })

  it('removes every chunk on delete, and leaves no stale chunks when a value shrinks', async () => {
    await secureSet('k', 'x'.repeat(5000))
    await secureSet('k', 'short')
    expect(await secureGet('k')).toBe('short')
    expect(await mocked.getItemAsync('k.1')).toBeNull()

    await secureDelete('k')
    expect(await secureGet('k')).toBeNull()
    expect(await mocked.getItemAsync('k.0')).toBeNull()
  })

  it('returns null for a missing key', async () => {
    expect(await secureGet('missing')).toBeNull()
  })

  it('treats an incomplete (interrupted) write as absent instead of returning a truncated value', async () => {
    await secureSet('k', 'x'.repeat(5000))
    await mocked.deleteItemAsync('k.2') // a chunk is lost
    expect(await secureGet('k')).toBeNull()
  })

  it('fails with SecureStorageError (never falls back to insecure storage) when the keystore errors', async () => {
    mocked.setItemAsync.mockRejectedValueOnce(new Error('keystore unavailable'))
    await expect(secureSet('k', 'v')).rejects.toBeInstanceOf(SecureStorageError)
    mocked.getItemAsync.mockRejectedValueOnce(new Error('keystore unavailable'))
    await expect(secureGet('k')).rejects.toBeInstanceOf(SecureStorageError)
    mocked.deleteItemAsync.mockRejectedValueOnce(new Error('keystore unavailable'))
    await expect(secureDelete('k')).rejects.toBeInstanceOf(SecureStorageError)
  })

  it('does not leak the underlying error text', async () => {
    mocked.setItemAsync.mockRejectedValueOnce(new Error('secret-token-value in message'))
    const err = await secureSet('k', 'v').catch((e: Error) => e)
    expect(String((err as Error).message)).not.toContain('secret-token-value')
  })
})

import * as SecureStore from 'expo-secure-store'

/**
 * OS-backed credential storage (iOS Keychain / Android Keystore) with
 * chunking, for values that may exceed a single SecureStore entry (a Cognito
 * refresh token is ~2 KB).
 *
 * - Items are only readable while the device is unlocked and are never
 *   included in backups or restored onto a different device
 *   (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`).
 * - Writes are ordered chunk-first, count-last, so an interrupted write can
 *   never be read back as a (truncated) value.
 * - Any storage failure raises `SecureStorageError`. Callers must fail closed
 *   (treat as signed out); there is deliberately NO fallback to AsyncStorage
 *   or plain files.
 *
 * Never put tokens or personal data in logs, query caches, or AsyncStorage.
 */

const CHUNK_SIZE = 1400
const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY
}

export class SecureStorageError extends Error {
  constructor() {
    super('Secure storage is unavailable.')
    this.name = 'SecureStorageError'
  }
}

const countKey = (key: string) => `${key}.n`
const chunkKey = (key: string, i: number) => `${key}.${i}`

async function readCount(key: string): Promise<number> {
  const raw = await SecureStore.getItemAsync(countKey(key), OPTIONS)
  const n = raw === null ? 0 : Number(raw)
  return Number.isInteger(n) && n > 0 && n < 1000 ? n : 0
}

export async function secureDelete(key: string): Promise<void> {
  try {
    const n = await readCount(key)
    // Count first: from here on the value reads as absent even if a chunk delete fails.
    await SecureStore.deleteItemAsync(countKey(key), OPTIONS)
    for (let i = 0; i < n; i++) await SecureStore.deleteItemAsync(chunkKey(key, i), OPTIONS)
  } catch {
    throw new SecureStorageError()
  }
}

export async function secureSet(key: string, value: string): Promise<void> {
  try {
    const previous = await readCount(key)
    const chunks: string[] = []
    for (let i = 0; i < value.length; i += CHUNK_SIZE) chunks.push(value.slice(i, i + CHUNK_SIZE))
    if (chunks.length === 0) chunks.push('')
    for (let i = 0; i < chunks.length; i++) await SecureStore.setItemAsync(chunkKey(key, i), chunks[i]!, OPTIONS)
    await SecureStore.setItemAsync(countKey(key), String(chunks.length), OPTIONS)
    for (let i = chunks.length; i < previous; i++) await SecureStore.deleteItemAsync(chunkKey(key, i), OPTIONS)
  } catch {
    throw new SecureStorageError()
  }
}

/** Returns the stored value, or `null` when absent or incomplete/corrupt. */
export async function secureGet(key: string): Promise<string | null> {
  try {
    const n = await readCount(key)
    if (n === 0) return null
    let value = ''
    for (let i = 0; i < n; i++) {
      const part = await SecureStore.getItemAsync(chunkKey(key, i), OPTIONS)
      if (part === null) return null // incomplete: treat as absent
      value += part
    }
    return value
  } catch {
    throw new SecureStorageError()
  }
}

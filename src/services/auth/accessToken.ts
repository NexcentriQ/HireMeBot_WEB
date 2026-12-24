import { AuthServiceError } from '@/features/auth/types'

/**
 * Indirection between the API clients and the session, so the clients stay
 * free of native-module imports and unit-testable. `session.ts` registers the
 * real provider at app start; tests register their own.
 */
export type AccessTokenProvider = () => Promise<string | null>

let provider: AccessTokenProvider = async () => null

export function setAccessTokenProvider(next: AccessTokenProvider): void {
  provider = next
}

/**
 * Cognito ACCESS token for `Authorization: Bearer …` (never the ID token), or
 * `null` when signed out. Rejects with `AuthServiceError('NETWORK')` when the
 * token could not be renewed because the network is unavailable. Do not log or persist.
 */
export function getAccessToken(): Promise<string | null> {
  return provider()
}

export function isNetworkAuthError(err: unknown): boolean {
  return err instanceof AuthServiceError && err.code === 'NETWORK'
}

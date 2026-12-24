import { getAppConfig } from '@/config/env'
import { secureDelete, secureGet, secureSet } from '@/services/storage/secureStorage'
import { setAccessTokenProvider } from './accessToken'
import { authorizeWithGoogle, endHostedSession } from './cognitoOAuth'
import { SessionManager } from './sessionManager'

/**
 * The app-wide Cognito session. Everything that needs an access token (the API
 * clients, via `accessToken.ts`) or the signed-in identity goes through this
 * single instance, so there is exactly one refresh pipeline and one place that
 * owns credentials.
 */
export const session = new SessionManager({
  getConfig: getAppConfig,
  storage: { get: secureGet, set: secureSet, delete: secureDelete },
  authorize: authorizeWithGoogle,
  endHostedSession
})

setAccessTokenProvider(() => session.getAccessToken())

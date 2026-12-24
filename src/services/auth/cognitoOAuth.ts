import * as AuthSession from 'expo-auth-session'
import * as Crypto from 'expo-crypto'
import * as WebBrowser from 'expo-web-browser'
import type { AppConfig } from '@/config/envRules'
import { AuthServiceError } from '@/features/auth/types'
import { AUTH_MESSAGES, oauthCallbackError } from './authErrors'
import { cognitoEndpoints } from './tokenEndpoint'
import type { AuthorizationResult } from './sessionManager'

/** Must match the scopes allowed on the Cognito mobile app client. */
export const COGNITO_OAUTH_SCOPES = ['openid', 'email']

function randomNonce(): string {
  return Array.from(Crypto.getRandomBytes(16), (b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Starts "Continue with Google" through the Cognito Hosted UI.
 *
 * - External system browser (ASWebAuthenticationSession / Chrome Custom Tabs).
 *   Google sign-in never happens inside an embedded WebView.
 * - Authorization Code flow with PKCE (S256); `AuthRequest` generates the
 *   verifier/challenge and a random `state`, and rejects a returned `state`
 *   that does not match (cross-site request forgery / replayed callbacks).
 * - A random `nonce` is sent and later checked against the ID token.
 * - The redirect URI is the exact custom-scheme URI registered on the Cognito
 *   app client (`<scheme>://oauthredirect`).
 *
 * Only a callback belonging to THIS pending request is ever accepted: the
 * authorization code is read from the result of `promptAsync`, never from the
 * router, so a code in an arbitrary deep link is ignored.
 */
export async function authorizeWithGoogle(config: AppConfig): Promise<AuthorizationResult> {
  const endpoints = cognitoEndpoints(config.cognito.domain)
  const nonce = randomNonce()

  const request = new AuthSession.AuthRequest({
    clientId: config.cognito.clientId,
    redirectUri: config.cognito.redirectSignIn,
    scopes: COGNITO_OAUTH_SCOPES,
    responseType: AuthSession.ResponseType.Code,
    usePKCE: true,
    codeChallengeMethod: AuthSession.CodeChallengeMethod.S256,
    extraParams: { identity_provider: 'Google', nonce }
  })

  let result: AuthSession.AuthSessionResult
  try {
    // Only the authorization endpoint is needed here: the code exchange happens in tokenEndpoint.ts.
    result = await request.promptAsync({ authorizationEndpoint: endpoints.authorization })
  } catch {
    throw new AuthServiceError('GOOGLE_SIGN_IN_FAILED', AUTH_MESSAGES.googleFailed)
  }

  switch (result.type) {
    case 'cancel':
    case 'dismiss':
      throw new AuthServiceError('GOOGLE_CANCELLED', AUTH_MESSAGES.cancelled)
    case 'locked':
      throw new AuthServiceError('SIGN_IN_IN_PROGRESS', AUTH_MESSAGES.inProgress)
    case 'error':
      throw oauthCallbackError(result.error?.code ?? result.params.error ?? 'error', result.params.error_description)
    case 'success': {
      const code = result.params.code
      if (!code || !request.codeVerifier) throw new AuthServiceError('GOOGLE_SIGN_IN_FAILED', AUTH_MESSAGES.googleFailed)
      return { code, codeVerifier: request.codeVerifier, nonce, redirectUri: config.cognito.redirectSignIn }
    }
    default:
      throw new AuthServiceError('GOOGLE_SIGN_IN_FAILED', AUTH_MESSAGES.googleFailed)
  }
}

/**
 * Ends the Cognito Hosted UI session in the system browser. Without this the
 * browser's Cognito cookie would let the next "Continue with Google" sign in
 * silently as the same student, so switching accounts would be impossible.
 */
export async function endHostedSession(config: AppConfig): Promise<void> {
  const { endSession } = cognitoEndpoints(config.cognito.domain)
  const params = new URLSearchParams({
    client_id: config.cognito.clientId,
    logout_uri: config.cognito.redirectSignOut
  })
  await WebBrowser.openAuthSessionAsync(`${endSession}?${params.toString()}`, config.cognito.redirectSignOut)
}

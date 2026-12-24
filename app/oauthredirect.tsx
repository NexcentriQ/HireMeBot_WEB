import { useEffect } from 'react'
import { usePathname, useRouter } from 'expo-router'
import { SplashScreen } from '@/components/common/SplashScreen'
import { session } from '@/services/auth/session'

/**
 * Landing route for the OAuth redirect URI (`<scheme>://oauthredirect`).
 *
 * The authorization code in this URL is consumed by the pending sign-in in
 * `cognitoOAuth.ts` (via expo-auth-session), never by this screen. This route
 * only exists so the redirect doesn't land on "not found": it shows a spinner
 * while the sign-in finishes, and returns to the start screen when nothing is
 * pending (a stale or replayed redirect) or the sign-in has ended in an error.
 */
export default function OAuthRedirect() {
  const router = useRouter()
  const pathname = usePathname()

  useEffect(() => {
    if (pathname !== '/oauthredirect') return
    // The sign-in screen navigates itself on success. Wait for it; fall back to "/" afterwards.
    const timer = setInterval(() => {
      if (!session.isSigningIn()) {
        clearInterval(timer)
        router.replace('/')
      }
    }, 400)
    return () => clearInterval(timer)
  }, [pathname, router])

  return <SplashScreen />
}

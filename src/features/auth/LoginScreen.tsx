import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useSingleFlight } from '@/hooks/useSingleFlight'
import { Logo } from '@/components/common/Logo'
import { GoogleIcon } from '@/components/common/GoogleIcon'
import { Button } from '@/components/ui/Button'
import { Banner } from '@/components/ui/Notice'
import { LinkText } from '@/components/ui/LinkText'
import { Text } from '@/components/ui/Text'
import { useAuth } from '@/providers/AuthProvider'
import { spacing } from '@/theme/tokens'
import { routeForAccount } from './account'
import { AuthLayout } from './AuthLayout'
import { guardGuestOnly } from './guards'
import { useLegalDialog } from './LegalDialogs'
import { RouteGuard, useGuardInput } from './RouteGuard'
import { isSafeReturnPath } from './redirectIntent'
import type { SignInFlow } from './types'

/**
 * One button serves new and returning students: after Google, the backend
 * (`GET /auth/me`) decides between the dashboard and the signup form. "Sign Up"
 * therefore starts the same Google flow.
 *
 * This screen navigates itself after a successful sign-in (so a remembered
 * deep link survives). Until then, `busy` keeps the guest guard from racing it.
 */
export function LoginScreen() {
  const router = useRouter()
  const params = useLocalSearchParams<{ from?: string | string[] }>()
  const { loginWithGoogle, notice, dismissNotice } = useAuth()
  const guard = useGuardInput()
  const [busy, setBusy] = useState<SignInFlow | null>(null)
  const [error, setError] = useState<string | null>(null)
  const legal = useLegalDialog()
  const gate = useSingleFlight()

  // Set by the student guard when a signed-out user opened a protected screen. Never trusted unchecked.
  const from = Array.isArray(params.from) ? params.from[0] : params.from
  const returnTo = isSafeReturnPath(from) ? from : null

  async function handleGoogle(flow: SignInFlow) {
    if (!gate.tryAcquire()) return
    setError(null)
    setBusy(flow)
    try {
      const result = await loginWithGoogle({ flow, returnTo: flow === 'login' ? returnTo : null })
      router.replace(routeForAccount(result.account, result.returnTo) as never)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong while signing in. Please try again.')
      gate.release()
      setBusy(null)
    }
  }

  const decision = busy ? ({ type: 'allow' } as const) : guardGuestOnly(guard)

  return (
    <RouteGuard decision={decision}>
      <AuthLayout>
        <View style={styles.center}>
          <Logo size={72} tagline={false} />
          <Text tone="muted" align="center" style={styles.tagline}>
            Track your job applications towards a brighter future
          </Text>

          <View style={styles.actions}>
            {notice ? (
              <Banner tone="info" onDismiss={dismissNotice} testID="session-notice">
                {notice}
              </Banner>
            ) : null}
            {error ? (
              <Text tone="destructive" variant="small" align="center" accessibilityRole="alert" testID="login-error">
                {error}
              </Text>
            ) : null}
            <Button
              label="Continue with Google"
              variant="outline"
              size="lg"
              fullWidth
              icon={<GoogleIcon />}
              loading={busy === 'login'}
              disabled={busy === 'signup'}
              onPress={() => void handleGoogle('login')}
              testID="continue-with-google"
            />
            <Text variant="small" tone="muted" align="center">
              Don’t have an account?{' '}
              <LinkText disabled={busy !== null} onPress={() => void handleGoogle('signup')}>
                Sign Up
              </LinkText>
            </Text>
          </View>
        </View>

        <Text variant="caption" tone="muted" align="center">
          By continuing you agree to our <LinkText onPress={() => legal.open('terms')}>Terms of Service</LinkText> and{' '}
          <LinkText onPress={() => legal.open('privacy')}>Privacy Policy</LinkText>.
        </Text>
        {legal.dialog}
      </AuthLayout>
    </RouteGuard>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.lg },
  tagline: { maxWidth: 280, fontSize: 16, lineHeight: 22 },
  actions: { alignSelf: 'stretch', gap: spacing.md, marginTop: spacing.xxl }
})

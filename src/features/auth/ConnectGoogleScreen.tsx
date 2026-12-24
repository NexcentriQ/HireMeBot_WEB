import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { useRouter } from 'expo-router'
import { ArrowLeft, ShieldCheck } from 'lucide-react-native'
import { useSingleFlight } from '@/hooks/useSingleFlight'
import { GoogleIcon } from '@/components/common/GoogleIcon'
import { GraduateIllustration } from '@/components/common/GraduateIllustration'
import { LogoMark } from '@/components/common/Logo'
import { Button } from '@/components/ui/Button'
import { Banner } from '@/components/ui/Notice'
import { Text } from '@/components/ui/Text'
import { useAuth } from '@/providers/AuthProvider'
import { useTheme } from '@/providers/ThemeProvider'
import { spacing } from '@/theme/tokens'
import { LOGIN_PATH, routeForAccount } from './account'
import { AuthLayout } from './AuthLayout'
import { guardInterruptedSignup } from './guards'
import { RouteGuard, useGuardInput } from './RouteGuard'

/**
 * Shown when the session ended in the middle of signup (refresh token
 * expired/revoked, or the API answered 401). The signup draft is kept; after
 * Continue with Google the lookup re-runs and, on SIGNUP_FORM, the draft is
 * restored for the same identity (STUDENT_AUTH_API.md §7).
 */
export function ConnectGoogleScreen() {
  const router = useRouter()
  const { colors } = useTheme()
  const { loginWithGoogle } = useAuth()
  const guard = useGuardInput()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const gate = useSingleFlight()

  async function handleContinue() {
    if (!gate.tryAcquire()) return
    setError(null)
    setBusy(true)
    try {
      const result = await loginWithGoogle({ flow: 'signup' })
      router.replace(routeForAccount(result.account) as never)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong while signing in. Please try again.')
      gate.release()
      setBusy(false)
    }
  }

  const decision = busy ? ({ type: 'allow' } as const) : guardInterruptedSignup(guard)

  return (
    <RouteGuard decision={decision}>
      <AuthLayout
        topBar={
          <Pressable
            onPress={() => router.replace(LOGIN_PATH as never)}
            accessibilityRole="button"
            accessibilityLabel="Back to login"
            hitSlop={8}
            style={styles.back}
          >
            <ArrowLeft size={22} color={colors.primary} />
          </Pressable>
        }
      >
        <View style={styles.center}>
          <LogoMark size={56} />
          <Text variant="title" accessibilityRole="header">
            Continue with Google
          </Text>
          <Text variant="small" tone="muted" align="center" style={styles.body}>
            Your session ended. Sign in with the same Google account to finish your registration — your details are saved.
          </Text>

          {error ? (
            <Banner tone="warning" testID="connect-error">
              {error}
            </Banner>
          ) : null}

          <Button
            label="Continue with Google"
            variant="outline"
            size="lg"
            fullWidth
            icon={<GoogleIcon />}
            loading={busy}
            onPress={() => void handleContinue()}
            testID="connect-google"
            style={styles.button}
          />

          <View style={styles.note}>
            <ShieldCheck size={16} color={colors.mutedForeground} />
            <Text variant="caption" tone="muted" style={styles.noteText}>
              Your email will be verified and linked to your HireMeBot account.
            </Text>
          </View>

          <View style={styles.art}>
            <GraduateIllustration width={220} />
          </View>
        </View>
      </AuthLayout>
    </RouteGuard>
  )
}

const styles = StyleSheet.create({
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', gap: spacing.md },
  body: { maxWidth: 300 },
  button: { marginTop: spacing.lg },
  note: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start', maxWidth: 300 },
  noteText: { flex: 1 },
  art: { marginTop: spacing.xxl }
})

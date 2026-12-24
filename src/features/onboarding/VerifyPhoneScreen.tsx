import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Redirect, useRouter } from 'expo-router'
import { ArrowLeft, ShieldCheck } from 'lucide-react-native'
import { useSingleFlight } from '@/hooks/useSingleFlight'
import { Button } from '@/components/ui/Button'
import { LinkText } from '@/components/ui/LinkText'
import { Text } from '@/components/ui/Text'
import { AuthLayout } from '@/features/auth/AuthLayout'
import { guardPendingRegistration } from '@/features/auth/guards'
import { RouteGuard, useGuardInput } from '@/features/auth/RouteGuard'
import { SIGNUP_PATH, routeForAccount } from '@/features/auth/account'
import { useAuth } from '@/providers/AuthProvider'
import { useTheme } from '@/providers/ThemeProvider'
import { AccountApiError } from '@/services/auth/studentAccountApi'
import {
  readOnboardingDraft,
  updateOnboardingPhoneStep,
  type OnboardingDraft
} from '@/services/storage/onboardingDraft'
import { radius, spacing } from '@/theme/tokens'
import { maskPhone } from '@/utils/phone'
import { setRegistrationFeedback } from './registrationFeedback'

type RegisterFailure = { message: string; requestId: string | null }

export function VerifyPhoneScreen() {
  const guard = useGuardInput()
  return (
    <RouteGuard decision={guardPendingRegistration(guard)}>
      <VerifyPhone />
    </RouteGuard>
  )
}

/**
 * Signup step 2: phone check, then registration.
 *
 * SMS verification does not exist yet in any environment (the phone service
 * is always "unavailable"), so this step explains that, lets the student
 * continue, and registers them. There is deliberately NO code-entry UI: a
 * code field with nothing behind it would be a fake OTP. When a real provider
 * exists, an OTP step is added here behind `phoneVerification.available`.
 *
 * Finishing the step calls `POST /api/v1/students/register` in the same
 * session. The backend stores the phone as NOT verified; no OTP value and no
 * "verified" flag is ever sent.
 */
function VerifyPhone() {
  const router = useRouter()
  const { colors } = useTheme()
  const { user, registerStudent } = useAuth()
  const [draft, setDraft] = useState<OnboardingDraft | null>(() => readOnboardingDraft(user?.userId))
  const [registering, setRegistering] = useState(false)
  const [failure, setFailure] = useState<RegisterFailure | null>(null)
  const gate = useSingleFlight()

  if (!draft) {
    // The draft expired or was cleared while this screen was open.
    return <Redirect href={SIGNUP_PATH as never} />
  }
  const phoneStepDone = draft.phoneStep !== 'pending'

  async function register(current: OnboardingDraft) {
    // One POST at a time: repeat presses are ignored while one is running.
    if (!gate.tryAcquire()) return
    setRegistering(true)
    setFailure(null)
    try {
      const account = await registerStudent({
        firstName: current.firstName,
        lastName: current.lastName,
        phoneNumber: current.phoneE164,
        acceptedTerms: true
      })
      router.replace(routeForAccount(account) as never)
    } catch (err) {
      gate.release()
      setRegistering(false)
      if (!(err instanceof AccountApiError)) {
        setFailure({ message: 'We couldn’t create your account. Please try again.', requestId: null })
        return
      }
      if (err.code === 'VALIDATION_FAILED' || err.code === 'NAME_ALREADY_REGISTERED') {
        // Back to the form with the backend's messages on the fields. Never auto-retried.
        setRegistrationFeedback({ message: err.message, fieldErrors: err.fieldErrors })
        router.replace(SIGNUP_PATH as never)
        return
      }
      if (err.isUnauthorized) return // The session ended (draft kept); the guards route to Continue with Google.
      setFailure({ message: err.message, requestId: err.requestId })
    }
  }

  function continueWithoutVerification() {
    // The phone stays unverified; the backend stores it as such.
    const next = updateOnboardingPhoneStep('deferred', user?.userId)
    if (!next) {
      setDraft(null)
      return
    }
    setDraft(next)
    void register(next)
  }

  return (
    <AuthLayout
      topBar={
        <Pressable
          onPress={() => router.replace(SIGNUP_PATH as never)}
          accessibilityRole="button"
          accessibilityLabel="Back to signup"
          hitSlop={8}
          style={styles.back}
        >
          <ArrowLeft size={22} color={colors.primary} />
        </Pressable>
      }
    >
      <View style={styles.center}>
        <View style={[styles.icon, { backgroundColor: colors.primarySoft }]}>
          <ShieldCheck size={32} color={colors.primary} />
        </View>
        <Text variant="title" accessibilityRole="header">
          Verify Your Phone
        </Text>

        {phoneStepDone ? (
          <>
            <Text variant="small" tone="muted" align="center" style={styles.body} accessibilityLiveRegion="polite">
              {registering ? 'Creating your account…' : 'Your phone step is complete. Create your account to continue.'}
            </Text>
            {failure ? (
              <View accessibilityRole="alert" style={styles.body} testID="register-failure">
                <Text variant="small" tone="destructive" align="center">
                  {failure.message}
                </Text>
                {failure.requestId ? (
                  <Text variant="caption" tone="muted" align="center">
                    Reference: {failure.requestId}
                  </Text>
                ) : null}
              </View>
            ) : null}
            <Button
              label={failure ? 'Try again' : 'Create account'}
              size="lg"
              fullWidth
              loading={registering}
              onPress={() => void register(draft)}
              testID="create-account"
              style={styles.cta}
            />
          </>
        ) : (
          <>
            <Text variant="small" tone="muted" align="center" style={styles.body}>
              SMS verification isn’t available yet, so{' '}
              <Text variant="small" style={styles.strong}>
                {maskPhone(draft.phoneE164)}
              </Text>{' '}
              has not been verified. You can create your account now and verify your phone later.
            </Text>
            <Button
              label="Continue"
              size="lg"
              fullWidth
              loading={registering}
              onPress={continueWithoutVerification}
              testID="continue-unverified"
              style={styles.cta}
            />
          </>
        )}

        <Text variant="small" style={styles.change}>
          <LinkText onPress={() => router.replace(SIGNUP_PATH as never)}>Change Phone Number</LinkText>
        </Text>
      </View>
    </AuthLayout>
  )
}

const styles = StyleSheet.create({
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', gap: spacing.md, marginTop: spacing.xl },
  icon: { width: 64, height: 64, borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center' },
  body: { maxWidth: 320 },
  strong: { fontWeight: '600' },
  cta: { marginTop: spacing.xl },
  change: { marginTop: spacing.sm }
})

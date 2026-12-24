import { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useRouter } from 'expo-router'
import { parsePhoneNumberFromString } from 'libphonenumber-js'
import { Phone, User } from 'lucide-react-native'
import { useSingleFlight } from '@/hooks/useSingleFlight'
import { Logo } from '@/components/common/Logo'
import { Button } from '@/components/ui/Button'
import { Checkbox } from '@/components/ui/Checkbox'
import { LinkText } from '@/components/ui/LinkText'
import { TextField } from '@/components/ui/TextField'
import { Text } from '@/components/ui/Text'
import { AuthLayout } from '@/features/auth/AuthLayout'
import { guardSignupForm } from '@/features/auth/guards'
import { useLegalDialog } from '@/features/auth/LegalDialogs'
import { RouteGuard, useGuardInput } from '@/features/auth/RouteGuard'
import { VERIFY_PHONE_PATH } from '@/features/auth/account'
import { useAuth } from '@/providers/AuthProvider'
import { useTheme } from '@/providers/ThemeProvider'
import { readOnboardingDraft, saveOnboardingDraft } from '@/services/storage/onboardingDraft'
import { spacing } from '@/theme/tokens'
import { phoneErrorFor, signupSchema, toE164, type SignupFormValues } from '@/validation/signup'
import { getPhoneVerificationService } from './phoneVerification'
import { takeRegistrationFeedback, type RegistrationFeedback } from './registrationFeedback'

/**
 * V1 restriction: student signup is US-only. The country is pinned to `US` / `+1`
 * with no selector. To add countries later, reintroduce a picker backed by
 * `listCountries()` (src/features/onboarding/countries.ts) and expose it here.
 */
const SIGNUP_COUNTRY_CODE = 'US'
const SIGNUP_DIAL_CODE = '+1'

/** Backend field name → form field name. */
const SERVER_FIELD_TO_FORM: Record<string, keyof SignupFormValues> = {
  firstName: 'firstName',
  lastName: 'lastName',
  phoneNumber: 'phoneNumber',
  acceptedTerms: 'agreedToTerms'
}

/**
 * Backend messages that have no matching field (or no field errors at all) are
 * shown above the button; the rest go on their fields.
 */
function generalMessageFor(feedback: RegistrationFeedback | null): string | null {
  if (!feedback) return null
  const unmatched = feedback.fieldErrors.filter((e) => !SERVER_FIELD_TO_FORM[e.field]).map((e) => e.message)
  if (feedback.fieldErrors.length === 0 || unmatched.length > 0) {
    return unmatched.length > 0 ? unmatched.join(' ') : feedback.message
  }
  return null
}

/** Restores what this student already typed (coming back from Verify Phone, or after re-signing in). */
function initialValues(ownerSub: string | undefined): SignupFormValues {
  const draft = ownerSub ? readOnboardingDraft(ownerSub) : null
  return {
    firstName: draft?.firstName ?? '',
    lastName: draft?.lastName ?? '',
    countryCode: SIGNUP_COUNTRY_CODE,
    phoneNumber: draft ? (parsePhoneNumberFromString(draft.phoneE164)?.formatNational() ?? '') : '',
    agreedToTerms: (draft?.acceptedTerms ?? false) as unknown as true
  }
}

export function SignupScreen() {
  const guard = useGuardInput()
  return (
    <RouteGuard decision={guardSignupForm(guard)}>
      <SignupForm />
    </RouteGuard>
  )
}

function SignupForm() {
  const router = useRouter()
  const { colors } = useTheme()
  const { user, logout } = useAuth()
  const legal = useLegalDialog()
  const [submitting, setSubmitting] = useState(false)
  const gate = useSingleFlight()
  const [defaultValues] = useState(() => initialValues(user?.userId))
  const [feedback] = useState<RegistrationFeedback | null>(takeRegistrationFeedback)
  const [formError, setFormError] = useState<string | null>(() => generalMessageFor(feedback))

  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isValid, touchedFields }
  } = useForm<SignupFormValues>({ resolver: zodResolver(signupSchema), mode: 'onChange', defaultValues })

  const phoneValue = useWatch({ control, name: 'phoneNumber' })
  const phoneError =
    errors.phoneNumber?.message ?? (touchedFields.phoneNumber ? phoneErrorFor(SIGNUP_COUNTRY_CODE, phoneValue) : null)

  // Show the backend's messages on the matching fields.
  useEffect(() => {
    if (!feedback) return
    for (const fieldError of feedback.fieldErrors) {
      const field = SERVER_FIELD_TO_FORM[fieldError.field]
      if (field) setError(field, { type: 'server', message: fieldError.message })
    }
  }, [feedback, setError])

  async function onSubmit(values: SignupFormValues) {
    if (!user || !gate.tryAcquire()) return
    setFormError(null)
    const e164 = toE164(values.countryCode, values.phoneNumber)
    if (!e164) {
      setFormError('Please enter a valid phone number.')
      return
    }
    setSubmitting(true)
    try {
      // Short-lived draft bound to this Google identity (secure storage, 30 min).
      // Nothing is sent to the backend until the registration step.
      saveOnboardingDraft({
        ownerSub: user.userId,
        firstName: values.firstName,
        lastName: values.lastName,
        phoneE164: e164,
        acceptedTerms: values.agreedToTerms
      })
      const phoneVerification = getPhoneVerificationService()
      if (phoneVerification.available) await phoneVerification.sendCode(e164)
      router.push(VERIFY_PHONE_PATH as never)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not start registration.')
    } finally {
      gate.release()
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout>
      <View style={styles.logo}>
        <Logo size={56} />
      </View>

      <View style={styles.heading}>
        <Text variant="title" align="center" accessibilityRole="header">
          Create Your Account
        </Text>
        <Text variant="small" tone="muted" align="center">
          Join HireMeBot as a Student
        </Text>
      </View>

      <View style={styles.form}>
        <Controller
          control={control}
          name="firstName"
          render={({ field }) => (
            <TextField
              accessibilityLabel="First name"
              placeholder="First Name"
              icon={<User size={20} color={colors.mutedForeground} />}
              autoComplete="given-name"
              textContentType="givenName"
              autoCapitalize="words"
              returnKeyType="next"
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              error={errors.firstName?.message}
              testID="signup-first-name"
            />
          )}
        />
        <Controller
          control={control}
          name="lastName"
          render={({ field }) => (
            <TextField
              accessibilityLabel="Last name"
              placeholder="Last Name"
              icon={<User size={20} color={colors.mutedForeground} />}
              autoComplete="family-name"
              textContentType="familyName"
              autoCapitalize="words"
              returnKeyType="next"
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              error={errors.lastName?.message}
              testID="signup-last-name"
            />
          )}
        />
        <Controller
          control={control}
          name="phoneNumber"
          render={({ field }) => (
            <TextField
              accessibilityLabel="US phone number"
              placeholder="Enter phone number"
              icon={<Phone size={20} color={colors.mutedForeground} />}
              prefix={SIGNUP_DIAL_CODE}
              keyboardType="phone-pad"
              autoComplete="tel-national"
              textContentType="telephoneNumber"
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              error={phoneError}
              testID="signup-phone"
            />
          )}
        />
        <Text variant="caption" tone="muted" style={styles.hint}>
          HireMeBot is available for US phone numbers in V1.
        </Text>

        <Controller
          control={control}
          name="agreedToTerms"
          render={({ field }) => (
            <Checkbox
              checked={field.value as boolean}
              onChange={field.onChange}
              invalid={!!errors.agreedToTerms}
              accessibilityLabel="I agree to the Terms of Service and Privacy Policy"
              testID="signup-terms"
            >
              <Text variant="small">
                I agree to the <LinkText onPress={() => legal.open('terms')}>Terms of Service</LinkText> and{' '}
                <LinkText onPress={() => legal.open('privacy')}>Privacy Policy</LinkText>
              </Text>
            </Checkbox>
          )}
        />
        {errors.agreedToTerms ? (
          <Text variant="caption" tone="destructive" accessibilityRole="alert">
            {errors.agreedToTerms.message as string}
          </Text>
        ) : null}

        {formError ? (
          <Text variant="small" tone="destructive" accessibilityRole="alert" testID="signup-form-error">
            {formError}
          </Text>
        ) : null}

        <Button
          label="Continue"
          size="lg"
          fullWidth
          loading={submitting}
          disabled={!isValid}
          onPress={() => void handleSubmit(onSubmit)()}
          testID="signup-continue"
          style={styles.submit}
        />

        {/* The Gmail address comes from Cognito and is never typed in. */}
        <Text variant="small" tone="muted" align="center">
          {user?.email ? (
            <>
              Signing up as <Text variant="small" style={styles.strong}>{user.email}</Text>.{' '}
            </>
          ) : null}
          <LinkText onPress={() => void logout()}>Use a different Google account</LinkText>
        </Text>
      </View>
      {legal.dialog}
    </AuthLayout>
  )
}

const styles = StyleSheet.create({
  logo: { alignItems: 'center', marginTop: spacing.sm },
  heading: { marginTop: spacing.xxl, gap: spacing.xs },
  form: { marginTop: spacing.xxl, gap: spacing.lg },
  hint: { marginTop: -spacing.sm },
  submit: { marginTop: spacing.sm },
  strong: { fontWeight: '600' }
})

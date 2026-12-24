import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { useRouter } from 'expo-router'
import { AlertTriangle, Clock, ShieldAlert } from 'lucide-react-native'
import { useSingleFlight } from '@/hooks/useSingleFlight'
import { Button } from '@/components/ui/Button'
import { Text } from '@/components/ui/Text'
import { useAuth } from '@/providers/AuthProvider'
import { useTheme } from '@/providers/ThemeProvider'
import type { RestrictionCode } from '@/services/auth/studentAccountApi'
import { radius, spacing } from '@/theme/tokens'
import { routeForAccount, type AccountState } from './account'
import { AuthLayout } from './AuthLayout'
import { guardAccountStatus } from './guards'
import { RouteGuard, useGuardInput } from './RouteGuard'

type View_ = {
  icon: 'pending' | 'restricted' | 'error'
  title: string
  message: string
  requestId: string | null
  /** Offer "Check again" (re-runs GET /auth/me). */
  canRetry: boolean
  signOutLabel: string
}

const RESTRICTION_TITLES: Record<RestrictionCode, string> = {
  ACCOUNT_SUSPENDED: 'Account suspended',
  ACCOUNT_DELETED: 'Account unavailable',
  ACCOUNT_TYPE_MISMATCH: 'Not a student account',
  GOOGLE_ACCOUNT_REQUIRED: 'Use Continue with Google',
  EMAIL_NOT_VERIFIED: 'Email not verified',
  ACCOUNT_IDENTITY_CONFLICT: 'Account recovery needed'
}

/** Extra guidance shown under the backend's (display-safe) message. */
const RESTRICTION_HINTS: Partial<Record<RestrictionCode, string>> = {
  ACCOUNT_TYPE_MISMATCH: 'HireMeBot for students needs a student account. Try a different Google account.',
  EMAIL_NOT_VERIFIED: 'Try a different Google account with a verified email address.',
  ACCOUNT_IDENTITY_CONFLICT: 'Please contact HireMeBot support to recover access.'
}

export function viewFor(account: AccountState): View_ | null {
  switch (account.status) {
    case 'pending':
      return {
        icon: 'pending',
        title: 'Account pending',
        message: 'Your HireMeBot student account isn’t active yet. You’ll be able to use the dashboard as soon as it is.',
        requestId: null,
        canRetry: true,
        signOutLabel: 'Sign out'
      }
    case 'restricted': {
      const hint = RESTRICTION_HINTS[account.code]
      const differentAccount =
        account.code === 'ACCOUNT_TYPE_MISMATCH' ||
        account.code === 'EMAIL_NOT_VERIFIED' ||
        account.code === 'GOOGLE_ACCOUNT_REQUIRED'
      return {
        icon: 'restricted',
        title: RESTRICTION_TITLES[account.code],
        message: hint ? `${account.message} ${hint}` : account.message,
        requestId: account.requestId,
        canRetry: false,
        signOutLabel: differentAccount ? 'Use a different Google account' : 'Sign out'
      }
    }
    case 'error':
      return {
        icon: 'error',
        title: 'We couldn’t load your account',
        message: account.message,
        requestId: account.requestId,
        canRetry: true,
        signOutLabel: 'Sign out'
      }
    default:
      return null
  }
}

export function AccountStatusScreen() {
  const guard = useGuardInput()
  return (
    <RouteGuard decision={guardAccountStatus(guard)}>
      <AccountStatus />
    </RouteGuard>
  )
}

/**
 * Pending, restricted (403/409) and "account lookup failed" screens.
 * Restricted identities are never offered the signup form.
 */
function AccountStatus() {
  const router = useRouter()
  const { colors } = useTheme()
  const { account, refresh, logout } = useAuth()
  const [checking, setChecking] = useState(false)
  const gate = useSingleFlight()
  const view = viewFor(account)
  if (!view) return null

  async function checkAgain() {
    if (!gate.tryAcquire()) return
    setChecking(true)
    try {
      const snapshot = await refresh()
      router.replace(routeForAccount(snapshot.account) as never)
    } finally {
      gate.release()
      setChecking(false)
    }
  }

  const Icon = view.icon === 'pending' ? Clock : view.icon === 'restricted' ? ShieldAlert : AlertTriangle
  const tint = view.icon === 'pending' ? colors.primary : colors.destructive
  const tintBg = view.icon === 'pending' ? colors.primarySoft : colors.destructiveSoft

  return (
    <AuthLayout>
      <View style={styles.center}>
        <View style={[styles.icon, { backgroundColor: tintBg }]}>
          <Icon size={32} color={tint} />
        </View>
        <Text variant="heading" accessibilityRole="header" align="center">
          {view.title}
        </Text>
        <Text
          variant="small"
          tone="muted"
          align="center"
          style={styles.message}
          accessibilityRole={view.icon === 'pending' ? undefined : 'alert'}
          accessibilityLiveRegion="polite"
          testID="account-status-message"
        >
          {view.message}
        </Text>
        {view.requestId ? (
          <Text variant="caption" tone="muted">
            Reference: {view.requestId}
          </Text>
        ) : null}
        <View style={styles.actions}>
          {view.canRetry ? (
            <Button
              label={view.icon === 'error' ? 'Try again' : 'Check again'}
              size="lg"
              fullWidth
              loading={checking}
              onPress={() => void checkAgain()}
              testID="check-again"
            />
          ) : null}
          <Button
            label={view.signOutLabel}
            variant={view.canRetry ? 'outline' : 'default'}
            size="lg"
            fullWidth
            onPress={() => void logout()}
            testID="sign-out"
          />
        </View>
      </View>
    </AuthLayout>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  icon: { width: 64, height: 64, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  message: { maxWidth: 340 },
  actions: { alignSelf: 'stretch', gap: spacing.md, marginTop: spacing.xl }
})

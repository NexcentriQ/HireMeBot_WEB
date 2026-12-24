import { useState } from 'react'
import { Alert, Pressable, StyleSheet, View } from 'react-native'
import { useRouter } from 'expo-router'
import Constants from 'expo-constants'
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  ChevronRight,
  FileText,
  HelpCircle,
  LogOut,
  Mail,
  Palette,
  Pencil,
  Phone,
  Shield,
  User2,
  type LucideIcon
} from 'lucide-react-native'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ErrorCard } from '@/components/ui/Notice'
import { InfoDialog } from '@/components/ui/InfoDialog'
import { Screen } from '@/components/ui/Screen'
import { Skeleton } from '@/components/ui/Skeleton'
import { Text } from '@/components/ui/Text'
import { NOTIFICATIONS_PATH } from '@/features/auth/account'
import { usePullToRefresh } from '@/features/dashboard/usePullToRefresh'
import { useStudentDashboard } from '@/features/dashboard/useStudentDashboard'
import { useAuth } from '@/providers/AuthProvider'
import { useTheme, type ThemePreference } from '@/providers/ThemeProvider'
import { MIN_TOUCH_TARGET, radius, spacing } from '@/theme/tokens'
import type { StudentProfile } from '@/types/api'
import { extractMessage } from '@/utils/errorMessage'
import { fullNameOf, initialsOf, phoneOf } from './studentProfile'
import { useStudentProfile } from './useStudentProfile'

const THEME_LABEL: Record<ThemePreference, string> = { system: 'System', light: 'Light', dark: 'Dark' }
const THEME_ORDER: ThemePreference[] = ['system', 'light', 'dark']

type Dialog = 'edit' | 'help' | 'privacy' | 'terms'

const DIALOGS: Record<Dialog, { title: string; description: string }> = {
  edit: {
    title: 'Profile Editing Coming Soon',
    description: 'You’ll be able to update your profile information in a future HireMeBot release.'
  },
  help: {
    title: 'Help & Support Coming Soon',
    description: 'Dedicated help resources will be available in a future HireMeBot release.'
  },
  privacy: {
    title: 'Privacy Policy',
    description: 'The HireMeBot Privacy Policy is being finalized. A published version will be linked here soon.'
  },
  terms: {
    title: 'Terms of Service',
    description: 'The HireMeBot Terms of Service are being finalized. A published version will be linked here soon.'
  }
}

export function ProfileScreen() {
  const router = useRouter()
  const { preference, setPreference } = useTheme()
  // `useAuth` is used ONLY for the session (sign out). Identity shown here comes from
  // the backend student profile, never from the Cognito token.
  const { logout } = useAuth()
  const { profile, isLoading, isError, isInvalid, error, refetch } = useStudentProfile()
  const { refetch: refetchDashboard } = useStudentDashboard()
  const refreshControl = usePullToRefresh(refetchDashboard)
  const [dialog, setDialog] = useState<Dialog | null>(null)

  function cycleTheme() {
    setPreference(THEME_ORDER[(THEME_ORDER.indexOf(preference) + 1) % THEME_ORDER.length]!)
  }

  function confirmSignOut() {
    Alert.alert('Sign out?', 'You’ll need to continue with Google again to get back in.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: () => void logout() }
    ])
  }

  return (
    <Screen scroll refreshControl={refreshControl} testID="profile-screen">
      {isError ? (
        <ErrorCard title="Could not load your profile" message={extractMessage(error)} onRetry={refetch} testID="profile-error" />
      ) : isInvalid ? (
        <ErrorCard
          title="Profile details are unavailable"
          message="The server response did not include valid student details. Please try again."
          onRetry={refetch}
          testID="profile-invalid"
        />
      ) : isLoading || !profile ? (
        <ProfileSkeleton />
      ) : (
        <ProfileDetails profile={profile} onEdit={() => setDialog('edit')} />
      )}

      <Card padding={0} style={styles.settings}>
        <Text variant="subheading" accessibilityRole="header" style={styles.settingsTitle}>
          Account & Settings
        </Text>
        <SettingRow icon={Bell} label="Notifications" onPress={() => router.push(NOTIFICATIONS_PATH as never)} testID="setting-notifications" />
        <SettingRow
          icon={Palette}
          label="Theme"
          accessibilityLabel={`Theme: ${THEME_LABEL[preference]}`}
          accessibilityHint="Changes between system, light and dark"
          trailing={<Text variant="small" tone="muted">{THEME_LABEL[preference]}</Text>}
          onPress={cycleTheme}
          testID="setting-theme"
        />
        <SettingRow icon={HelpCircle} label="Help & Support" onPress={() => setDialog('help')} />
        <SettingRow icon={Shield} label="Privacy Policy" onPress={() => setDialog('privacy')} />
        <SettingRow icon={FileText} label="Terms of Service" onPress={() => setDialog('terms')} />
        <SettingRow icon={LogOut} label="Sign Out" danger last onPress={confirmSignOut} testID="setting-sign-out" />
      </Card>

      <Text variant="caption" tone="muted" align="center">
        HireMeBot {Constants.expoConfig?.version ? `v${Constants.expoConfig.version}` : ''}
      </Text>

      <InfoDialog
        open={dialog !== null}
        onClose={() => setDialog(null)}
        title={dialog ? DIALOGS[dialog].title : undefined}
        description={dialog ? DIALOGS[dialog].description : undefined}
      />
    </Screen>
  )
}

function ProfileDetails({ profile, onEdit }: { profile: StudentProfile; onEdit: () => void }) {
  const { colors } = useTheme()
  const fullName = fullNameOf(profile)
  const initials = initialsOf(profile)
  const phone = phoneOf(profile)

  return (
    <>
      <View style={styles.headerRow}>
        <View style={[styles.avatar, { backgroundColor: colors.primarySoft }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {initials ? (
            <Text variant="bodyStrong" tone="primary" style={styles.initials}>
              {initials}
            </Text>
          ) : (
            <User2 size={24} color={colors.primary} />
          )}
        </View>
        <View style={styles.flex}>
          <Text variant="bodyStrong" numberOfLines={1} accessibilityRole="header">
            {fullName || 'Student'}
          </Text>
          <Text variant="caption" tone="muted">
            Student
          </Text>
        </View>
        <Button label="Edit" size="sm" variant="outline" icon={<Pencil size={14} color={colors.foreground} />} onPress={onEdit} testID="edit-profile" />
      </View>

      <Card>
        <Text variant="subheading" accessibilityRole="header" style={styles.cardTitle}>
          Personal Information
        </Text>
        <View style={styles.infoList}>
          <InfoRow icon={User2} label="First Name" value={textOrNull(profile.firstName)} />
          <InfoRow icon={User2} label="Last Name" value={textOrNull(profile.lastName)} />
          <InfoRow icon={Mail} label="Email" value={textOrNull(profile.email)} />
          <InfoRow
            icon={Phone}
            label="Phone Number"
            value={phone}
            // Reflects the backend's phoneVerified flag, and only appears when a phone exists.
            trailing={phone ? <VerificationBadge verified={profile.phoneVerified} /> : undefined}
          />
        </View>
      </Card>
    </>
  )
}

function textOrNull(value: string): string | null {
  return value.trim() === '' ? null : value
}

function VerificationBadge({ verified }: { verified: boolean }) {
  const { colors } = useTheme()
  const Icon = verified ? CheckCircle2 : AlertCircle
  const color = verified ? colors.success : colors.warning
  return (
    <View style={styles.badge} accessible accessibilityLabel={verified ? 'Phone verified' : 'Phone not verified'}>
      <Icon size={16} color={color} />
      <Text variant="caption" style={{ color, fontWeight: '700' }}>
        {verified ? 'Verified' : 'Not Verified'}
      </Text>
    </View>
  )
}

function InfoRow({ icon: Icon, label, value, trailing }: { icon: LucideIcon; label: string; value: string | null; trailing?: React.ReactNode }) {
  const { colors } = useTheme()
  return (
    <View style={styles.infoRow}>
      <Icon size={16} color={colors.mutedForeground} />
      <View style={styles.flex}>
        <Text variant="caption" tone="muted">
          {label}
        </Text>
        <Text variant="small" tone={value === null ? 'muted' : 'default'} style={styles.infoValue} numberOfLines={1}>
          {value ?? 'Not available'}
        </Text>
      </View>
      {trailing}
    </View>
  )
}

function SettingRow({
  icon: Icon,
  label,
  trailing,
  danger = false,
  last = false,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  testID
}: {
  icon: LucideIcon
  label: string
  trailing?: React.ReactNode
  danger?: boolean
  last?: boolean
  onPress: () => void
  accessibilityLabel?: string
  accessibilityHint?: string
  testID?: string
}) {
  const { colors } = useTheme()
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      testID={testID}
      style={({ pressed }) => [
        styles.settingRow,
        { borderTopColor: colors.border, backgroundColor: pressed ? colors.accent : 'transparent' },
        last && { borderBottomLeftRadius: radius.xxl, borderBottomRightRadius: radius.xxl }
      ]}
    >
      <Icon size={16} color={danger ? colors.destructive : colors.mutedForeground} />
      <Text variant="small" tone={danger ? 'destructive' : 'default'} style={styles.settingLabel}>
        {label}
      </Text>
      {trailing}
      <ChevronRight size={16} color={colors.mutedForeground} />
    </Pressable>
  )
}

function ProfileSkeleton() {
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel="Loading profile" style={styles.skeleton} testID="profile-skeleton">
      <View style={styles.headerRow}>
        <Skeleton width={56} height={56} rounded={28} />
        <View style={styles.flex}>
          <Skeleton width={128} height={16} />
        </View>
      </View>
      <Skeleton height={208} rounded={radius.xxl} />
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  avatar: { width: 56, height: 56, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  initials: { fontSize: 16 },
  cardTitle: { marginBottom: spacing.md },
  infoList: { gap: spacing.md },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  infoValue: { fontWeight: '600' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  settings: { overflow: 'hidden' },
  settingsTitle: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.sm },
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, minHeight: MIN_TOUCH_TARGET + 4, borderTopWidth: StyleSheet.hairlineWidth },
  settingLabel: { flex: 1, fontWeight: '600' },
  skeleton: { gap: spacing.lg }
})

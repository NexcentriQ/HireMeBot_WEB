import { Pressable, StyleSheet, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Bell, RefreshCw, User2 } from 'lucide-react-native'
import { Text } from '@/components/ui/Text'
import { NOTIFICATIONS_PATH, PROFILE_PATH } from '@/features/auth/account'
import { fullNameOf, initialsOf } from '@/features/profile/studentProfile'
import { useTheme } from '@/providers/ThemeProvider'
import type { StudentProfile } from '@/types/api'
import { MAX_CONTENT_WIDTH, MIN_TOUCH_TARGET, radius, spacing } from '@/theme/tokens'

export function greetingFor(now: Date): string {
  const h = now.getHours()
  if (h < 12) return 'Good morning'
  if (h < 18) return 'Good afternoon'
  return 'Good evening'
}

type DashboardHeaderProps = {
  /** Name fields from the dashboard's `data.student`; null while loading / on error / if malformed. */
  profile?: Pick<StudentProfile, 'firstName' | 'lastName'> | null
  now?: Date
  onRefresh: () => void
  refreshing: boolean
}

export function DashboardHeader({ profile, now = new Date(), onRefresh, refreshing }: DashboardHeaderProps) {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { colors } = useTheme()
  const firstName = profile?.firstName.trim()
  const initials = profile ? initialsOf(profile) : ''
  const fullName = profile ? fullNameOf(profile) : ''

  return (
    <View
      style={[styles.bar, { paddingTop: insets.top + spacing.sm, backgroundColor: colors.background, borderBottomColor: colors.border }]}
    >
      <View style={styles.inner}>
        <View style={styles.titles}>
          <Text variant="caption" tone="muted" numberOfLines={1} testID="greeting">
            {firstName ? `${greetingFor(now)}, ${firstName}!` : 'Welcome back!'}
          </Text>
          <Text variant="heading" accessibilityRole="header">
            Dashboard
          </Text>
        </View>
        <View style={styles.actions}>
          <Pressable
            onPress={onRefresh}
            disabled={refreshing}
            accessibilityRole="button"
            accessibilityLabel="Refresh dashboard"
            accessibilityState={{ disabled: refreshing, busy: refreshing }}
            style={[styles.iconButton, refreshing && styles.dim]}
            testID="refresh-dashboard"
          >
            <RefreshCw size={18} color={colors.mutedForeground} />
          </Pressable>
          <Pressable
            onPress={() => router.push(NOTIFICATIONS_PATH as never)}
            accessibilityRole="button"
            accessibilityLabel="Notifications"
            style={styles.iconButton}
            testID="open-notifications"
          >
            <Bell size={20} color={colors.mutedForeground} />
          </Pressable>
          <Pressable
            onPress={() => router.push(PROFILE_PATH as never)}
            accessibilityRole="button"
            accessibilityLabel={fullName ? `${fullName}, open profile` : 'Open profile'}
            style={[styles.avatarHit]}
            testID="open-profile"
          >
            <View style={[styles.avatar, { backgroundColor: colors.primarySoft }]}>
              {initials ? (
                <Text variant="small" tone="primary" style={styles.initials}>
                  {initials}
                </Text>
              ) : (
                <User2 size={16} color={colors.primary} />
              )}
            </View>
          </Pressable>
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  bar: { borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: spacing.md, paddingHorizontal: spacing.lg },
  inner: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  titles: { flex: 1 },
  actions: { flexDirection: 'row', alignItems: 'center' },
  iconButton: { width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  dim: { opacity: 0.5 },
  avatarHit: { width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 36, height: 36, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  initials: { fontWeight: '700' }
})

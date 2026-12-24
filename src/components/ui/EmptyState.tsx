import { StyleSheet, View } from 'react-native'
import type { LucideIcon } from 'lucide-react-native'
import { useTheme } from '@/providers/ThemeProvider'
import { radius, spacing } from '@/theme/tokens'
import { Text } from './Text'

type EmptyStateProps = {
  icon?: LucideIcon
  title: string
  description?: string
  children?: React.ReactNode
}

export function EmptyState({ icon: Icon, title, description, children }: EmptyStateProps) {
  const { colors } = useTheme()
  return (
    <View style={styles.wrap} accessibilityRole="summary">
      {Icon ? (
        <View style={[styles.icon, { backgroundColor: colors.muted }]}>
          <Icon size={26} color={colors.mutedForeground} />
        </View>
      ) : null}
      <Text variant="bodyStrong" align="center">
        {title}
      </Text>
      {description ? (
        <Text variant="small" tone="muted" align="center" style={styles.description}>
          {description}
        </Text>
      ) : null}
      {children ? <View style={styles.actions}>{children}</View> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingVertical: spacing.xxxl, paddingHorizontal: spacing.xl, gap: spacing.sm },
  icon: { width: 56, height: 56, borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  description: { maxWidth: 320 },
  actions: { marginTop: spacing.lg, alignSelf: 'stretch' }
})

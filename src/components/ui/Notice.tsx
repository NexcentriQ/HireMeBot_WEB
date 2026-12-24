import { StyleSheet, View } from 'react-native'
import { AlertTriangle, Info, RefreshCw } from 'lucide-react-native'
import { useTheme } from '@/providers/ThemeProvider'
import { radius, spacing } from '@/theme/tokens'
import { Button } from './Button'
import { Text } from './Text'

type ErrorCardProps = {
  title: string
  message: string
  onRetry?: () => void
  retryLabel?: string
  /** Optional second action (e.g. "Back"). */
  secondary?: { label: string; onPress: () => void }
  testID?: string
}

/** Blocking failure with nothing to show instead (never substitutes placeholder data). */
export function ErrorCard({ title, message, onRetry, retryLabel = 'Retry', secondary, testID }: ErrorCardProps) {
  const { colors } = useTheme()
  return (
    <View
      testID={testID}
      accessibilityRole="alert"
      style={[styles.card, { borderColor: colors.destructiveBorder, backgroundColor: colors.destructiveSubtle }]}
    >
      <View style={styles.row}>
        <View style={[styles.iconBox, { backgroundColor: colors.destructiveSoft }]}>
          <AlertTriangle size={20} color={colors.destructive} />
        </View>
        <View style={styles.flex}>
          <Text variant="bodyStrong">{title}</Text>
          <Text variant="caption" tone="muted" style={styles.message}>
            {message}
          </Text>
        </View>
      </View>
      {onRetry || secondary ? (
        <View style={styles.actions}>
          {secondary ? <Button size="sm" variant="outline" label={secondary.label} onPress={secondary.onPress} /> : null}
          {onRetry ? <Button size="sm" label={retryLabel} onPress={onRetry} /> : null}
        </View>
      ) : null}
    </View>
  )
}

type BannerProps = {
  tone?: 'warning' | 'info'
  children: React.ReactNode
  actionLabel?: string
  onAction?: () => void
  actionBusy?: boolean
  onDismiss?: () => void
  testID?: string
}

/** Non-blocking notice: stale data after a failed refresh, "session expired", etc. */
export function Banner({ tone = 'warning', children, actionLabel, onAction, actionBusy, onDismiss, testID }: BannerProps) {
  const { colors } = useTheme()
  const Icon = tone === 'warning' ? AlertTriangle : Info
  const accent = tone === 'warning' ? colors.warning : colors.primary
  return (
    <View
      testID={testID}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[
        styles.banner,
        {
          borderColor: tone === 'warning' ? colors.warningBorder : colors.primaryBorder,
          backgroundColor: tone === 'warning' ? colors.warningSubtle : colors.primarySubtle
        }
      ]}
    >
      <Icon size={16} color={accent} />
      <View style={styles.flex}>{typeof children === 'string' ? <Text variant="caption">{children}</Text> : children}</View>
      {onAction && actionLabel ? (
        <Button
          size="sm"
          variant="outline"
          label={actionLabel}
          onPress={onAction}
          loading={actionBusy}
          icon={actionBusy ? undefined : <RefreshCw size={12} color={colors.foreground} />}
        />
      ) : null}
      {onDismiss ? <Button size="sm" variant="ghost" label="Dismiss" onPress={onDismiss} /> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.xxl, padding: spacing.lg, gap: spacing.md },
  row: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  iconBox: { width: 40, height: 40, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  message: { marginTop: spacing.xs },
  actions: { flexDirection: 'row', gap: spacing.sm, alignSelf: 'flex-end' },
  banner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderWidth: 1, borderRadius: radius.lg, paddingHorizontal: spacing.md, paddingVertical: spacing.sm }
})

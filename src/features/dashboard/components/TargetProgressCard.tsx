import { StyleSheet, View } from 'react-native'
import { Card } from '@/components/ui/Card'
import { Text } from '@/components/ui/Text'
import { useTheme } from '@/providers/ThemeProvider'
import { radius, spacing } from '@/theme/tokens'

type TargetProgressCardProps = {
  title: string
  submitted: number
  target: number
  remaining: number
  /**
   * Server-rounded percentage. Rendered verbatim in the label (115% stays 115%),
   * but the bar's visual width is clamped to 100%.
   */
  percent: number
  testID?: string
}

export function clampForBar(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0
  return Math.min(100, value)
}

export function TargetProgressCard({ title, submitted, target, remaining, percent, testID }: TargetProgressCardProps) {
  const { colors } = useTheme()
  const barWidth = clampForBar(percent)
  const label = `${Math.round(percent)}%`

  return (
    <Card style={styles.card} testID={testID}>
      <Text variant="subheading" numberOfLines={1}>
        {title}
      </Text>
      <View style={styles.values}>
        <Text variant="metric">{submitted.toLocaleString()}</Text>
        <Text variant="small" tone="muted" style={styles.of}>
          / {target.toLocaleString()}
        </Text>
      </View>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={`${title} progress`}
        accessibilityValue={{ min: 0, max: 100, now: Math.round(barWidth), text: label }}
        style={[styles.track, { backgroundColor: colors.muted }]}
      >
        <View style={[styles.fill, { width: `${barWidth}%`, backgroundColor: colors.primary }]} />
      </View>
      <View style={styles.footer}>
        <Text variant="caption" tone="muted">
          {remaining.toLocaleString()} remaining
        </Text>
        <Text variant="caption" style={styles.percent}>
          {label}
        </Text>
      </View>
    </Card>
  )
}

const styles = StyleSheet.create({
  card: { flex: 1, gap: spacing.md },
  values: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.xs, flexWrap: 'wrap' },
  of: { fontWeight: '500' },
  track: { height: 8, borderRadius: radius.full, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.full },
  footer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.xs },
  percent: { fontWeight: '700' }
})

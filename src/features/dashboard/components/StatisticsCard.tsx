import { Pressable, StyleSheet, View } from 'react-native'
import type { LucideIcon } from 'lucide-react-native'
import { Text } from '@/components/ui/Text'
import { useTheme } from '@/providers/ThemeProvider'
import { radius, spacing } from '@/theme/tokens'

type StatisticsCardProps = {
  icon: LucideIcon
  iconColor: string
  label: string
  /**
   * Preview tiles show a "Coming Soon" pill and NO number: the backend does not
   * return these figures yet, and placeholder values must never be rendered.
   */
  isPreview?: boolean
  onPress?: () => void
  testID?: string
}

export function StatisticsCard({ icon: Icon, iconColor, label, isPreview = false, onPress, testID }: StatisticsCardProps) {
  const { colors } = useTheme()
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${label}${isPreview ? ' — coming soon' : ''}`}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.85 : 1 }
      ]}
    >
      <Icon size={20} color={iconColor} />
      <Text variant="caption" style={styles.label} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
        {label}
      </Text>
      {isPreview ? (
        <View style={[styles.pill, { backgroundColor: colors.primary }]} importantForAccessibility="no-hide-descendants">
          <Text variant="micro" tone="onPrimary" numberOfLines={1}>
            Coming Soon
          </Text>
        </View>
      ) : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    minHeight: 104,
    borderWidth: 1,
    borderRadius: radius.xxl,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm
  },
  label: { fontWeight: '600', textAlign: 'center' },
  pill: { borderRadius: radius.full, paddingHorizontal: spacing.sm, paddingVertical: 3 }
})

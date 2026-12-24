import { ScrollView, StyleSheet, View } from 'react-native'
import { Settings } from 'lucide-react-native'
import { Text } from '@/components/ui/Text'
import { useTheme } from '@/providers/ThemeProvider'
import { radius, spacing } from '@/theme/tokens'

/**
 * Shown instead of the app when the build's configuration is invalid (missing
 * API URL / Cognito ids, wrong environment, …). Nothing is requested from a
 * guessed backend. Problems name variables only, never values.
 */
export function ConfigErrorScreen({ problems }: { problems: readonly string[] }) {
  const { colors } = useTheme()
  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      accessibilityRole="alert"
    >
      <View style={[styles.icon, { backgroundColor: colors.destructiveSoft }]}>
        <Settings size={30} color={colors.destructive} />
      </View>
      <Text variant="title" align="center">
        This build is misconfigured
      </Text>
      <Text variant="small" tone="muted" align="center">
        HireMeBot can&apos;t start because its environment settings are missing or inconsistent. Please install an
        official build, or contact support if this keeps happening.
      </Text>
      <View style={[styles.list, { borderColor: colors.border, backgroundColor: colors.card }]}>
        {problems.map((problem) => (
          <Text key={problem} variant="caption" tone="muted">
            • {problem}
          </Text>
        ))}
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xxl, gap: spacing.md },
  icon: { width: 64, height: 64, borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center' },
  list: { alignSelf: 'stretch', borderWidth: 1, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.xs, marginTop: spacing.md }
})

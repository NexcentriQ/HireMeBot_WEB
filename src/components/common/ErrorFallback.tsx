import { StyleSheet, View, useColorScheme } from 'react-native'
import { AlertTriangle } from 'lucide-react-native'
import { Button } from '@/components/ui/Button'
import { Text } from '@/components/ui/Text'
import { palettes, radius, spacing } from '@/theme/tokens'

/**
 * Last-resort screen for an unexpected render error. It must work without any
 * provider (the failure may be inside one), so it reads the OS color scheme
 * directly and shows no technical detail: error text can contain URLs or data.
 */
export function ErrorFallback({ onRetry }: { onRetry: () => void }) {
  const colors = palettes[useColorScheme() === 'dark' ? 'dark' : 'light']
  return (
    <View style={[styles.root, { backgroundColor: colors.background }]} accessibilityRole="alert">
      <View style={[styles.icon, { backgroundColor: colors.destructiveSoft }]}>
        <AlertTriangle size={32} color={colors.destructive} />
      </View>
      <Text variant="title" align="center" style={{ color: colors.foreground }}>
        Something went wrong
      </Text>
      <Text variant="small" align="center" style={[styles.body, { color: colors.mutedForeground }]}>
        An unexpected error occurred. Please try again. If it keeps happening, restart the app.
      </Text>
      <Button label="Try again" onPress={onRetry} size="lg" style={styles.button} />
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xxl, gap: spacing.md },
  icon: { width: 64, height: 64, borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center' },
  body: { maxWidth: 320 },
  button: { marginTop: spacing.lg, alignSelf: 'stretch' }
})

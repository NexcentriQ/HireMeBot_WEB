import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { useTheme } from '@/providers/ThemeProvider'

/** Shown while the session is restored and the account is looked up. */
export function SplashScreen() {
  const { colors } = useTheme()
  return (
    <View
      testID="splash"
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading"
      style={[styles.root, { backgroundColor: colors.background }]}
    >
      <ActivityIndicator size="large" color={colors.primary} />
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center' }
})

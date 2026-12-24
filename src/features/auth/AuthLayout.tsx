import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { MountainBackdrop } from '@/components/common/MountainBackdrop'
import { ThemeToggle } from '@/components/common/ThemeToggle'
import { useTheme } from '@/providers/ThemeProvider'
import { MAX_CONTENT_WIDTH, spacing } from '@/theme/tokens'

type AuthLayoutProps = {
  children: React.ReactNode
  /** Leading control in the top row (e.g. a back button). */
  topBar?: React.ReactNode
  showMountain?: boolean
}

/** Focused full-screen layout shared by the sign-in / onboarding screens. */
export function AuthLayout({ children, topBar, showMountain = true }: AuthLayoutProps) {
  const { colors } = useTheme()
  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.root, { backgroundColor: colors.background }]}>
      {showMountain ? <MountainBackdrop /> : null}
      <View style={styles.topRow}>
        <View>{topBar}</View>
        <ThemeToggle />
      </View>
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.column}>{children}</View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingTop: spacing.sm, minHeight: 48 },
  scroll: { flexGrow: 1 },
  column: { flex: 1, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', paddingHorizontal: spacing.xxl, paddingTop: spacing.xl, paddingBottom: spacing.xxxl }
})

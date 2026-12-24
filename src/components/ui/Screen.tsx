import { ScrollView, StyleSheet, View, type RefreshControlProps, type StyleProp, type ViewStyle } from 'react-native'
import { SafeAreaView, type Edge } from 'react-native-safe-area-context'
import { useTheme } from '@/providers/ThemeProvider'
import { MAX_CONTENT_WIDTH, spacing } from '@/theme/tokens'

type ScreenProps = {
  children: React.ReactNode
  /** Wrap content in a ScrollView. */
  scroll?: boolean
  /** Safe-area edges to pad. Native headers/tab bars already cover top/bottom. */
  edges?: readonly Edge[]
  /** Pull-to-refresh control (scroll screens only). */
  refreshControl?: React.ReactElement<RefreshControlProps>
  /** Standard 16pt horizontal/vertical padding. */
  padded?: boolean
  contentStyle?: StyleProp<ViewStyle>
  testID?: string
  /** Pinned above the scrolling content (custom headers). */
  header?: React.ReactNode
}

/**
 * Safe-area aware screen shell: themed background, content column capped to a
 * readable width on tablets, keyboard-friendly scrolling.
 */
export function Screen({
  children,
  scroll = false,
  edges = ['left', 'right'],
  refreshControl,
  padded = true,
  contentStyle,
  testID,
  header
}: ScreenProps) {
  const { colors } = useTheme()
  const inner = [styles.column, padded && styles.padded, contentStyle]
  return (
    <SafeAreaView edges={edges} style={[styles.root, { backgroundColor: colors.background }]} testID={testID}>
      {header}
      {scroll ? (
        <ScrollView
          refreshControl={refreshControl}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={inner}>{children}</View>
        </ScrollView>
      ) : (
        <View style={[styles.flex, inner]}>{children}</View>
      )}
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  column: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  padded: { paddingHorizontal: spacing.lg, paddingVertical: spacing.lg, gap: spacing.lg }
})

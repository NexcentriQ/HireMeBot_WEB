import { Modal, Pressable, StyleSheet, View } from 'react-native'
import { Sparkles } from 'lucide-react-native'
import { useTheme } from '@/providers/ThemeProvider'
import { radius, spacing } from '@/theme/tokens'
import { Button } from './Button'
import { Text } from './Text'

type InfoDialogProps = {
  open: boolean
  onClose: () => void
  title?: string
  description?: string
  closeLabel?: string
}

/** "Coming in a future release" modal (also used for the placeholder policy links). */
export function InfoDialog({
  open,
  onClose,
  title = 'Coming in a Future Release',
  description = "This feature isn't available yet. We're working on bringing it to HireMeBot in an upcoming release.",
  closeLabel = 'Got it'
}: InfoDialogProps) {
  const { colors } = useTheme()
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable
        style={[styles.backdrop, { backgroundColor: colors.overlay }]}
        onPress={onClose}
        accessibilityLabel="Close dialog"
        accessibilityRole="button"
      >
        {/* Swallow presses so tapping the card doesn't dismiss it. */}
        <Pressable
          accessible={false}
          style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
        >
          <View accessibilityViewIsModal style={styles.content}>
            <View style={[styles.icon, { backgroundColor: colors.primarySoft }]}>
              <Sparkles size={28} color={colors.primary} />
            </View>
            <Text variant="subheading" align="center" accessibilityRole="header" style={styles.title}>
              {title}
            </Text>
            <Text variant="small" tone="muted" align="center">
              {description}
            </Text>
            <Button label={closeLabel} onPress={onClose} size="lg" fullWidth style={styles.button} />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xxl },
  card: { width: '100%', maxWidth: 360, borderRadius: radius.xxl, borderWidth: 1, padding: spacing.xxl },
  content: { alignItems: 'center', gap: spacing.sm },
  icon: { width: 56, height: 56, borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center' },
  title: { marginTop: spacing.sm, fontSize: 18 },
  button: { marginTop: spacing.lg }
})

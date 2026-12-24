import { Pressable, StyleSheet, View } from 'react-native'
import { Check } from 'lucide-react-native'
import { useTheme } from '@/providers/ThemeProvider'
import { MIN_TOUCH_TARGET, radius, spacing } from '@/theme/tokens'

type CheckboxProps = {
  checked: boolean
  onChange: (checked: boolean) => void
  invalid?: boolean
  /** Spoken label; the visible text is rendered by `children`. */
  accessibilityLabel: string
  children?: React.ReactNode
  testID?: string
}

/** The whole row is the touch target (>= 44pt), not just the 22pt box. */
export function Checkbox({ checked, onChange, invalid = false, accessibilityLabel, children, testID }: CheckboxProps) {
  const { colors } = useTheme()
  return (
    <Pressable
      testID={testID}
      onPress={() => onChange(!checked)}
      accessibilityRole="checkbox"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked }}
      style={styles.row}
    >
      <View
        style={[
          styles.box,
          {
            borderColor: invalid ? colors.destructive : checked ? colors.primary : colors.border,
            backgroundColor: checked ? colors.primary : colors.card
          }
        ]}
      >
        {checked ? <Check size={14} color={colors.primaryForeground} strokeWidth={3} /> : null}
      </View>
      {children ? <View style={styles.content}>{children}</View> : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, minHeight: MIN_TOUCH_TARGET, paddingVertical: spacing.sm },
  box: { width: 22, height: 22, borderRadius: radius.sm - 2, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  content: { flex: 1 }
})

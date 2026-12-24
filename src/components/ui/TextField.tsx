import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native'
import { useTheme } from '@/providers/ThemeProvider'
import { MAX_FONT_SCALE, MIN_TOUCH_TARGET, radius, spacing } from '@/theme/tokens'
import { Text } from './Text'

export type TextFieldProps = Omit<TextInputProps, 'style'> & {
  /** Spoken name of the field (placeholders are not reliably announced). */
  accessibilityLabel: string
  /** Decorative leading icon. */
  icon?: React.ReactNode
  /** Fixed leading text such as a dial code. */
  prefix?: string
  /** Validation message; also marks the field invalid. */
  error?: string | null
}

export function TextField({ accessibilityLabel, icon, prefix, error, ...rest }: TextFieldProps) {
  const { colors } = useTheme()
  const invalid = !!error
  return (
    <View>
      <View
        style={[
          styles.group,
          { backgroundColor: colors.card, borderColor: invalid ? colors.destructive : colors.border }
        ]}
      >
        {icon ? <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>{icon}</View> : null}
        {prefix ? (
          <View style={[styles.prefix, { borderRightColor: colors.border }]}>
            <Text variant="bodyStrong">{prefix}</Text>
          </View>
        ) : null}
        <TextInput
          accessibilityLabel={accessibilityLabel}
          placeholderTextColor={colors.mutedForeground}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
          selectionColor={colors.primary}
          {...rest}
          style={[styles.input, { color: colors.foreground }]}
        />
      </View>
      {error ? (
        <Text variant="caption" tone="destructive" style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  group: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 52,
    borderRadius: radius.lg,
    borderWidth: 1,
    paddingHorizontal: spacing.lg
  },
  prefix: { paddingRight: spacing.md, borderRightWidth: StyleSheet.hairlineWidth, justifyContent: 'center', minHeight: MIN_TOUCH_TARGET - 16 },
  input: { flex: 1, fontSize: 16, paddingVertical: spacing.md },
  error: { marginTop: spacing.xs }
})

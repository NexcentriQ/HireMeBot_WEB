import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { useTheme } from '@/providers/ThemeProvider'
import { MIN_TOUCH_TARGET, radius, spacing } from '@/theme/tokens'
import { Text, type TextTone } from './Text'

export type ButtonVariant = 'default' | 'outline' | 'ghost' | 'destructive'
export type ButtonSize = 'sm' | 'md' | 'lg'

export type ButtonProps = {
  label: string
  onPress: () => void
  variant?: ButtonVariant
  size?: ButtonSize
  loading?: boolean
  disabled?: boolean
  /** Rendered before the label (an icon). Decorative: hidden from screen readers. */
  icon?: React.ReactNode
  accessibilityLabel?: string
  accessibilityHint?: string
  testID?: string
  style?: StyleProp<ViewStyle>
  /** Stretch to the width of the container. */
  fullWidth?: boolean
}

const HEIGHT: Record<ButtonSize, number> = { sm: 36, md: 44, lg: 52 }

/**
 * Pressable button. Always at least 44pt tall (small buttons extend their hit
 * area), exposes `busy`/`disabled` state to assistive technology, and ignores
 * presses while loading so a double tap can't submit twice.
 */
export function Button({
  label,
  onPress,
  variant = 'default',
  size = 'md',
  loading = false,
  disabled = false,
  icon,
  accessibilityLabel,
  accessibilityHint,
  testID,
  style,
  fullWidth = false
}: ButtonProps) {
  const { colors } = useTheme()
  const inactive = disabled || loading

  const palette = {
    default: { bg: colors.primary, border: colors.primary, tone: 'onPrimary' as TextTone },
    outline: { bg: colors.card, border: colors.border, tone: 'default' as TextTone },
    ghost: { bg: 'transparent', border: 'transparent', tone: 'default' as TextTone },
    destructive: { bg: colors.destructive, border: colors.destructive, tone: 'onPrimary' as TextTone }
  }[variant]

  const slop = Math.max(0, (MIN_TOUCH_TARGET - HEIGHT[size]) / 2)

  return (
    <Pressable
      testID={testID}
      onPress={inactive ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      hitSlop={slop > 0 ? { top: slop, bottom: slop, left: slop, right: slop } : undefined}
      style={({ pressed }) => [
        styles.base,
        {
          minHeight: HEIGHT[size],
          backgroundColor: palette.bg,
          borderColor: palette.border,
          opacity: inactive ? 0.6 : pressed ? 0.85 : 1,
          paddingHorizontal: size === 'sm' ? spacing.md : spacing.xl
        },
        fullWidth && styles.fullWidth,
        style
      ]}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={variant === 'default' || variant === 'destructive' ? colors.primaryForeground : colors.primary}
        />
      ) : icon ? (
        <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {icon}
        </View>
      ) : null}
      <Text variant={size === 'sm' ? 'small' : 'bodyStrong'} tone={palette.tone} style={styles.label}>
        {label}
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: 1
  },
  fullWidth: { alignSelf: 'stretch' },
  label: { fontWeight: '600' }
})

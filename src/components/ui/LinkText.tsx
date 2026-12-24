import { Text as RNText } from 'react-native'
import { useTheme } from '@/providers/ThemeProvider'
import { MAX_FONT_SCALE } from '@/theme/tokens'

/** Inline tappable text. Nest it inside a `Text` so it wraps with the sentence. */
export function LinkText({
  children,
  onPress,
  disabled,
  accessibilityLabel
}: {
  children: string
  onPress: () => void
  disabled?: boolean
  accessibilityLabel?: string
}) {
  const { colors } = useTheme()
  return (
    <RNText
      onPress={disabled ? undefined : onPress}
      accessibilityRole="link"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      maxFontSizeMultiplier={MAX_FONT_SCALE}
      style={{ color: colors.primary, fontWeight: '600', opacity: disabled ? 0.6 : 1 }}
    >
      {children}
    </RNText>
  )
}

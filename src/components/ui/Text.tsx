import { Text as RNText, type TextProps as RNTextProps, type TextStyle } from 'react-native'
import { useTheme } from '@/providers/ThemeProvider'
import { MAX_FONT_SCALE, typography, type Palette, type TypographyVariant } from '@/theme/tokens'

export type TextTone = 'default' | 'muted' | 'primary' | 'destructive' | 'success' | 'onPrimary' | 'warning'

export type TextProps = RNTextProps & {
  variant?: TypographyVariant
  tone?: TextTone
  align?: TextStyle['textAlign']
}

function colorFor(tone: TextTone, colors: Palette): string {
  switch (tone) {
    case 'muted':
      return colors.mutedForeground
    case 'primary':
      return colors.primary
    case 'destructive':
      return colors.destructive
    case 'success':
      return colors.success
    case 'warning':
      return colors.warning
    case 'onPrimary':
      return colors.primaryForeground
    default:
      return colors.foreground
  }
}

/** Themed text. Honors the OS font size setting up to `MAX_FONT_SCALE`. */
export function Text({ variant = 'body', tone = 'default', align, style, ...rest }: TextProps) {
  const { colors } = useTheme()
  return (
    <RNText
      maxFontSizeMultiplier={MAX_FONT_SCALE}
      {...rest}
      style={[typography[variant], { color: colorFor(tone, colors) }, align ? { textAlign: align } : null, style]}
    />
  )
}

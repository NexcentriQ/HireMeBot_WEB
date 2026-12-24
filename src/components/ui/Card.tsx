import { StyleSheet, View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native'
import { useTheme } from '@/providers/ThemeProvider'
import { radius, spacing } from '@/theme/tokens'

export type CardProps = ViewProps & {
  /** Inner padding. Defaults to the standard 16. */
  padding?: number
  style?: StyleProp<ViewStyle>
}

export function Card({ padding = spacing.lg, style, ...rest }: CardProps) {
  const { colors } = useTheme()
  return (
    <View
      {...rest}
      style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, padding }, style]}
    />
  )
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.xxl, borderWidth: 1 }
})

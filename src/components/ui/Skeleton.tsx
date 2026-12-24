import { View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native'
import { useTheme } from '@/providers/ThemeProvider'
import { radius } from '@/theme/tokens'

/**
 * Loading placeholder. Deliberately static (no shimmer) so it never competes
 * with OS reduce-motion settings; the parent announces "Loading…" once.
 */
export function Skeleton({
  width = '100%',
  height = 16,
  rounded = radius.md,
  style
}: {
  width?: DimensionValue
  height?: number
  rounded?: number
  style?: StyleProp<ViewStyle>
}) {
  const { colors } = useTheme()
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[{ width, height, borderRadius: rounded, backgroundColor: colors.skeleton }, style]}
    />
  )
}

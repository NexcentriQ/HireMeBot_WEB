import { StyleSheet, View } from 'react-native'
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg'
import { Text } from '@/components/ui/Text'
import { useTheme } from '@/providers/ThemeProvider'
import { spacing } from '@/theme/tokens'

export function LogoMark({ size = 56 }: { size?: number }) {
  // Decorative: the wordmark (or the screen title) names the app.
  return (
    <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Svg width={size} height={size} viewBox="0 0 48 48">
        <Defs>
          <LinearGradient id="hmb-bg" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#6366f1" />
            <Stop offset="0.5" stopColor="#2563eb" />
            <Stop offset="1" stopColor="#d946ef" />
          </LinearGradient>
          <LinearGradient id="hmb-body" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#ffffff" />
            <Stop offset="1" stopColor="#e5e7ff" />
          </LinearGradient>
          <LinearGradient id="hmb-flame" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#fde047" />
            <Stop offset="1" stopColor="#f97316" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="48" height="48" rx="13" fill="url(#hmb-bg)" />
        <G transform="translate(9.1 9.1) scale(0.62)">
          <Path d="M24 5c5.6 3.6 9 9.4 9 16.8V29l-3 3H18l-3-3v-7.2C15 14.4 18.4 8.6 24 5Z" fill="url(#hmb-body)" />
          <Circle cx="24" cy="19" r="3.4" fill="#0ea5e9" />
          <Circle cx="24" cy="19" r="3.4" fill="none" stroke="#ffffff" strokeWidth="1.2" opacity="0.9" />
          <Path d="M15 25l-5 6 7-1.5V26l-2-1Z" fill="#ffffff" opacity="0.85" />
          <Path d="M33 25l5 6-7-1.5V26l2-1Z" fill="#ffffff" opacity="0.85" />
          <Path d="M20 32h8l-2 7-2 3-2-3-2-7Z" fill="url(#hmb-flame)" />
          <Path d="M38 10l1.2 2.6L42 14l-2.8 1.4L38 18l-1.2-2.6L34 14l2.8-1.4L38 10Z" fill="#ffffff" />
          <Circle cx="9" cy="13" r="1.2" fill="#ffffff" opacity="0.8" />
          <Circle cx="40" cy="30" r="1" fill="#ffffff" opacity="0.7" />
        </G>
      </Svg>
    </View>
  )
}

export function Logo({ size = 56, tagline = true }: { size?: number; tagline?: boolean }) {
  const { colors } = useTheme()
  return (
    <View style={styles.logo} accessible accessibilityRole="image" accessibilityLabel="HireMeBot">
      <LogoMark size={size} />
      <Text variant="display" style={styles.wordmark}>
        Hire<Text variant="display" style={{ color: colors.primary }}>Me</Text>Bot
      </Text>
      {tagline ? (
        <Text variant="caption" tone="primary" style={styles.tagline}>
          Launch your dream career.
        </Text>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  logo: { alignItems: 'center', gap: spacing.sm },
  wordmark: { fontSize: 26, letterSpacing: -0.5 },
  tagline: { fontWeight: '600' }
})

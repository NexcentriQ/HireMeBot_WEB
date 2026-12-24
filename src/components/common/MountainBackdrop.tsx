import { StyleSheet, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { useTheme } from '@/providers/ThemeProvider'

/** Soft layered mountains at the bottom of auth screens. Purely decorative. */
export function MountainBackdrop() {
  const { scheme } = useTheme()
  const c =
    scheme === 'dark'
      ? { back: '#1e3a8a', mid: '#1d4ed8', front: '#2563eb', backO: 0.22, midO: 0.28, frontO: 0.35 }
      : { back: '#dbeafe', mid: '#bfdbfe', front: '#93c5fd', backO: 1, midO: 1, frontO: 1 }
  return (
    <View pointerEvents="none" style={styles.wrap} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Svg width="100%" height={128} viewBox="0 0 400 160" preserveAspectRatio="none">
        <Path d="M0 120 Q50 70 110 100 T220 90 T330 110 T400 95 V160 H0 Z" fill={c.back} opacity={c.backO} />
        <Path d="M0 135 Q60 95 130 115 T260 110 T400 125 V160 H0 Z" fill={c.mid} opacity={c.midO} />
        <Path d="M0 150 Q70 125 140 140 T290 135 T400 145 V160 H0 Z" fill={c.front} opacity={c.frontO} />
      </Svg>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 0 }
})

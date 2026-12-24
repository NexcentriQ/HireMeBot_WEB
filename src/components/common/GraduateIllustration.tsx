import { View } from 'react-native'
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg'

/** Decorative: hidden from screen readers. */
export function GraduateIllustration({ width = 200 }: { width?: number }) {
  return (
    <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Svg width={width} height={(width * 140) / 200} viewBox="0 0 200 140">
        <Defs>
          <LinearGradient id="mountainGrad" x1="0" x2="0" y1="0" y2="1">
            <Stop offset="0" stopColor="hsl(214, 95%, 85%)" />
            <Stop offset="1" stopColor="hsl(221, 83%, 60%)" />
          </LinearGradient>
        </Defs>
        <Path d="M0 110 L45 70 L75 95 L110 55 L150 85 L200 60 L200 140 L0 140 Z" fill="url(#mountainGrad)" opacity={0.75} />
        <Path d="M90 95 Q100 75 115 80 L120 110 L95 112 Z" fill="hsl(221, 83%, 45%)" />
        <Circle cx="104" cy="68" r="8" fill="hsl(28, 60%, 70%)" />
        <Path d="M90 60 L120 60 L104 54 Z" fill="#1e293b" />
        <Rect x="100" y="60" width="8" height="2" fill="#1e293b" />
        <Path d="M108 61 L116 68" stroke="#1e293b" strokeWidth={1.2} fill="none" />
        <Circle cx="117" cy="69" r="1.6" fill="#facc15" />
        <Path d="M93 85 L92 110" stroke="hsl(221, 83%, 35%)" strokeWidth={2} />
      </Svg>
    </View>
  )
}

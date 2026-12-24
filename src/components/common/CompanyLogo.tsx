import { StyleSheet, View } from 'react-native'
import Svg, { Path, Rect } from 'react-native-svg'
import { Building2 } from 'lucide-react-native'
import { Text } from '@/components/ui/Text'
import { useTheme } from '@/providers/ThemeProvider'
import { companySlugFor } from '@/services/api/studentService'

/**
 * Inline company mark. No remote images are loaded (no third-party requests,
 * no tracking): well-known companies get a brand-colored monogram and anything
 * else a neutral building icon. `companySlugFor` matches the backend contract,
 * which returns no slug field.
 */

type Brand = { bg: string; fg: string; letters?: string }

const BRANDS: Record<string, Brand> = {
  amazon: { bg: '#ffffff', fg: '#111827', letters: 'a' },
  microsoft: { bg: '#ffffff', fg: '#111827' },
  google: { bg: '#ffffff', fg: '#4285F4', letters: 'G' },
  meta: { bg: '#ffffff', fg: '#1877F2', letters: '∞' },
  apple: { bg: '#ffffff', fg: '#111827' },
  netflix: { bg: '#000000', fg: '#E50914', letters: 'N' },
  stripe: { bg: '#635BFF', fg: '#ffffff', letters: 'S' },
  salesforce: { bg: '#00A1E0', fg: '#ffffff', letters: 'sf' },
  oracle: { bg: '#F80000', fg: '#ffffff', letters: 'O' },
  ibm: { bg: '#1F70C1', fg: '#ffffff', letters: 'IBM' }
}

function MicrosoftTiles({ size }: { size: number }) {
  const s = size * 0.42
  return (
    <Svg width={s} height={s} viewBox="0 0 20 20">
      <Rect x="0" y="0" width="9" height="9" fill="#F25022" />
      <Rect x="11" y="0" width="9" height="9" fill="#7FBA00" />
      <Rect x="0" y="11" width="9" height="9" fill="#00A4EF" />
      <Rect x="11" y="11" width="9" height="9" fill="#FFB900" />
    </Svg>
  )
}

function AppleGlyph({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size * 0.5} height={size * 0.5} viewBox="0 0 24 24" fill={color}>
      <Path d="M16.365 1.43c0 1.14-.47 2.27-1.23 3.07-.81.87-2.09 1.52-3.14 1.44-.13-1.1.47-2.25 1.18-2.99.8-.87 2.17-1.5 3.19-1.52zm3.35 16.33c-.56 1.31-.83 1.9-1.56 3.06-1.02 1.63-2.46 3.66-4.25 3.67-1.59.01-2-1.04-4.16-1.03-2.16.01-2.61 1.05-4.21 1.03-1.79-.02-3.15-1.85-4.17-3.47C-1.43 17.92-1.68 12.9.7 10.14c1.24-1.44 3.19-2.35 5.03-2.35 1.87 0 3.06 1.03 4.6 1.03 1.5 0 2.42-1.03 4.59-1.03 1.64 0 3.37.89 4.6 2.43-4.05 2.22-3.39 8.01 1.19 9.54z" />
    </Svg>
  )
}

export function CompanyLogo({ name, size = 44 }: { name: string; size?: number }) {
  const { colors } = useTheme()
  const slug = companySlugFor(name).toLowerCase()
  const brand = BRANDS[slug]

  if (!brand) {
    return (
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.box, { width: size, height: size, backgroundColor: colors.muted }]}
      >
        <Building2 size={size * 0.45} color={colors.mutedForeground} />
      </View>
    )
  }

  const letters = brand.letters ?? name.slice(0, 1).toUpperCase()
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.box, styles.branded, { width: size, height: size, backgroundColor: brand.bg, borderColor: colors.border }]}
    >
      {slug === 'microsoft' ? (
        <MicrosoftTiles size={size} />
      ) : slug === 'apple' ? (
        <AppleGlyph size={size} color={brand.fg} />
      ) : (
        <Text
          allowFontScaling={false}
          style={{ color: brand.fg, fontWeight: '800', fontSize: size * (letters.length > 1 ? 0.4 : 0.55), lineHeight: size * 0.7 }}
        >
          {letters}
        </Text>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  box: { borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  branded: { borderWidth: StyleSheet.hairlineWidth }
})

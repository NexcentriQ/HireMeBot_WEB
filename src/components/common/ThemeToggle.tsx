import { Pressable, StyleSheet, View } from 'react-native'
import { Monitor, Moon, Sun } from 'lucide-react-native'
import { useTheme, type ThemePreference } from '@/providers/ThemeProvider'
import { radius, spacing } from '@/theme/tokens'

const OPTIONS: { value: ThemePreference; label: string; Icon: typeof Sun }[] = [
  { value: 'light', label: 'Light theme', Icon: Sun },
  { value: 'system', label: 'System theme', Icon: Monitor },
  { value: 'dark', label: 'Dark theme', Icon: Moon }
]

/** Three-way light / system / dark switch. */
export function ThemeToggle() {
  const { preference, setPreference, colors } = useTheme()
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel="Theme"
      style={[styles.group, { borderColor: colors.border, backgroundColor: colors.card }]}
    >
      {OPTIONS.map(({ value, label, Icon }) => {
        const selected = preference === value
        return (
          <Pressable
            key={value}
            onPress={() => setPreference(value)}
            accessibilityRole="radio"
            accessibilityLabel={label}
            accessibilityState={{ checked: selected }}
            hitSlop={6}
            style={[styles.option, selected && { backgroundColor: colors.primary }]}
          >
            <Icon size={16} color={selected ? colors.primaryForeground : colors.mutedForeground} />
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  group: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: radius.full, padding: spacing.xs, gap: spacing.xs },
  option: { width: 32, height: 32, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' }
})

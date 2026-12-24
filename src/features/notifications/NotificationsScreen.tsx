import { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { Bell } from 'lucide-react-native'
import { EmptyState } from '@/components/ui/EmptyState'
import { Screen } from '@/components/ui/Screen'
import { Text } from '@/components/ui/Text'
import { useTheme } from '@/providers/ThemeProvider'
import { radius, spacing } from '@/theme/tokens'

type TabKey = 'all' | 'updates' | 'system'

const TABS: { key: TabKey; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'updates', label: 'Application Updates' },
  { key: 'system', label: 'System' }
]

const EMPTY_COPY: Record<TabKey, { title: string; description: string }> = {
  all: {
    title: 'Notifications Coming Soon',
    description: "You'll see your application updates and important HireMeBot notifications here in a future release."
  },
  updates: {
    title: 'Application Updates Coming Soon',
    description: 'Updates about your job applications will appear here when this feature becomes available.'
  },
  system: {
    title: 'System Notifications Coming Soon',
    description: 'Important HireMeBot announcements and system messages will appear here in a future release.'
  }
}

/** Placeholder: push and in-app notifications do not exist yet, and no fake items are ever shown. */
export function NotificationsScreen() {
  const { colors } = useTheme()
  const [tab, setTab] = useState<TabKey>('all')
  return (
    <Screen scroll testID="notifications-screen">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist" contentContainerStyle={styles.tabs}>
        {TABS.map((t) => {
          const selected = tab === t.key
          return (
            <Pressable
              key={t.key}
              onPress={() => setTab(t.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              style={[
                styles.tab,
                { backgroundColor: selected ? colors.primary : colors.card, borderColor: selected ? colors.primary : colors.border }
              ]}
            >
              <Text variant="caption" tone={selected ? 'onPrimary' : 'default'} style={styles.tabLabel}>
                {t.label}
              </Text>
            </Pressable>
          )
        })}
      </ScrollView>

      <View style={[styles.panel, { borderColor: colors.border, backgroundColor: colors.card }]} accessibilityRole="summary">
        <EmptyState icon={Bell} title={EMPTY_COPY[tab].title} description={EMPTY_COPY[tab].description} />
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  tabs: { gap: spacing.sm },
  tab: { minHeight: 36, justifyContent: 'center', borderRadius: radius.full, paddingHorizontal: spacing.md, borderWidth: 1 },
  tabLabel: { fontWeight: '600' },
  panel: { borderRadius: radius.xxl, borderWidth: 1, borderStyle: 'dashed' }
})

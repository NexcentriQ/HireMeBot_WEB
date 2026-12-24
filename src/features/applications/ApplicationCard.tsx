import { Pressable, StyleSheet, View } from 'react-native'
import { useRouter } from 'expo-router'
import { ChevronRight } from 'lucide-react-native'
import { CompanyLogo } from '@/components/common/CompanyLogo'
import { Text } from '@/components/ui/Text'
import { useTheme } from '@/providers/ThemeProvider'
import { radius, spacing } from '@/theme/tokens'
import type { Application } from '@/types/application'
import { formatAppliedShort } from '@/utils/formatDate'

type ApplicationCardProps = {
  application: Application
  /** IANA zone from the server; dates render in the reporting zone. */
  timeZone?: string
}

export function applicationPath(applicationId: number): string {
  return `/application/${applicationId}`
}

export function ApplicationCard({ application, timeZone }: ApplicationCardProps) {
  const router = useRouter()
  const { colors } = useTheme()
  const applied = formatAppliedShort(application.appliedAt, { timeZone })
  return (
    <Pressable
      onPress={() => router.push(applicationPath(application.applicationId) as never)}
      accessibilityRole="button"
      accessibilityLabel={`${application.companyName} — ${application.jobTitle}. Applied on ${applied}`}
      testID={`application-${application.applicationId}`}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: pressed ? colors.accent : colors.card, borderColor: colors.border }
      ]}
    >
      <CompanyLogo name={application.companyName} />
      <View style={styles.text}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {application.companyName}
        </Text>
        <Text variant="small" tone="muted" numberOfLines={1}>
          {application.jobTitle}
        </Text>
        <Text variant="caption" tone="muted" style={styles.date}>
          Applied on {applied}
        </Text>
      </View>
      <ChevronRight size={16} color={colors.mutedForeground} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderWidth: 1, borderRadius: radius.xxl, paddingHorizontal: spacing.md, paddingVertical: spacing.md, minHeight: 44 },
  text: { flex: 1 },
  date: { marginTop: 2 }
})

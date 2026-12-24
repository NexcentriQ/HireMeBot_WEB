import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { Calendar, CalendarDays, Clock, Trophy, XCircle } from 'lucide-react-native'
import { Card } from '@/components/ui/Card'
import { ErrorCard, Banner } from '@/components/ui/Notice'
import { InfoDialog } from '@/components/ui/InfoDialog'
import { Screen } from '@/components/ui/Screen'
import { Skeleton } from '@/components/ui/Skeleton'
import { Text } from '@/components/ui/Text'
import { useStudentProfile } from '@/features/profile/useStudentProfile'
import { useTheme } from '@/providers/ThemeProvider'
import { spacing } from '@/theme/tokens'
import type { DashboardStatistics } from '@/types/api'
import { extractMessage } from '@/utils/errorMessage'
import { DashboardHeader } from './components/DashboardHeader'
import { StatisticsCard } from './components/StatisticsCard'
import { TargetProgressCard } from './components/TargetProgressCard'
import { WeeklyActivityChart } from './components/WeeklyActivityChart'
import { APPLICATIONS_PER_WEEKDAY, monthLabelFromIso } from './targets'
import { usePullToRefresh } from './usePullToRefresh'
import { useStudentDashboard } from './useStudentDashboard'

type PreviewKey = 'inReview' | 'interviews' | 'offers' | 'rejected'

const PREVIEW_COPY: Record<PreviewKey, string> = {
  inReview: 'Detailed application review tracking will be available in a future HireMeBot release.',
  interviews: 'Interview tracking and scheduling will be available in a future HireMeBot release.',
  offers: 'Offer tracking will be available in a future HireMeBot release.',
  rejected: 'Rejection insights and recovery suggestions will be available in a future HireMeBot release.'
}

export function HomeScreen() {
  const [preview, setPreview] = useState<PreviewKey | null>(null)
  const { data, isLoading, isFetching, isError, isRefetchError, error, refetch } = useStudentDashboard()
  // The greeting name comes from `data.student` in the same cached response (no extra request).
  const { profile } = useStudentProfile()
  const refreshControl = usePullToRefresh(refetch)

  // A background refetch that FAILS while we still hold a prior payload: don't pretend the numbers are fresh.
  const showRefetchBanner = isRefetchError && !!data

  return (
    <Screen
      scroll
      edges={['left', 'right']}
      refreshControl={refreshControl}
      testID="home-screen"
      header={<DashboardHeader profile={profile} onRefresh={() => void refetch()} refreshing={isFetching} />}
    >
      {isError && !data ? (
        <ErrorCard title="Could not load your dashboard" message={extractMessage(error)} onRetry={() => void refetch()} testID="dashboard-error" />
      ) : isLoading || !data ? (
        <DashboardSkeleton />
      ) : (
        <>
          {showRefetchBanner ? (
            <Banner actionLabel="Retry" onAction={() => void refetch()} actionBusy={isFetching} testID="refetch-banner">
              <Text variant="caption">
                <Text variant="caption" style={styles.strong}>
                  Showing previously loaded data.
                </Text>{' '}
                <Text variant="caption" tone="muted">
                  Refresh failed: {extractMessage(error)}
                </Text>
              </Text>
            </Banner>
          ) : null}
          <DashboardLoaded statistics={data.statistics} onPreview={setPreview} />
        </>
      )}

      <InfoDialog open={preview !== null} onClose={() => setPreview(null)} description={preview ? PREVIEW_COPY[preview] : undefined} />
    </Screen>
  )
}

function DashboardLoaded({ statistics, onPreview }: { statistics: DashboardStatistics; onPreview: (key: PreviewKey) => void }) {
  const { colors } = useTheme()
  const { monthlyProgress, todayProgress, weeklyActivity } = statistics
  const weekdays = monthlyProgress.target > 0 ? monthlyProgress.target / APPLICATIONS_PER_WEEKDAY : 0

  return (
    <>
      <View
        accessible
        accessibilityLabel={`Selected month: ${monthLabelFromIso(monthlyProgress.month)}`}
        style={[styles.month, { backgroundColor: colors.primarySubtle, borderColor: colors.primarySoft }]}
      >
        <View style={[styles.monthIcon, { backgroundColor: colors.primarySoft }]}>
          <CalendarDays size={20} color={colors.primary} />
        </View>
        <View style={styles.flex}>
          <Text variant="bodyStrong">{monthLabelFromIso(monthlyProgress.month)}</Text>
          <Text variant="caption" tone="muted">
            {weekdays > 0 ? `${weekdays} weekdays · ${APPLICATIONS_PER_WEEKDAY} per day` : ' '}
          </Text>
        </View>
      </View>

      <View style={styles.row}>
        <TargetProgressCard
          title="Monthly Progress"
          submitted={monthlyProgress.applied}
          target={monthlyProgress.target}
          remaining={monthlyProgress.remaining}
          percent={monthlyProgress.percentage}
          testID="monthly-progress"
        />
        <TargetProgressCard
          title="Today’s Progress"
          submitted={todayProgress.applied}
          target={todayProgress.target}
          remaining={todayProgress.remaining}
          percent={todayProgress.percentage}
          testID="today-progress"
        />
      </View>

      {/* Preview tiles: the backend returns no figures yet, so no number is ever shown. */}
      <View style={styles.tiles}>
        <StatisticsCard icon={Clock} iconColor={colors.amber} label="In Review" isPreview onPress={() => onPreview('inReview')} testID="tile-in-review" />
        <StatisticsCard icon={Calendar} iconColor={colors.primary} label="Interviews" isPreview onPress={() => onPreview('interviews')} testID="tile-interviews" />
        <StatisticsCard icon={Trophy} iconColor={colors.gold} label="Offers" isPreview onPress={() => onPreview('offers')} testID="tile-offers" />
        <StatisticsCard icon={XCircle} iconColor={colors.destructive} label="Rejected" isPreview onPress={() => onPreview('rejected')} testID="tile-rejected" />
      </View>

      <Card>
        <Text variant="subheading" accessibilityRole="header">
          Weekly Activity (This Week)
        </Text>
        <Text variant="caption" tone="muted" style={styles.sub}>
          Target: {weeklyActivity.targetPerWeekday} applications per weekday
        </Text>
        <WeeklyActivityChart
          data={weeklyActivity.days.map((d) => ({ day: d.day, submitted: d.applications }))}
          target={weeklyActivity.targetPerWeekday}
        />
      </Card>
    </>
  )
}

function DashboardSkeleton() {
  return (
    <View accessible accessibilityLabel="Loading dashboard" accessibilityRole="progressbar" style={styles.skeleton} testID="dashboard-skeleton">
      <Skeleton height={56} rounded={20} />
      <View style={styles.row}>
        <Skeleton height={128} rounded={20} style={styles.flex} />
        <Skeleton height={128} rounded={20} style={styles.flex} />
      </View>
      <View style={styles.tiles}>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} height={104} rounded={20} style={styles.flex} />
        ))}
      </View>
      <Skeleton height={224} rounded={20} />
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: spacing.md },
  tiles: { flexDirection: 'row', gap: spacing.sm },
  month: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderWidth: 1, borderRadius: 20, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  monthIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  sub: { marginBottom: spacing.sm },
  strong: { fontWeight: '700' },
  skeleton: { gap: spacing.lg }
})

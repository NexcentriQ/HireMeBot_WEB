import { useMemo, useRef, useState } from 'react'
import { FlatList, StyleSheet, TextInput, View } from 'react-native'
import { ChevronLeft, ChevronRight, Inbox, Search } from 'lucide-react-native'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { Banner, ErrorCard } from '@/components/ui/Notice'
import { Skeleton } from '@/components/ui/Skeleton'
import { Text } from '@/components/ui/Text'
import { usePullToRefresh } from '@/features/dashboard/usePullToRefresh'
import { useStudentDashboard } from '@/features/dashboard/useStudentDashboard'
import { useTheme } from '@/providers/ThemeProvider'
import { MAX_CONTENT_WIDTH, MAX_FONT_SCALE, radius, spacing } from '@/theme/tokens'
import type { Application } from '@/types/application'
import { extractMessage } from '@/utils/errorMessage'
import { ApplicationCard } from './ApplicationCard'
import { filterApplications, flattenApplications, paginate } from './listing'

export function ApplicationsScreen() {
  const { colors } = useTheme()
  const { data, isLoading, isError, isRefetchError, error, refetch, isFetching } = useStudentDashboard()
  const [pageNum, setPageNum] = useState(1)
  const [query, setQuery] = useState('')
  const listRef = useRef<FlatList<Application>>(null)
  const refreshControl = usePullToRefresh(refetch)

  const all = useMemo(() => flattenApplications(data), [data])
  const matched = useMemo(() => filterApplications(all, query), [all, query])
  const pageSize = data?.pageSize ?? 20

  // Back to page 1 when the search changes or the reporting date changes (student switch,
  // midnight rollover). Done during render, the supported way to reset state on a prop change.
  const resetKey = `${query}|${data?.date ?? ''}`
  const [lastResetKey, setLastResetKey] = useState(resetKey)
  if (lastResetKey !== resetKey) {
    setLastResetKey(resetKey)
    setPageNum(1)
  }

  const { totalPages } = paginate(matched, 1, pageSize)
  // Clamp when the result set shrinks below the current page.
  const page = totalPages > 0 && pageNum > totalPages ? 1 : pageNum
  const { items } = paginate(matched, page, pageSize)

  function goTo(next: number) {
    setPageNum(next)
    listRef.current?.scrollToOffset({ offset: 0, animated: false })
  }

  const showRefetchBanner = isRefetchError && !!data
  const hasApplications = !!data && data.totalApplications > 0

  const header = (
    <View style={styles.header}>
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
      {hasApplications ? (
        <View style={[styles.search, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Search size={16} color={colors.mutedForeground} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search today’s applications by company or role"
            placeholderTextColor={colors.mutedForeground}
            accessibilityLabel="Search applications"
            returnKeyType="search"
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="while-editing"
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            style={[styles.input, { color: colors.foreground }]}
            testID="applications-search"
          />
        </View>
      ) : null}
    </View>
  )

  const footer =
    hasApplications && totalPages > 0 ? (
      <PaginationBar
        pageNum={page}
        totalPages={totalPages}
        totalMatched={matched.length}
        totalApplications={data.totalApplications}
        pageSize={pageSize}
        isFiltering={query.trim().length > 0}
        onChange={goTo}
      />
    ) : null

  if (isError && !data) {
    return (
      <View style={[styles.state, { backgroundColor: colors.background }]}>
        <ErrorCard title="Could not load applications" message={extractMessage(error)} onRetry={() => void refetch()} testID="applications-error" />
      </View>
    )
  }
  if (isLoading || !data) return <ApplicationsSkeleton />

  return (
    <FlatList
      ref={listRef}
      testID="applications-list"
      data={hasApplications ? items : []}
      keyExtractor={(item) => String(item.applicationId)}
      renderItem={({ item }) => <ApplicationCard application={item} timeZone={data.statistics.timezone} />}
      ItemSeparatorComponent={Separator}
      ListHeaderComponent={header}
      ListFooterComponent={footer ?? undefined}
      ListEmptyComponent={
        !hasApplications ? (
          <EmptyState
            icon={Inbox}
            title="No applications recorded for today yet"
            description="Your recruiter hasn’t recorded any applications for today. Check back later."
          />
        ) : (
          <EmptyState
            icon={Inbox}
            title="No matches today"
            description={`No results for "${query}" across today's ${data.totalApplications} applications.`}
          />
        )
      }
      refreshControl={refreshControl}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={styles.content}
      style={{ backgroundColor: colors.background }}
      showsVerticalScrollIndicator={false}
    />
  )
}

function Separator() {
  return <View style={styles.separator} />
}

function PaginationBar({
  pageNum,
  totalPages,
  totalMatched,
  totalApplications,
  pageSize,
  isFiltering,
  onChange
}: {
  pageNum: number
  totalPages: number
  totalMatched: number
  totalApplications: number
  pageSize: number
  isFiltering: boolean
  onChange: (n: number) => void
}) {
  const { colors } = useTheme()
  return (
    <View accessibilityLabel="Pagination" style={styles.pagination}>
      <View style={styles.pageRow}>
        <Button
          label="Prev"
          variant="outline"
          size="sm"
          disabled={pageNum <= 1}
          onPress={() => onChange(pageNum - 1)}
          accessibilityLabel="Previous page"
          icon={<ChevronLeft size={16} color={colors.foreground} />}
        />
        <Text variant="caption" tone="muted" accessibilityLiveRegion="polite" testID="page-indicator">
          Page <Text variant="caption" style={styles.strong}>{pageNum}</Text> of {totalPages}
        </Text>
        <Button
          label="Next"
          variant="outline"
          size="sm"
          disabled={pageNum >= totalPages}
          onPress={() => onChange(pageNum + 1)}
          accessibilityLabel="Next page"
          icon={<ChevronRight size={16} color={colors.foreground} />}
        />
      </View>
      <Text variant="micro" tone="muted" style={styles.summary}>
        {isFiltering
          ? `${totalMatched} of ${totalApplications} match · ${pageSize} per page`
          : `${totalApplications} total · ${pageSize} per page`}
      </Text>
    </View>
  )
}

function ApplicationsSkeleton() {
  const { colors } = useTheme()
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading applications"
      style={[styles.state, styles.skeleton, { backgroundColor: colors.background }]}
      testID="applications-skeleton"
    >
      <Skeleton height={48} rounded={radius.lg} />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <Skeleton key={i} height={64} rounded={radius.xxl} />
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', padding: spacing.lg, flexGrow: 1 },
  header: { gap: spacing.md, marginBottom: spacing.md },
  separator: { height: spacing.sm },
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderWidth: 1, borderRadius: radius.lg, paddingHorizontal: spacing.md, minHeight: 48 },
  input: { flex: 1, fontSize: 15, paddingVertical: spacing.sm },
  pagination: { alignItems: 'center', gap: spacing.xs, paddingTop: spacing.lg },
  pageRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  summary: { fontWeight: '400' },
  strong: { fontWeight: '700' },
  state: { flex: 1, padding: spacing.lg },
  skeleton: { gap: spacing.sm }
})

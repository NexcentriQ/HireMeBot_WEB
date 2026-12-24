import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { ExternalLink, FileText, MapPin } from 'lucide-react-native'
import { CompanyLogo } from '@/components/common/CompanyLogo'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorCard } from '@/components/ui/Notice'
import { Screen } from '@/components/ui/Screen'
import { Skeleton } from '@/components/ui/Skeleton'
import { Text } from '@/components/ui/Text'
import { getAppConfig } from '@/config/env'
import { APPLICATIONS_PATH } from '@/features/auth/account'
import { useStudentDashboard } from '@/features/dashboard/useStudentDashboard'
import { useTheme } from '@/providers/ThemeProvider'
import { DocumentError, actionFor, openDocument } from '@/services/documents/documentService'
import { checkDocumentUrl } from '@/services/documents/documentUrl'
import { createNativeDocumentDeps } from '@/services/documents/nativeDocumentDeps'
import { MIN_TOUCH_TARGET, radius, spacing } from '@/theme/tokens'
import { extractMessage } from '@/utils/errorMessage'
import { formatAppliedLong } from '@/utils/formatDate'
import { safeWebUrl } from '@/utils/webUrl'
import { findApplication, parseApplicationId } from './listing'

export function ApplicationDetailsScreen() {
  const router = useRouter()
  const { applicationId: idParam } = useLocalSearchParams<{ applicationId?: string | string[] }>()
  const applicationId = parseApplicationId(idParam)

  // One shared cache entry powers every student screen.
  const { data: dashboard, isLoading, isError, error, refetch } = useStudentDashboard()
  const application = applicationId === null ? undefined : findApplication(dashboard, applicationId)

  // A malformed id is "not available" immediately; don't wait on the fetch.
  if (applicationId === null) return <Unavailable idLabel={null} onBack={() => router.replace(APPLICATIONS_PATH as never)} />
  if (isLoading) return <DetailsSkeleton />
  // Never substitute placeholder data on failure: error + Retry.
  if (isError && !application) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Application' }} />
        <ErrorCard
          title="Could not load this application"
          message={extractMessage(error)}
          onRetry={() => void refetch()}
          secondary={{ label: 'Back', onPress: () => router.back() }}
          testID="details-error"
        />
      </Screen>
    )
  }
  if (!application) return <Unavailable idLabel={String(applicationId)} onBack={() => router.replace(APPLICATIONS_PATH as never)} />

  const timeZone = dashboard?.statistics.timezone
  const jobLink = safeWebUrl(application.jobLink)

  return (
    <Screen scroll testID="details-screen">
      <Stack.Screen options={{ title: application.companyName }} />
      <View style={styles.hero}>
        <CompanyLogo name={application.companyName} size={64} />
        <Text variant="heading" align="center" style={styles.company} accessibilityRole="header">
          {application.companyName}
        </Text>
        <Text variant="bodyStrong" align="center">
          {application.jobTitle}
        </Text>
        <View style={styles.location}>
          <MapPin size={14} color="#64748b" />
          <Text variant="caption" tone="muted">
            {application.jobLocation}
          </Text>
        </View>
      </View>

      <Button
        label="View Job Posting"
        accessibilityLabel={`View job posting at ${application.companyName}`}
        accessibilityHint="Opens in your browser"
        size="lg"
        fullWidth
        disabled={!jobLink}
        icon={<ExternalLink size={16} color="#ffffff" />}
        onPress={() => {
          if (jobLink) void WebBrowser.openBrowserAsync(jobLink)
        }}
        testID="view-job-posting"
      />

      <Card>
        <Text variant="subheading" accessibilityRole="header" style={styles.cardTitle}>
          Job Details
        </Text>
        <View style={styles.rows}>
          <DetailRow label="Company" value={application.companyName} />
          <DetailRow label="Role" value={application.jobTitle} />
          <DetailRow label="Location" value={application.jobLocation} />
          <DetailRow label="Source" value={application.jobSource} />
          <DetailRow label="Applied On" value={formatAppliedLong(application.appliedAt, { timeZone })} />
          <DetailRow label="Reference" value={`#${application.applicationId}`} mono />
        </View>
      </Card>

      {application.resumeUrl || application.coverLetterUrl ? (
        <DocumentsCard resumeUrl={application.resumeUrl} coverLetterUrl={application.coverLetterUrl} />
      ) : null}
    </Screen>
  )
}

function DetailRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <View style={styles.detailRow} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text variant="small" tone="muted" style={styles.detailLabel}>
        {label}
      </Text>
      <Text variant={mono ? 'caption' : 'small'} style={[styles.detailValue, mono && styles.mono]}>
        {value}
      </Text>
    </View>
  )
}

function DocumentsCard({ resumeUrl, coverLetterUrl }: { resumeUrl?: string; coverLetterUrl?: string }) {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  async function open(url: string, label: string) {
    if (busy) return
    setError(null)
    setBusy(label)
    try {
      await openDocument(url, label, createNativeDocumentDeps())
    } catch (err) {
      setError(err instanceof DocumentError ? err.message : 'We couldn’t open this document. Please try again.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card testID="documents-card">
      <Text variant="subheading" accessibilityRole="header" style={styles.cardTitle}>
        Documents
      </Text>
      <View style={styles.rows}>
        {resumeUrl ? <DocumentRow url={resumeUrl} label="Resume" busy={busy === 'Resume'} onOpen={open} /> : null}
        {coverLetterUrl ? <DocumentRow url={coverLetterUrl} label="Cover Letter" busy={busy === 'Cover Letter'} onOpen={open} /> : null}
      </View>
      {error ? (
        <Text variant="caption" tone="destructive" accessibilityRole="alert" style={styles.docError} testID="document-error">
          {error}
        </Text>
      ) : null}
    </Card>
  )
}

function DocumentRow({ url, label, busy, onOpen }: { url: string; label: string; busy: boolean; onOpen: (url: string, label: string) => void }) {
  const { colors } = useTheme()
  // Links outside the allowlist (or any link while no host is allowlisted) are shown, but can't be opened.
  const check = checkDocumentUrl(url, getAppConfig().documentHosts)
  const openable = check.ok
  const kindLabel = check.ok ? { pdf: 'PDF', docx: 'DOCX', file: 'Document' }[check.kind] : 'Unavailable'
  const action = check.ok ? (actionFor(check.kind) === 'view' ? 'View' : 'Download') : 'Unavailable'

  return (
    <Pressable
      onPress={() => onOpen(url, label)}
      disabled={!openable || busy}
      accessibilityRole="button"
      accessibilityLabel={openable ? `${action} ${label} (${kindLabel})` : `${label} is unavailable`}
      accessibilityState={{ disabled: !openable || busy, busy }}
      testID={`document-${label.toLowerCase().replace(/\s+/g, '-')}`}
      style={[styles.docRow, { borderColor: colors.border, backgroundColor: colors.background, opacity: openable ? 1 : 0.6 }]}
    >
      <View style={[styles.docIcon, { backgroundColor: colors.primarySubtle }]}>
        <FileText size={20} color={colors.primary} />
      </View>
      <View style={styles.flex}>
        <Text variant="bodyStrong">{label}</Text>
        <Text variant="caption" tone="muted">
          {kindLabel}
        </Text>
      </View>
      <Text variant="caption" tone="primary" style={styles.docAction}>
        {busy ? 'Opening…' : action}
      </Text>
    </Pressable>
  )
}

function DetailsSkeleton() {
  return (
    <Screen testID="details-skeleton">
      <Stack.Screen options={{ title: 'Application' }} />
      <View accessible accessibilityRole="progressbar" accessibilityLabel="Loading application" style={styles.skeleton}>
        <Skeleton width={64} height={64} rounded={radius.xl} style={styles.center} />
        <Skeleton width={160} height={20} style={styles.center} />
        <Skeleton height={44} rounded={radius.lg} />
        <Skeleton height={168} rounded={radius.xxl} />
      </View>
    </Screen>
  )
}

function Unavailable({ idLabel, onBack }: { idLabel: string | null; onBack: () => void }) {
  return (
    <Screen testID="details-unavailable">
      <Stack.Screen options={{ title: 'Application' }} />
      <EmptyState
        title="Application details are unavailable."
        description={
          idLabel
            ? `We could not find application #${idLabel} in your current data. It may belong to a previous day or no longer exist.`
            : 'The requested application could not be found.'
        }
      >
        <Button label="Return to Today's Applications" onPress={onBack} size="lg" fullWidth />
      </EmptyState>
    </Screen>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { alignItems: 'center', gap: spacing.xs },
  company: { marginTop: spacing.sm },
  location: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.xs },
  cardTitle: { marginBottom: spacing.md },
  rows: { gap: spacing.sm },
  detailRow: { flexDirection: 'row', gap: spacing.md },
  detailLabel: { width: 96 },
  detailValue: { flex: 1, fontWeight: '600' },
  mono: { fontVariant: ['tabular-nums'] },
  docRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderWidth: 1, borderRadius: radius.lg, padding: spacing.md, minHeight: MIN_TOUCH_TARGET },
  docIcon: { width: 40, height: 40, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  docAction: { fontWeight: '700' },
  docError: { marginTop: spacing.md },
  skeleton: { gap: spacing.lg },
  center: { alignSelf: 'center' }
})

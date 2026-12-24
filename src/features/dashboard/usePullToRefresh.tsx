import { useCallback, useState } from 'react'
import { RefreshControl } from 'react-native'
import { useTheme } from '@/providers/ThemeProvider'

/** Pull-to-refresh bound to a refetch function. Spins only for a user-initiated refresh. */
export function usePullToRefresh(refetch: () => Promise<unknown>) {
  const { colors } = useTheme()
  const [refreshing, setRefreshing] = useState(false)

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    try {
      await refetch()
    } finally {
      setRefreshing(false)
    }
  }, [refetch])

  return <RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} tintColor={colors.primary} colors={[colors.primary]} />
}

import { useEffect, useState } from 'react'
import { AppState, type AppStateStatus } from 'react-native'
import * as Network from 'expo-network'
import { QueryClient, QueryClientProvider, focusManager, onlineManager } from '@tanstack/react-query'
import { ApiError } from '@/services/api/httpClient'

/**
 * React Query for server state.
 *
 * - No persistence: private student data lives in memory only (never written to disk).
 * - Focus = app in the foreground (AppState), not a browser window.
 * - Online = device connectivity (expo-network), so queries pause offline and
 *   catch up on reconnect.
 * - Retries: at most one, and never for auth failures or client errors.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: (failureCount, error) => {
          if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false
          return failureCount < 1
        },
        refetchOnReconnect: true
      }
    }
  })
}

export function QueryProvider({ children }: { children: React.ReactNode }) {
  const [client] = useState(createQueryClient)

  useEffect(() => {
    const onAppState = (status: AppStateStatus) => focusManager.setFocused(status === 'active')
    focusManager.setFocused(AppState.currentState === 'active')
    const appState = AppState.addEventListener('change', onAppState)

    onlineManager.setEventListener((setOnline) => {
      const subscription = Network.addNetworkStateListener((state) => {
        setOnline(state.isConnected !== false && state.isInternetReachable !== false)
      })
      return () => subscription.remove()
    })

    return () => appState.remove()
  }, [])

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

import { useEffect } from 'react'
import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavigationThemeProvider } from 'expo-router'
import * as SplashScreenNative from 'expo-splash-screen'
import * as WebBrowser from 'expo-web-browser'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { ConfigErrorScreen } from '@/components/common/ConfigErrorScreen'
import { ErrorFallback } from '@/components/common/ErrorFallback'
import { getConfigResult } from '@/config/env'
import { AuthProvider, useAuth } from '@/providers/AuthProvider'
import { QueryProvider } from '@/providers/QueryProvider'
import { ThemeProvider, useTheme } from '@/providers/ThemeProvider'

// Completes a pending browser sign-in when the app is reopened by the redirect URI (no-op otherwise).
WebBrowser.maybeCompleteAuthSession()

// Keep the native splash up until the stored session has been restored.
void SplashScreenNative.preventAutoHideAsync()

/** Expo Router renders this for any error thrown below the root layout. It shows no technical detail. */
export function ErrorBoundary({ retry }: { error: Error; retry: () => Promise<void> }) {
  return <ErrorFallback onRetry={() => void retry()} />
}

function HideSplashWhenReady() {
  const { isLoading } = useAuth()
  useEffect(() => {
    if (!isLoading) void SplashScreenNative.hideAsync()
  }, [isLoading])
  return null
}

function AppStack() {
  const { scheme, colors } = useTheme()
  // Native navigation chrome (headers, tab bar, transitions) follows the app theme.
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme
  const navigationTheme = {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.primary,
      background: colors.background,
      card: colors.card,
      text: colors.foreground,
      border: colors.border
    }
  }
  return (
    <NavigationThemeProvider value={navigationTheme}>
      <HideSplashWhenReady />
      <Stack screenOptions={{ headerShown: false, animation: 'fade' }} />
    </NavigationThemeProvider>
  )
}

export default function RootLayout() {
  const config = getConfigResult()

  if (!config.ok) {
    return (
      <SafeAreaProvider>
        <ThemeProvider>
          <HideNativeSplash />
          <ConfigErrorScreen problems={config.problems} />
        </ThemeProvider>
      </SafeAreaProvider>
    )
  }

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <QueryProvider>
          <AuthProvider>
            <AppStack />
          </AuthProvider>
        </QueryProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  )
}

function HideNativeSplash() {
  useEffect(() => {
    void SplashScreenNative.hideAsync()
  }, [])
  return null
}

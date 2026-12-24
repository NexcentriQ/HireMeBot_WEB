import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { Appearance, useColorScheme } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { palettes, type ColorScheme, type Palette } from '@/theme/tokens'
import { secureGet, secureSet } from '@/services/storage/secureStorage'
import { logger } from '@/utils/logger'

export type ThemePreference = 'system' | 'light' | 'dark'

export const THEME_PREFERENCE_KEY = 'hmb.theme-preference'

type ThemeContextValue = {
  /** The user's choice; `system` follows the OS appearance. */
  preference: ThemePreference
  setPreference: (next: ThemePreference) => void
  /** The scheme actually in effect. */
  scheme: ColorScheme
  colors: Palette
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

function isPreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark'
}

/**
 * Light/dark theming. Follows the OS by default; a manual override is kept in
 * secure storage (a few bytes, not sensitive, and it keeps the "no
 * AsyncStorage / plain files" rule simple to audit).
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme()
  const [preference, setPreferenceState] = useState<ThemePreference>('system')

  useEffect(() => {
    let cancelled = false
    secureGet(THEME_PREFERENCE_KEY)
      .then((stored) => {
        if (!cancelled && isPreference(stored)) setPreferenceState(stored)
      })
      .catch(() => {
        // Storage trouble just means the default (follow the system) stays.
        logger.warn('theme: could not read the stored preference')
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Keep native chrome (alerts, keyboard, share sheet) in step with the choice.
  useEffect(() => {
    Appearance.setColorScheme(preference === 'system' ? 'unspecified' : preference)
  }, [preference])

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next)
    secureSet(THEME_PREFERENCE_KEY, next).catch(() => {
      logger.warn('theme: could not persist the preference')
    })
  }, [])

  const scheme: ColorScheme = preference === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : preference

  const value = useMemo<ThemeContextValue>(
    () => ({ preference, setPreference, scheme, colors: palettes[scheme] }),
    [preference, setPreference, scheme]
  )

  return (
    <ThemeContext.Provider value={value}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider')
  return ctx
}

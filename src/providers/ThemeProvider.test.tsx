import { Appearance, Text } from 'react-native'
import { act, render, screen, waitFor } from '@testing-library/react-native'
import { THEME_PREFERENCE_KEY, ThemeProvider, useTheme } from './ThemeProvider'
import { palettes } from '@/theme/tokens'
import { secureSet } from '@/services/storage/secureStorage'

function Probe() {
  const { scheme, preference, colors, setPreference } = useTheme()
  return (
    <>
      <Text testID="state">{`${preference}|${scheme}|${colors.background}`}</Text>
      <Text testID="set-dark" onPress={() => setPreference('dark')} />
    </>
  )
}

describe('ThemeProvider', () => {
  it('follows the system by default', async () => {
    jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('light')
    await render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>
    )
    expect(screen.getByTestId('state')).toHaveTextContent(`system|light|${palettes.light.background}`)
  })

  it('restores a stored manual choice', async () => {
    await secureSet(THEME_PREFERENCE_KEY, 'dark')
    await render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>
    )
    await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent(`dark|dark|${palettes.dark.background}`))
  })

  it('ignores a corrupted stored value', async () => {
    await secureSet(THEME_PREFERENCE_KEY, 'purple')
    await render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>
    )
    await act(async () => undefined)
    expect(screen.getByTestId('state')).toHaveTextContent(/^system\|/)
  })

  it('switches immediately when the preference changes', async () => {
    await render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>
    )
    await act(async () => {
      screen.getByTestId('set-dark').props.onPress()
    })
    expect(screen.getByTestId('state')).toHaveTextContent(/^dark\|dark/)
  })
})

describe('palettes', () => {
  it('has the same keys in light and dark', () => {
    expect(Object.keys(palettes.dark).sort()).toEqual(Object.keys(palettes.light).sort())
  })

  it('uses the web app brand blue as the light primary', () => {
    expect(palettes.light.primary).toBe('hsl(221, 83%, 53%)')
    expect(palettes.dark.background).toBe('hsl(222, 47%, 7%)')
  })
})

/**
 * Design tokens.
 *
 * Values are the HSL variables from the web app's `globals.css` /
 * `tailwind.config.ts`, so the mobile app looks like the product students
 * already know. Components never hard-code colors: they read the active
 * palette from `useTheme()`.
 */

type Hsl = readonly [h: number, s: number, l: number]

function hsl([h, s, l]: Hsl, alpha = 1): string {
  return alpha >= 1 ? `hsl(${h}, ${s}%, ${l}%)` : `hsla(${h}, ${s}%, ${l}%, ${alpha})`
}

type PaletteSource = {
  background: Hsl
  foreground: Hsl
  card: Hsl
  muted: Hsl
  mutedForeground: Hsl
  accent: Hsl
  primary: Hsl
  primaryForeground: Hsl
  destructive: Hsl
  success: Hsl
  border: Hsl
}

const LIGHT: PaletteSource = {
  background: [0, 0, 100],
  foreground: [222, 47, 11],
  card: [0, 0, 100],
  muted: [210, 40, 96],
  mutedForeground: [215, 16, 47],
  accent: [214, 95, 93],
  primary: [221, 83, 53],
  primaryForeground: [0, 0, 100],
  destructive: [0, 84, 60],
  success: [142, 71, 45],
  border: [214, 32, 91]
}

const DARK: PaletteSource = {
  background: [222, 47, 7],
  foreground: [210, 40, 98],
  card: [222, 40, 10],
  muted: [217, 33, 15],
  mutedForeground: [215, 20, 65],
  accent: [217, 33, 17],
  primary: [221, 83, 60],
  primaryForeground: [222, 47, 11],
  destructive: [0, 72, 50],
  success: [142, 71, 45],
  border: [217, 33, 20]
}

function buildPalette(src: PaletteSource, scheme: 'light' | 'dark') {
  const dark = scheme === 'dark'
  return {
    background: hsl(src.background),
    foreground: hsl(src.foreground),
    card: hsl(src.card),
    muted: hsl(src.muted),
    mutedForeground: hsl(src.mutedForeground),
    /** Skeleton / placeholder fill (muted at 40%). */
    skeleton: hsl(src.muted, dark ? 0.6 : 0.9),
    accent: hsl(src.accent),
    primary: hsl(src.primary),
    primaryForeground: hsl(src.primaryForeground),
    /** Tinted surfaces (primary at 10% / 15%). */
    primarySubtle: hsl(src.primary, 0.1),
    primarySoft: hsl(src.primary, 0.15),
    primaryBorder: hsl(src.primary, 0.4),
    destructive: hsl(src.destructive),
    destructiveSubtle: hsl(src.destructive, 0.05),
    destructiveSoft: hsl(src.destructive, 0.15),
    destructiveBorder: hsl(src.destructive, 0.4),
    success: hsl(src.success),
    /** Status colors used by the preview tiles and banners. */
    warning: dark ? '#fbbf24' : '#d97706',
    warningSubtle: 'rgba(245, 158, 11, 0.1)',
    warningBorder: 'rgba(245, 158, 11, 0.4)',
    amber: '#f59e0b',
    gold: '#eab308',
    border: hsl(src.border),
    /** Text/icon color on top of the splash/brand surface. */
    overlay: 'rgba(0, 0, 0, 0.5)'
  }
}

export type Palette = ReturnType<typeof buildPalette>
export type ColorScheme = 'light' | 'dark'

export const palettes: Record<ColorScheme, Palette> = {
  light: buildPalette(LIGHT, 'light'),
  dark: buildPalette(DARK, 'dark')
}

/** 4pt spacing scale. */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32
} as const

/** `--radius` is 0.875rem (14). */
export const radius = {
  sm: 8,
  md: 12,
  lg: 14,
  xl: 16,
  xxl: 20,
  full: 999
} as const

export const typography = {
  display: { fontSize: 28, lineHeight: 34, fontWeight: '800' },
  title: { fontSize: 24, lineHeight: 30, fontWeight: '700' },
  heading: { fontSize: 20, lineHeight: 26, fontWeight: '800' },
  subheading: { fontSize: 14, lineHeight: 20, fontWeight: '700' },
  body: { fontSize: 15, lineHeight: 21, fontWeight: '400' },
  bodyStrong: { fontSize: 15, lineHeight: 21, fontWeight: '600' },
  small: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '400' },
  micro: { fontSize: 10, lineHeight: 13, fontWeight: '700' },
  metric: { fontSize: 24, lineHeight: 28, fontWeight: '800' }
} as const

export type TypographyVariant = keyof typeof typography

/** Android/iOS minimum comfortable touch target. */
export const MIN_TOUCH_TARGET = 44

/** Cap OS font scaling so large accessibility sizes stay usable instead of breaking layouts. */
export const MAX_FONT_SCALE = 1.6

/** Content column width on tablets / large phones. */
export const MAX_CONTENT_WIDTH = 520

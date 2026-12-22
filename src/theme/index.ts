/**
 * Design 1 „Eins“ (Davin 22.12.): weiß oder dunkel, viel Ruhe, dünne große Schrift, feine Linien,
 * eckige Bilder, ein einziger runder Knopf. Keine Karten, keine Schatten, keine zweite Farbe.
 */
export { darkColors, lightColors, type Palette } from './palette';
export { AppThemeProvider, makeStyles, useColors, useTheme, type Scheme, type ThemePref } from './ThemeContext';

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  /** Rand links und rechts auf jeder Seite */
  page: 26,
} as const;

export const radius = {
  /** Bilder und Flächen sind eckig */
  none: 0,
  /** Nur für die Ausgelegt-Fläche (Regel 6q): groß und klein */
  board: 22,
  boardSmall: 14,
  pill: 999,
} as const;

/** Schrift: Jost (wird in app/_layout.tsx geladen). Jede Stärke ist eine eigene Schrift, darum nie `fontWeight` dazu. */
export const fonts = {
  light: 'Jost_300Light',
  regular: 'Jost_400Regular',
  medium: 'Jost_500Medium',
} as const;

export const MAX_CONTENT_WIDTH = 640;

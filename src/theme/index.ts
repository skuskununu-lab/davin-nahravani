import { Platform } from 'react-native';

/**
 * Design: hell, ruhig, "luxuriös" (viel Weißraum, Serifen-Überschriften)
 * plus ein verspielter Akzent (Koralle) und weiche, runde Formen.
 */
export { darkColors, lightColors, type Palette } from './palette';
export { AppThemeProvider, makeStyles, MonoTheme, useColors, useTheme, type Scheme, type ThemePref } from './ThemeContext';

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  /** Rand im Berater und im Spiel */
  page: 26,
} as const;

export const radius = {
  sm: 8,
  md: 14,
  lg: 22,
  pill: 999,
} as const;

/**
 * Überschriften: "Playfair Display" (wird in app/_layout.tsx geladen),
 * sonst Georgia als Ersatz. Fließtext: Systemschrift (SF Pro / Roboto).
 */
export const fonts = {
  serif: 'PlayfairDisplay_600SemiBold',
  serifBold: 'PlayfairDisplay_700Bold',
  serifItalic: 'PlayfairDisplay_500Medium_Italic',
  /** Berater und Spiel: Jost, jede Stärke ist eine eigene Schrift (nie `fontWeight` dazu) */
  light: 'Jost_300Light',
  regular: 'Jost_400Regular',
  serifFallback: Platform.select({
    ios: 'Georgia',
    android: 'serif',
    default: 'Georgia, serif',
  }),
  sans: Platform.select({
    ios: 'System',
    android: 'sans-serif',
    default: 'system-ui, sans-serif',
  }),
};

export const shadow = Platform.select({
  web: { boxShadow: '0 6px 20px rgba(22,21,26,0.08)' },
  default: {
    shadowColor: '#16151A',
    shadowOpacity: 0.08,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
}) as object;

export const shadowStrong = Platform.select({
  web: { boxShadow: '0 8px 26px rgba(22,21,26,0.06)' },
  default: {
    shadowColor: '#16151A',
    shadowOpacity: 0.06,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 2,
  },
}) as object;

export const MAX_CONTENT_WIDTH = 640;

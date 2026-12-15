import { Platform } from 'react-native';

/**
 * Design: hell, ruhig, "luxuriös" (viel Weißraum, Serifen-Überschriften)
 * plus ein verspielter Akzent (Koralle) und weiche, runde Formen.
 */
export const colors = {
  background: '#F6F3EE', // warmes Off-White
  surface: '#FFFFFF',
  surfaceMuted: '#EFEAE2',
  ink: '#16151A', // fast Schwarz
  inkSoft: '#3B3940',
  muted: '#7C766E',
  line: '#E2DCD2',
  accent: '#E2603F', // verspielte Koralle
  accentSoft: '#F9E1D8',
  gold: '#B08D57', // Luxus-Akzent
  goldSoft: '#F1E8D8',
  success: '#3F7D5A',
  successSoft: '#E3F0E7',
  night: '#1B1A20', // dunkle Hero-Karten
  nightSoft: '#2A2830',
  danger: '#B3261E',
  white: '#FFFFFF',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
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
  serifFallback: Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, serif' }),
  sans: Platform.select({ ios: 'System', android: 'sans-serif', default: 'system-ui, sans-serif' }),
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
  web: { boxShadow: '0 14px 34px rgba(22,21,26,0.16)' },
  default: {
    shadowColor: '#16151A',
    shadowOpacity: 0.16,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 12 },
    elevation: 8,
  },
}) as object;

export const MAX_CONTENT_WIDTH = 640;

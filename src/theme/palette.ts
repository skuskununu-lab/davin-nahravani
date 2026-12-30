/**
 * Farben für hell und dunkel (gleiche Namen).
 * Design: ruhig, "luxuriös" (viel Weißraum, Serifen-Überschriften)
 * plus ein warmer Akzent (Creme-Beige / Karamell, Davin 17.12.: kein kräftiges Orange).
 */
export const lightColors = {
  background: '#F6F3EE', // warmes Off-White
  surface: '#FFFFFF',
  surfaceMuted: '#EFEAE2',
  ink: '#16151A', // fast Schwarz
  inkSoft: '#3B3940',
  muted: '#7C766E',
  line: '#E2DCD2',
  accent: '#A07E58', // Karamell-Beige (Text/Icons, gut lesbar)
  accentSoft: '#F2E9DC',
  /** Fläche großer Knöpfe (Creme-Beige) und die Schrift darauf */
  accentFill: '#E9DCC6',
  onAccent: '#2B241E',
  gold: '#B08D57', // Luxus-Akzent
  goldSoft: '#F1E8D8',
  success: '#3F7D5A',
  successSoft: '#E3F0E7',
  night: '#1B1A20', // dunkle Hero-Karten
  nightSoft: '#2A2830',
  danger: '#B3261E',
  /** immer Weiß (Text auf Fotos) */
  white: '#FFFFFF',
  /** Text/Icons auf `ink`-Flächen (schwarze Knöpfe) */
  onInk: '#FFFFFF',
  /** Fläche, auf der die Outfit-Teile liegen (wie ein Leinentuch) */
  board: '#EFE8DD',
  boardShade: '#E2D8C9',
};

export type Palette = typeof lightColors;

/** Berater (Davin 22.12.: „von der KI machst du es so wie bei der jetzigen Version“): Weiß oder fast Schwarz, eine Tinte */
export const monoLight: Palette = {
  ...lightColors,
  background: '#FFFFFF',
  surfaceMuted: '#F5F5F4',
  ink: '#111111',
  inkSoft: '#3D3D3D',
  muted: '#6B6B6B',
  line: '#E4E4E4',
  accent: '#111111',
};

/** Dunkles Design: gleiche Namen, dunkle Flächen, helle Schrift. */
export const darkColors: Palette = {
  background: '#111013',
  surface: '#1C1B20',
  surfaceMuted: '#26242B',
  ink: '#F4F1EC',
  inkSoft: '#D9D4CC',
  muted: '#9C968E',
  line: '#302E36',
  accent: '#D6BC96',
  accentSoft: '#2F2920',
  accentFill: '#E6D6BD',
  onAccent: '#2B241E',
  gold: '#CDA86E',
  goldSoft: '#30291D',
  success: '#71B98E',
  successSoft: '#1C2B22',
  night: '#232129',
  nightSoft: '#2E2C35',
  danger: '#F2675D',
  white: '#FFFFFF',
  onInk: '#16151A',
  board: '#2A2724',
  boardShade: '#201E1C',
};

export const monoDark: Palette = {
  ...darkColors,
  background: '#0F0F10',
  surfaceMuted: '#1B1B1D',
  ink: '#F4F4F2',
  inkSoft: '#CFCFCC',
  muted: '#9B9B98',
  line: '#2B2B2D',
  accent: '#F4F4F2',
  onInk: '#111111',
};

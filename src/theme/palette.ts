/**
 * Farben für hell und dunkel (gleiche Namen).
 * Design 1 „Eins“ (Davin 22.12.): weiß oder fast schwarz, eine einzige Farbe (Tinte), feine Linien, sonst nichts.
 * `board` und `boardShade` gehören zur Ausgelegt-Fläche und bleiben eingefroren (Regel 6q).
 */
export const lightColors = {
  background: '#FFFFFF',
  /** ruhige Fläche hinter Fotos */
  surfaceMuted: '#F5F5F4',
  ink: '#111111',
  inkSoft: '#3D3D3D',
  muted: '#6B6B6B',
  line: '#E4E4E4',
  danger: '#B3261E',
  /** immer Weiß (Text auf Fotos) */
  white: '#FFFFFF',
  /** Text/Icons auf `ink`-Flächen (schwarze Knöpfe) */
  onInk: '#FFFFFF',
  /** Fläche, auf der die Outfit-Teile liegen (wie ein Leinentuch) – eingefroren */
  board: '#EFE8DD',
  boardShade: '#E2D8C9',
};

export type Palette = typeof lightColors;

/** Dunkles Design: gleiche Namen, dunkle Flächen, helle Schrift. */
export const darkColors: Palette = {
  background: '#0F0F10',
  surfaceMuted: '#1B1B1D',
  ink: '#F4F4F2',
  inkSoft: '#CFCFCC',
  muted: '#9B9B98',
  line: '#2B2B2D',
  danger: '#F2675D',
  white: '#FFFFFF',
  onInk: '#111111',
  board: '#2A2724',
  boardShade: '#201E1C',
};

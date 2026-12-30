/**
 * Farb-Harmonie wie ein Stylist sie prüft:
 * - Neutrale (Schwarz, Weiß, Grau, Creme, Camel, Braun, Navy, Denim, Khaki) passen zu fast allem.
 * - Ton-in-Ton und benachbarte Farben (bis ~35° auf dem Farbkreis) wirken ruhig und edel.
 * - Komplementär (~180°) ist mutig, aber gewollt.
 * - Zwei kräftige Farben mit ~60–150° Abstand (z. B. Rot + Grün, Orange + Lila) beißen sich.
 * - Mehr als zwei Akzentfarben in einem Outfit wirken unruhig.
 */
export interface Hsl {
  h: number;
  s: number;
  l: number;
}

export function hexToHsl(hex: string): Hsl | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex?.trim() ?? '');
  if (!m) return null;
  const h6 =
    m[1].length === 3
      ? m[1]
          .split('')
          .map((c) => c + c)
          .join('')
      : m[1];
  const n = parseInt(h6, 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return { h, s, l };
}

/** Farbe, die zu fast allem passt (unbunt, sehr hell/dunkel oder ein Klassiker wie Camel/Braun/Navy/Denim/Khaki). */
export function isNeutralHex(hex: string): boolean {
  const c = hexToHsl(hex);
  if (!c) return true; // unbekannt → nicht als Störfarbe werten
  const { h, s, l } = c;
  if (s < 0.18 || l < 0.12 || l > 0.92) return true;
  if (h >= 15 && h <= 50 && (s < 0.55 || l < 0.4)) return true; // Beige, Camel, Cognac, Braun
  if (h >= 45 && h <= 75 && s < 0.35) return true; // Khaki, Oliv-Grau
  if (h >= 195 && h <= 245 && (l < 0.3 || (s < 0.5 && l < 0.6))) return true; // Navy, Denim
  return false;
}

function hueGap(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

/** Beißen sich die zwei Farben? Nur kräftige, nicht neutrale Farben können sich beißen. */
export function colorsClash(a: string, b: string): boolean {
  if (isNeutralHex(a) || isNeutralHex(b)) return false;
  const x = hexToHsl(a)!;
  const y = hexToHsl(b)!;
  // gedeckte Töne (Salbei) und Pastelle (Rosé + Hellblau) sind verzeihend
  if (x.s < 0.3 || y.s < 0.3 || x.l > 0.75 || y.l > 0.75) return false;
  const gap = hueGap(x.h, y.h);
  return gap >= 60 && gap <= 150;
}

/** Ton-in-Ton oder benachbart auf dem Farbkreis. */
export function colorsTonal(a: string, b: string): boolean {
  const x = hexToHsl(a);
  const y = hexToHsl(b);
  if (!x || !y) return false;
  return hueGap(x.h, y.h) <= 35;
}

/** Bewertung eines Outfits: 0 = gut, negativ = Farbfehler, leicht positiv = besonders stimmig. */
export function harmonyScore(hexes: string[]): number {
  const accents = hexes.filter((h) => h && !isNeutralHex(h));
  let score = 0;
  for (let i = 0; i < accents.length; i++)
    for (let j = i + 1; j < accents.length; j++) if (colorsClash(accents[i], accents[j])) score -= 1;
  // mehr als zwei verschiedene Akzentfarben = unruhig
  const distinct = accents.filter((h, i) => accents.findIndex((o) => colorsTonal(o, h)) === i);
  if (distinct.length > 2) score -= 0.5 * (distinct.length - 2);
  // ein durchgehender Farbton (monochrom/tonal) wirkt edel
  if (accents.length >= 2 && distinct.length === 1) score += 0.3;
  return score;
}

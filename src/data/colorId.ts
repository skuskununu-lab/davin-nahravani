/**
 * Welche Farbe ist das? (Davin 25.12., Phase 4: Schwarz und Dunkelbraun, Beige und Creme, Dunkelblau und Schwarz,
 * Bordeaux und Rot nicht verwechseln.) Vorher gewann die Farbe mit dem kleinsten Abstand der RGB-Werte. Im OKLCH-Farbraum
 * stehen Helligkeit, Buntheit und Farbton einzeln da, so wie Menschen sie sehen. An 1.154 echten Shop-Teilen, deren
 * Bild-Beschreibung genau eine Farbe nennt: 882 statt 635 richtig.
 */
import { remember } from '@/utils/remember';

/** l = Helligkeit 0 … 1, c = Buntheit (0 = grau), h = Farbton in Grad (30 rot, 110 gelb, 145 grün, 260 blau) */
export function oklch(hex: string): { l: number; c: number; h: number } | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex?.trim() ?? '');
  if (!m) return null;
  const n = parseInt(m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1], 16);
  const [r, g, b] = [16, 8, 0].map((shift) => {
    const v = ((n >> shift) & 255) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const x = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const y = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const z = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const u = 1.9779984951 * x - 2.428592205 * y + 0.4505937099 * z;
  const v = 0.0259040371 * x + 0.7827717662 * y - 0.808675766 * z;
  return {
    l: 0.2104542553 * x + 0.793617785 * y - 0.0040720468 * z,
    c: Math.hypot(u, v),
    h: ((Math.atan2(v, u) * 180) / Math.PI + 360) % 360,
  };
}

/** Schwarz bis Weiß; weiße Teile sind auf Fotos wegen der Schatten selten ganz hell */
const greyId = (l: number): string => (l < 0.34 ? 'black' : l < 0.55 ? 'charcoal' : l < 0.845 ? 'grey' : 'white');

function redToPink(l: number, c: number, h: number): string {
  if (c < 0.03) return l >= 0.8 ? 'rose' : greyId(l);
  if (l < 0.44) return 'burgundy';
  if (l >= 0.7 && c < 0.11) return 'rose';
  if (c >= 0.13) return h >= 345 && l >= 0.55 ? 'pink' : 'red';
  return l >= 0.6 ? 'rose' : 'burgundy';
}

function redToYellow(l: number, c: number, h: number): string {
  if (h < 34 && c >= 0.13 && l < 0.66) return 'red';
  if (h < 30 && c >= 0.075 && l < 0.46) return 'burgundy';
  if (h < 50 && c >= 0.12 && l >= 0.62) return 'coral';
  if (h < 75 && c >= 0.12 && l >= 0.5) return 'orange';
  if (h >= 75 && c >= 0.1 && l >= 0.68) return 'yellow';
  if (h < 85 || (h < 100 && l < 0.45)) {
    if (l < 0.58) return 'brown';
    if (l >= 0.88) return l >= 0.93 && c < 0.016 ? 'white' : 'cream';
    if (c >= 0.055) return 'camel';
    return h < 32 && l >= 0.7 ? 'rose' : 'beige';
  }
  if (l >= 0.87) return l >= 0.95 && c < 0.016 ? 'white' : 'cream';
  return l >= 0.64 ? 'khaki' : 'olive';
}

function blue(l: number, c: number): string {
  if (l < 0.4) return l < 0.2 && c < 0.025 ? 'black' : c < 0.13 || l < 0.32 ? 'navy' : 'blue';
  if (l >= 0.72) return c >= 0.016 ? 'sky' : greyId(l);
  if (c < 0.022) return greyId(l);
  return c >= 0.12 ? 'blue' : 'denim';
}

/** Farb-id aus data/catalog.ts COLORS zu einem Farbwert vom Produktfoto */
export const nearestColorId = remember((hex): string => {
  const color = oklch(hex);
  if (!color) return 'grey';
  const { l, c, h } = color;
  // fast ohne Farbton; dunkles Blau wirkt schon bei wenig Buntheit wie Schwarz, dunkles Braun nicht
  const cold = h >= 225 && h <= 295;
  if (c < (l > 0.24 ? 0.012 : cold ? 0.02 : 0.014)) return greyId(l);
  if (h >= 345 || h < 20) return redToPink(l, c, h);
  if (h < 112) return redToYellow(l, c, h);
  if (h < 135 && l < 0.62 && c < 0.09) return 'olive';
  if (h < 175) return l >= 0.92 && c < 0.02 ? 'white' : l >= 0.62 && c < 0.07 ? 'sage' : 'green';
  if (h < 225) return l < 0.3 ? 'navy' : c >= 0.03 ? 'teal' : greyId(l);
  if (h < 285 || (h < 296 && l < 0.4)) return blue(l, c);
  if (c < 0.03) return greyId(l);
  if (h < 328) return 'purple';
  return l >= 0.55 ? 'pink' : l >= 0.4 ? 'purple' : 'burgundy';
});

/** nahe Verwandte: „beige“ geplant und Creme gefunden ist fast richtig, „blau“ im Titel und Marine auf dem Foto auch */
export const COLOR_FAMILY: Record<string, string[]> = {
  blue: ['navy', 'denim', 'sky'],
  green: ['olive', 'sage'],
  beige: ['cream', 'camel', 'khaki'],
  brown: ['camel'],
  camel: ['beige', 'brown'],
  cream: ['white', 'beige'],
  white: ['cream'],
  charcoal: ['grey', 'black'],
  grey: ['charcoal'],
};
const DARK = ['black', 'navy', 'brown', 'charcoal', 'olive', 'burgundy', 'green', 'blue'];
const LIGHT = ['white', 'cream', 'beige', 'grey'];

/** könnte diese Farbe auf dem Foto auch die genannte sein? Sehr dunkle und sehr helle Töne sind am Foto schwer zu trennen. */
function couldBe(hex: string, named: string): boolean {
  const color = oklch(hex);
  return !!color && ((DARK.includes(named) && color.l < 0.45) || (LIGHT.includes(named) && color.l > 0.7));
}

/** deutlich bunt und kein Hautton: fällt schon auf kleiner Fläche auf */
function standsOut({ l, c, h }: { l: number; c: number; h: number }): boolean {
  return c >= 0.05 && !(h >= 25 && h <= 80 && c < 0.13 && l > 0.42);
}

/** nur Licht und Schatten auf derselben Farbe? */
function isShade(a: { l: number; c: number; h: number }, b: { l: number; c: number; h: number }): boolean {
  const rad = Math.PI / 180;
  const gap = Math.hypot(
    a.c * Math.cos(a.h * rad) - b.c * Math.cos(b.h * rad),
    a.c * Math.sin(a.h * rad) - b.c * Math.sin(b.h * rad),
  );
  return gap < 0.05 && Math.abs(a.l - b.l) < 0.2;
}

/** ab diesem Anteil am Foto ist eine weitere Farbe deutlich zu sehen (Streifen, Ärmel, großer Aufdruck) */
const BRIGHT_SHARE = 0.12;
/** gedeckte Farben erst ab hier, darunter sind es oft Schatten oder Haut */
const MUTED_SHARE = 0.25;
/** nennt der Shop die Farbe auch, reicht weniger */
const NAMED_SHARE = 0.05;

/**
 * Farben eines Teils aus der Foto-Analyse des Shops und den Farben, die er in Namen oder Bild-Beschreibung nennt.
 * Die Hauptfarbe steht vorne. Der Name zählt nur, wenn das Foto dazu passt („Red Wing“ macht einen Stiefel nicht rot).
 */
export function pieceColors(photo: { hex: string; share: number }[], named: string[]): { ids: string[]; hex?: string } {
  const found = [...photo].sort((a, b) => b.share - a.share);
  if (!found.length) return { ids: named.length === 1 ? named : [] };
  const near = (hex: string, name: string) => {
    const id = nearestColorId(hex);
    return id === name || !!COLOR_FAMILY[name]?.includes(id);
  };
  const name = named.length === 1 ? named[0] : undefined;
  let main = found[0];
  let id = nearestColorId(main.hex);
  if (name && !near(main.hex, name)) {
    const other = found.find((c) => c.share >= NAMED_SHARE && near(c.hex, name));
    if (other) [main, id] = [other, nearestColorId(other.hex)];
    else if (couldBe(main.hex, name)) id = name;
  }
  const mainColor = oklch(main.hex);
  const others = found.filter((c) => {
    const color = oklch(c.hex);
    if (c === main || !color || !mainColor) return false;
    if (named.includes(nearestColorId(c.hex)) && c.share >= NAMED_SHARE) return true;
    return !isShade(color, mainColor) && c.share >= (standsOut(color) ? BRIGHT_SHARE : MUTED_SHARE);
  });
  return { ids: [...new Set([id, ...others.map((c) => nearestColorId(c.hex))])], hex: main.hex };
}

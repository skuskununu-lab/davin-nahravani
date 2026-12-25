/**
 * Harte Vorgaben der Person für jedes gekaufte Teil (Davin 21.12. abends, Auftrag „Outfit-Suche optimieren“):
 *  - No-Go-Farben („Farben vermeiden“ in den Einstellungen): kein Teil, auf dem so eine Farbe deutlich zu sehen ist –
 *    auch nicht als zweite Farbe (mehrfarbig). Ein kleines Logo ist okay. Gilt für alle Bereiche und geht vor Geschmack.
 *  - Stoffe aus dem Formular: Kleidung mit bekanntem anderem Stoff fliegt raus; Teile ohne Stoff-Angabe kommen nach hinten.
 * Eigene Teile aus dem Schrank und Teile von der Merkliste sind ausgenommen (die hat die Person selbst gewählt).
 */
import { nearestColorId } from '@/data/catalog';
import { fabricMatch, fabricsForSlot, type FabricId } from '@/data/fabrics';
import type { Product } from '@/services/types';
import { hexToHsl } from '@/utils/colorHarmony';
import { remember } from '@/utils/remember';

/** Farbwörter in Titeln (DE/EN) je Farbe aus data/catalog.ts COLORS – auch gebeugt („schwarze“, „dunkelblauer“) */
const COLOR_WORDS: Record<string, RegExp> = {
  black: /schwarz|\bblack\b/i,
  white: /wei(?:ß|ss)(?!wein)|\bwhite\b/i,
  cream: /\bcreme|\bcream\b|\bivory\b|elfenbein|\b[eé]cru\b|off[- ]?white/i,
  camel: /\bcamel\b|\btan\b/i,
  navy: /\bnavy\b|\bmarine(?:blau)?\b|dunkelblau|dark ?blue|midnight ?blue/i,
  grey: /(?<!dunkel)grau\b|(?<!dunkel)graue[nmrs]?\b|\bgr[ae]y\b|meliert/i,
  charcoal: /anthrazit|charcoal|dunkelgrau|dark ?gr[ae]y/i,
  olive: /\boliv|\bolive\b/i,
  brown: /braun|\bbrown\b|\bcognac\b|\bmokka\b|schoko|chocolate/i,
  burgundy: /bordeaux|burgund|weinrot|\bwine\b|\bmaroon\b/i,
  sage: /salbei|\bsage\b|mint ?gr(?:ün|een)/i,
  sky: /hellblau|light ?blue|\bsky\b|babyblau/i,
  denim: /jeansblau|denim ?blue/i,
  coral: /koralle|\bcoral\b/i,
  rose: /\bros[eé]\b|\brosa\b|altrosa/i,
  khaki: /\bkhaki\b/i,
};

/**
 * Farben, die es im Formular nicht gibt, die KI aber plant („rote Lederjacke“, „lila Cordhose“). Vorher kannte die App
 * sie nicht und nahm irgendeine Farbe. Am Teil erkannt am Farbton des Fotos: von/bis auf dem Farbkreis, Mindest-Sättigung.
 */
const HUES: Record<string, { words: RegExp; from: number; to: number; min: number; light?: [number, number] }> = {
  red: {
    words: /(?<!wein|rosa|rost)rot(?:e[nmrs]?)?\b|(?<!(?:wine|burgundy|bordeaux|maroon)[- ])\bred\b|scarlet/i,
    from: 344,
    to: 12,
    min: 0.45,
    light: [0.3, 0.65],
  },
  orange: { words: /\borange|\brost|terr?akotta|terracotta|\brust\b/i, from: 10, to: 40, min: 0.55 },
  yellow: { words: /gelb|\byellow\b|\bsenf|mustard/i, from: 40, to: 68, min: 0.45 },
  green: {
    words: /(?<!mint|oliv)grün|(?<!(?:mint|olive|sage|khaki)[- ])\bgreen\b|smaragd|emerald/i,
    from: 70,
    to: 172,
    min: 0.15,
  },
  teal: { words: /petrol|türkis|\bteal\b|turquoise/i, from: 165, to: 205, min: 0.2 },
  blue: {
    words:
      /(?<!dunkel|hell|baby|marine|jeans|denim)blau|(?<!(?:light|baby|sky|denim|dark|midnight|navy)[- ])\bblue\b|kobalt|cobalt/i,
    from: 198,
    to: 256,
    min: 0.25,
    light: [0.25, 0.92],
  },
  purple: {
    words: /\blila|violett|\bpurple\b|flieder|aubergine|pflaume|\bplum\b|lavendel|lavender/i,
    from: 250,
    to: 325,
    min: 0.12,
  },
  pink: { words: /\bpink|fuchsia|magenta/i, from: 300, to: 352, min: 0.3, light: [0.45, 0.92] },
};
const BEIGE = /beige|sandfarb|\bsand\b|taupe|\bnude\b/i;
/** Farben ohne eigenen Eintrag in COLORS, die dort nahe Verwandte haben */
const NEAR: Record<string, string[]> = { beige: ['cream', 'khaki', 'camel'], blue: ['navy'] };

const showsHue = (hex: string, id: string): boolean => {
  const c = hexToHsl(hex);
  const h = HUES[id];
  const [dark, bright] = h?.light ?? [0.1, 0.92];
  if (!c || !h || c.s < h.min || c.l < dark || c.l > bright) return false;
  return h.from > h.to ? c.h >= h.from || c.h <= h.to : c.h >= h.from && c.h <= h.to;
};

/** ab diesem Anteil am Foto (Channel3-Farbanalyse) gilt eine Farbe als „deutlich zu sehen“, darunter z. B. ein kleines Logo */
export const VISIBLE_SHARE = 12;

/** Farben eines Teils (Farb-ids aus COLORS): aus der Foto-Analyse, sonst die Hauptfarbe */
export function colorIdsOf(p: Pick<Product, 'colorHex'> & { colorIds?: string[] }): string[] {
  if (p.colorIds?.length) return p.colorIds;
  return p.colorHex ? [nearestColorId(p.colorHex)] : [];
}

/** Farbwort direkt vor „Logo“ zählt nicht („mit schwarzem Logo“, „black logo“): ein kleines Logo ist okay */
const LOGO_WORD = /[\p{L}-]+\s+logo\w*/giu;

/** true = das Teil zeigt eine Farbe, die die Person nie tragen will (Foto-Farben oder Titel) */
export function hitsNoGoColor(p: Product & { colorIds?: string[] }, avoid?: string[] | null): boolean {
  if (!avoid?.length || p.source === 'own') return false;
  if (colorIdsOf(p).some((c) => avoid.includes(c))) return true;
  const title = `${p.name.de} ${p.name.en}`.replace(LOGO_WORD, ' ');
  return avoid.some((c) => COLOR_WORDS[c]?.test(title));
}

/** Farben (ids), die ein Text nennt – z. B. der Suchtext oder die Beschreibung der KI („dunkelblaues Overshirt“) */
export const colorsInText = remember((text): string[] => {
  // „dark grey“ ist nur Anthrazit (als No-Go zählt es weiter auch als Grau, s. hitsNoGoColor)
  const clean = text.replace(LOGO_WORD, ' ').replace(/\b(?:dark|charcoal)[- ]?gr[ae]y\b/gi, 'charcoal');
  return [
    ...Object.keys(COLOR_WORDS).filter((c) => COLOR_WORDS[c].test(clean)),
    ...Object.keys(HUES).filter((c) => HUES[c].words.test(clean)),
    ...(BEIGE.test(clean) ? ['beige'] : []),
  ];
});

/** true = auf dem Teil ist eine dieser Farben zu sehen (Foto-Farben oder Titel) */
export function showsColor(p: Product & { colorIds?: string[] }, colors: string[]): boolean {
  const near = colors.flatMap((c) => [c, ...(NEAR[c] ?? [])]);
  if (colorIdsOf(p).some((c) => near.includes(c)) || colors.some((c) => showsHue(p.colorHex, c))) return true;
  const title = `${p.name.de} ${p.name.en}`.replace(LOGO_WORD, ' ');
  return colors.some((c) => (COLOR_WORDS[c] ?? HUES[c]?.words ?? BEIGE).test(title));
}

/**
 * Teile in der Farbe, die der Plan sucht, zuerst (Live-Test 21.12.: „dunkelblaues Overshirt“ geplant, schwarzes gezeigt).
 * Nur die Reihenfolge ändert sich, sonst bleibt alles gleich.
 */
export function byPlannedColor<T extends Product>(list: T[], query: string): T[] {
  const want = colorsInText(query);
  if (!want.length) return list;
  return [...list.filter((p) => showsColor(p, want)), ...list.filter((p) => !showsColor(p, want))];
}

/**
 * Stoffe sind verbindlich (Davin 21.12.): Kleidung mit bekanntem Stoff, der keiner der gewählten ist → raus.
 * Teile ohne genaue Stoff-Angabe bleiben (sie kommen hinter die passenden, s. byFabric).
 */
export function breaksFabric(p: Pick<Product, 'slot' | 'type' | 'fabrics' | 'source'>, fabrics?: FabricId[] | null): boolean {
  const wanted = fabricsForSlot(fabrics, p.slot);
  if (!wanted.length || p.source === 'own') return false;
  const own = fabricsOf(p);
  return own.length > 0 && !fabricMatch(own, wanted);
}

/** Jeans sind Denim, auch wenn der Shop nur „Baumwolle“ schreibt */
function fabricsOf(p: Pick<Product, 'type' | 'fabrics'>): FabricId[] {
  return p.type === 'jeans' && !p.fabrics.includes('denim') ? [...p.fabrics, 'denim'] : p.fabrics;
}

/** Reihenfolge: gewählter Stoff sicher drin → zuerst, Stoff unbekannt → danach (sonst stabil) */
export function byFabric<T extends Pick<Product, 'slot' | 'type' | 'fabrics'>>(list: T[], fabrics?: FabricId[] | null): T[] {
  if (!fabrics?.length) return list;
  const rank = (p: T) => {
    const wanted = fabricsForSlot(fabrics, p.slot);
    return !wanted.length || fabricMatch(fabricsOf(p), wanted) === 2 ? 0 : 1;
  };
  return list
    .map((p, i) => ({ p, i }))
    .sort((a, b) => rank(a.p) - rank(b.p) || a.i - b.i)
    .map((x) => x.p);
}

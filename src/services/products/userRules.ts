/**
 * Harte Vorgaben der Person für jedes gekaufte Teil (Davin 21.12. abends, Auftrag „Outfit-Suche optimieren“):
 *  - No-Go-Farben (im Formular und in den Einstellungen): kein Teil, auf dem so eine Farbe deutlich zu sehen ist –
 *    auch nicht als zweite Farbe (mehrfarbig). Ein kleines Logo ist okay. Gilt für alle Bereiche und geht vor Geschmack.
 *  - Stoffe aus dem Formular: Kleidung mit bekanntem anderem Stoff fliegt raus; Teile ohne Stoff-Angabe kommen nach hinten.
 * Eigene Teile aus dem Schrank und Teile von der Merkliste sind ausgenommen (die hat die Person selbst gewählt).
 */
import { COLOR_FAMILY, nearestColorId } from '@/data/colorId';
import { fabricMatch, fabricsForSlot, type FabricId } from '@/data/fabrics';
import type { Product } from '@/services/types';
import { remember } from '@/utils/remember';

/** Farbwörter in Titeln (DE/EN) je Farbe aus data/catalog.ts COLORS – auch gebeugt („schwarze“, „dunkelblauer“) */
const COLOR_WORDS: Record<string, RegExp> = {
  black: /schwarz|\bblack\b/i,
  white: /wei(?:ß|ss)(?!wein|gold)|\bwhite\b(?! gold)/i,
  cream: /\bcreme|\bcream\b|\bivory\b|elfenbein|\b[eé]cru\b|off[- ]?white/i,
  camel: /\bcamel\b|\btan\b|\bcognac|hellbraun|light ?brown/i,
  navy: /\bnavy\b|\bmarine(?:blau)?\b|dunkelblau|dark ?blue|midnight ?blue/i,
  grey: /(?<!dunkel)grau\b|(?<!dunkel)graue[nmrs]?\b|\bgr[ae]y\b|meliert/i,
  charcoal: /anthrazit|charcoal|dunkelgrau|dark ?gr[ae]y/i,
  olive: /\boliv|\bolive\b/i,
  brown: /(?<!hell)braun|(?<!light )\bbrown\b|\bmokka\b|schoko|chocolate/i,
  burgundy: /bordeaux|burgund|weinrot|dunkelrot|dark ?red|\bwine\b|\bmaroon\b/i,
  sage: /salbei|\bsage\b|mint ?gr(?:ün|een)/i,
  sky: /hellblau|light ?blue|\bsky\b|babyblau/i,
  denim: /jeansblau|denim ?blue/i,
  coral: /koralle|\bcoral\b/i,
  rose: /\bros[eé]\b(?! gold)|\brosa\b|altrosa/i,
  khaki: /\bkhaki\b/i,
  red: /(?<!wein|rosa|rost|dunkel)rot(?:e[nmrs]?)?\b|(?<!(?:wine|burgundy|bordeaux|maroon|dark)[- ])\bred\b(?! wing)|scarlet/i,
  orange: /\borange|\brost|terr?akotta|terracotta|\brust\b/i,
  yellow: /gelb|\byellow\b|\bsenf|mustard/i,
  green: /(?<!mint|oliv)grün|(?<!(?:mint|olive|sage|khaki)[- ])\bgreen\b|smaragd|emerald/i,
  teal: /petrol|türkis|\bteal\b|turquoise/i,
  blue: /(?<!dunkel|hell|baby|marine|jeans|denim)blau|(?<!(?:light|baby|sky|denim|dark|midnight|navy)[- ])\bblue\b|kobalt|cobalt/i,
  purple: /\blila|violett|\bpurple\b|flieder|aubergine|pflaume|\bplum\b|lavendel|lavender/i,
  pink: /\bpink|fuchsia|magenta/i,
  beige: /beige|sandfarb|\bsand\b|taupe|\bnude\b/i,
};

/** Farben eines Teils (Farb-ids aus COLORS), Hauptfarbe zuerst: aus der Foto-Analyse, sonst die Hauptfarbe */
export function colorIdsOf(p: Pick<Product, 'colorHex' | 'colorIds'>): string[] {
  if (p.colorIds?.length) return p.colorIds;
  return p.colorHex ? [nearestColorId(p.colorHex)] : [];
}

/** Farbwort direkt vor einem kleinen Detail zählt nicht („mit schwarzem Logo“, „red stitching“) */
const SMALL_DETAIL = /[\p{L}-]+\s+(?:logo|naht\b|nähte|stitch|piping|paspel|detail|akzent|accent)\w*/giu;

/** Farben im Namen des Teils, ohne kleine Details */
const namedColors = remember((name): string[] => {
  const title = name.replace(SMALL_DETAIL, ' ');
  return Object.keys(COLOR_WORDS).filter((c) => COLOR_WORDS[c].test(title));
});

/** true = das Teil zeigt eine Farbe, die die Person nie tragen will (Foto-Farben oder Titel) */
export function hitsNoGoColor(p: Product, avoid?: string[] | null): boolean {
  if (!avoid?.length || p.source === 'own') return false;
  if (colorIdsOf(p).some((c) => avoid.includes(c))) return true;
  return namedColors(`${p.name.de} ${p.name.en}`).some((c) => avoid.includes(c));
}

/** Farben (ids), die ein Text nennt – z. B. der Suchtext oder die Beschreibung der KI („dunkelblaues Overshirt“) */
export const colorsInText = remember((text): string[] => {
  // „dark grey“ ist nur Anthrazit (als No-Go zählt es weiter auch als Grau, s. hitsNoGoColor)
  const clean = text.replace(SMALL_DETAIL, ' ').replace(/\b(?:dark|charcoal)[- ]?gr[ae]y\b/gi, 'charcoal');
  return Object.keys(COLOR_WORDS).filter((c) => COLOR_WORDS[c].test(clean));
});

/** Wie gut trifft das Teil die gesuchten Farben? 2 = genau, 1 = nahe Verwandte (Creme statt Beige), 0 = andere Farbe */
export function colorMatch(p: Product, colors: string[]): 0 | 1 | 2 {
  const own = colorIdsOf(p);
  const named = namedColors(`${p.name.de} ${p.name.en}`);
  if (colors.some((c) => own.includes(c) || named.includes(c))) return 2;
  return colors.some((c) => COLOR_FAMILY[c]?.some((near) => own.includes(near))) ? 1 : 0;
}

/** true = auf dem Teil ist eine dieser Farben zu sehen (Foto-Farben oder Titel) */
export const showsColor = (p: Product, colors: string[]): boolean => colorMatch(p, colors) > 0;

/**
 * Teile in der Farbe, die der Plan sucht, zuerst (Live-Test 21.12.: „dunkelblaues Overshirt“ geplant, schwarzes gezeigt).
 * Nur die Reihenfolge ändert sich, sonst bleibt alles gleich.
 */
export function byPlannedColor<T extends Product>(list: T[], query: string): T[] {
  const want = colorsInText(query);
  if (!want.length) return list;
  return [2, 1, 0].flatMap((match) => list.filter((p) => colorMatch(p, want) === match));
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

/**
 * Harte Vorgaben der Person für jedes gekaufte Teil (Davin 21.12. abends, Auftrag „Outfit-Suche optimieren“):
 *  - No-Go-Farben („Farben vermeiden“ in den Einstellungen): kein Teil, auf dem so eine Farbe deutlich zu sehen ist –
 *    auch nicht als zweite Farbe (mehrfarbig). Ein kleines Logo ist okay. Gilt für alle Bereiche und geht vor Geschmack.
 *  - Stoffe aus dem Formular: Kleidung mit bekanntem anderem Stoff fliegt raus; Teile ohne Stoff-Angabe kommen nach hinten.
 * Eigene Teile aus dem Schrank und Teile von der Merkliste sind ausgenommen (die hat die Person selbst gewählt).
 */
import { nearestColorId } from '@/data/catalog';
import type { FabricId, Product, Slot } from '@/services/types';

/** Farbwörter in Titeln (DE/EN) je Farbe aus data/catalog.ts COLORS – auch gebeugt („schwarze“, „dunkelblauer“) */
const COLOR_WORDS: Record<string, RegExp> = {
  black: /schwarz|\bblack\b/i,
  white: /wei(?:ß|ss)(?!wein)|\bwhite\b/i,
  cream: /\bcreme|\bcream\b|\bivory\b|elfenbein|\b[eé]cru\b|off-?white/i,
  camel: /\bcamel\b/i,
  navy: /\bnavy\b|\bmarine(?:blau)?\b|dunkelblau/i,
  grey: /(?<!dunkel)grau\b|(?<!dunkel)graue[nmrs]?\b|\bgr[ae]y\b|meliert/i,
  charcoal: /anthrazit|charcoal|dunkelgrau/i,
  olive: /\boliv|\bolive\b/i,
  brown: /braun|\bbrown\b|\bcognac\b|\bmokka\b|schoko|chocolate/i,
  burgundy: /bordeaux|burgund|weinrot|\bwine\b/i,
  sage: /salbei|\bsage\b|mintgrün/i,
  sky: /hellblau|light ?blue|\bsky\b|babyblau/i,
  denim: /jeansblau|denim ?blue/i,
  coral: /koralle|\bcoral\b/i,
  rose: /\bros[eé]\b|\brosa\b|altrosa/i,
  khaki: /\bkhaki\b/i,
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
export function colorsInText(text: string): string[] {
  const clean = text.replace(LOGO_WORD, ' ');
  return Object.keys(COLOR_WORDS).filter((c) => COLOR_WORDS[c].test(clean));
}

/** true = auf dem Teil ist eine dieser Farben zu sehen (Foto-Farben oder Titel) */
export function showsColor(p: Product & { colorIds?: string[] }, colors: string[]): boolean {
  if (colorIdsOf(p).some((c) => colors.includes(c))) return true;
  const title = `${p.name.de} ${p.name.en}`.replace(LOGO_WORD, ' ');
  return colors.some((c) => COLOR_WORDS[c]?.test(title));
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

/** Stoff-Vorgabe gilt für Kleidung (Schuhe, Mützen, Taschen haben eigene Materialien) */
const FABRIC_SLOTS: Slot[] = ['top', 'bottom', 'outer'];

/**
 * Stoffe sind verbindlich (Davin 21.12.): Kleidung mit bekanntem Stoff, der keiner der gewählten ist → raus.
 * Teile ohne Stoff-Angabe bleiben (sie kommen hinter die passenden, s. byFabric).
 */
export function breaksFabric(p: Pick<Product, 'slot' | 'type' | 'fabrics' | 'source'>, fabrics?: FabricId[] | null): boolean {
  if (!fabrics?.length || p.source === 'own' || !FABRIC_SLOTS.includes(p.slot)) return false;
  const own = fabricsOf(p);
  return own.length > 0 && !own.some((f) => accepted(fabrics).includes(f));
}

/** Jeans sind Denim, auch wenn der Shop nur „Baumwolle“ schreibt */
function fabricsOf(p: Pick<Product, 'type' | 'fabrics'>): FabricId[] {
  return p.type === 'jeans' && !p.fabrics.includes('denim') ? [...p.fabrics, 'denim'] : p.fabrics;
}

/** „Wolle“ gewählt → Kaschmir zählt mit (ist auch Wolle) */
function accepted(fabrics: FabricId[]): FabricId[] {
  return fabrics.includes('wool') && !fabrics.includes('cashmere') ? [...fabrics, 'cashmere'] : fabrics;
}

/** Reihenfolge: gewählter Stoff sicher drin → zuerst, Stoff unbekannt → danach (sonst stabil) */
export function byFabric<T extends Pick<Product, 'slot' | 'type' | 'fabrics'>>(list: T[], fabrics?: FabricId[] | null): T[] {
  if (!fabrics?.length) return list;
  const ok = accepted(fabrics);
  const rank = (p: T) => (!FABRIC_SLOTS.includes(p.slot) ? 0 : fabricsOf(p).some((f) => ok.includes(f)) ? 0 : 1);
  return list
    .map((p, i) => ({ p, i }))
    .sort((a, b) => rank(a.p) - rank(b.p) || a.i - b.i)
    .map((x) => x.p);
}

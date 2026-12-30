/**
 * "Die App lernt deinen Geschmack."
 * Jede Aktion (speichern, tauschen, wünschen) verschiebt ein paar
 * Zahlen. Diese Zahlen fließen in die Auswahl der nächsten Outfits ein
 * und werden der echten KI als Hinweis mitgegeben.
 */
import type { SeenLook } from '@/data/styleReading';
import { nichesInText, nichesOfProduct } from '@/services/niches';
import { traitsOf } from '@/services/products/styleScore';
import { colorIdsOf } from '@/services/products/userRules';
import type { Outfit, OutfitRequest, Product, TasteProfile } from '@/services/types';

function bump<K extends string>(map: Partial<Record<K, number>>, key: K, by: number) {
  map[key] = Math.round(((map[key] ?? 0) + by) * 100) / 100;
}

function clone(t: TasteProfile): TasteProfile {
  return {
    styles: { ...t.styles },
    colors: { ...t.colors },
    types: { ...t.types },
    brands: { ...t.brands },
    tiers: { ...t.tiers },
    niches: { ...(t.niches ?? {}) },
    ...(t.looks ? { looks: { ...t.looks } } : {}),
    traits: { ...(t.traits ?? {}) },
    events: t.events,
  };
}

export function learnFromProducts(t: TasteProfile, products: Product[], weight: number): TasteProfile {
  const next = clone(t);
  products.forEach((p) => {
    p.styles.forEach((s) => bump(next.styles, s, weight * 0.3));
    const color = colorIdsOf(p)[0];
    if (color) bump(next.colors, color, weight);
    bump(next.types, p.type, weight * 0.5);
    bump(next.brands, p.brand, weight * 0.4);
    bump(next.tiers, p.tier, weight * 0.4);
    nichesOfProduct(p).forEach((n) => bump(next.niches!, n, weight * 0.4));
    traitsOf(p).forEach((id) => bump(next.traits!, id, weight * 0.3));
  });
  next.events += 1;
  return next;
}

/**
 * Wiederkehrende Entscheidungen (Davin 21.12.): was jemand im Formular immer wieder wählt (Stile, Farben)
 * zählt ein bisschen – weniger als Speichern, damit ein einmaliger Wunsch das Profil nicht kippt.
 */
export function learnFromChoices(t: TasteProfile, request: Pick<OutfitRequest, 'styles' | 'colors'>): TasteProfile {
  if (!request.styles.length && !(request.colors ?? []).length) return t;
  const next = clone(t);
  request.styles.forEach((s) => bump(next.styles, s, 0.2));
  (request.colors ?? []).forEach((c) => bump(next.colors, c, 0.2));
  next.events += 1;
  return next;
}

/** Nischen-Stile aus Text (Chat-Nachricht, eigene Stil-Worte): „was im Gorpcore-Stil“ → Gorpcore zählt */
export function learnFromText(t: TasteProfile, text: string, weight = 0.6): TasteProfile {
  const found = nichesInText(text);
  if (!found.length) return t;
  const next = clone(t);
  found.forEach((n) => bump(next.niches!, n, weight));
  next.events += 1;
  return next;
}

/**
 * Was die KI auf den Referenzfotos erkannt hat: Stile, Schnitte, Stoffe, Muster und Farben. Die Zahl sagt, auf wie vielen
 * Fotos etwas zu sehen war: Wiederkehrendes steht sofort im Profil, Einmaliges erst beim zweiten Mal (s. topPreferences).
 */
export function learnFromLooks(t: TasteProfile, look: SeenLook): TasteProfile {
  const next = clone(t);
  next.looks ??= {};
  Object.entries(look.styles).forEach(([name, n]) => bump(next.looks!, name, 0.3 * n));
  Object.entries(look.traits).forEach(([id, n]) => bump(next.traits!, id, 0.3 * n!));
  Object.entries(look.colors).forEach(([id, n]) => bump(next.colors, id, 0.15 * n));
  next.events += 1;
  return next;
}

export const learnFromSave = (t: TasteProfile, items: Product[]) => learnFromProducts(t, items, 1);

/** Daumen hoch/runter für ein Outfit (Davin 21.12.): 1 = gefällt, -1 = gefällt nicht, 0 = keine Bewertung */
export type Rating = 1 | -1 | 0;
const RATING_WEIGHT: Record<Rating, number> = { 1: 0.8, [-1]: -0.5, 0: 0 };

/**
 * Bewertung ändern: nur der Unterschied zählt – zurücknehmen oder umentscheiden hebt das Alte genau wieder auf.
 * Daumen hoch zählt etwas weniger als Speichern (1), Daumen runter schiebt Stil, Farben und Marken zurück.
 */
export function learnFromRating(t: TasteProfile, items: Product[], before: Rating, after: Rating): TasteProfile {
  const delta = RATING_WEIGHT[after] - RATING_WEIGHT[before];
  const shop = items.filter((p) => p.source !== 'own');
  return delta && shop.length ? learnFromProducts(t, shop, delta) : t;
}

/**
 * Tauschen (Davin 25.12.: erst lernen, wenn sich etwas wiederholt): ein Tausch allein sagt noch nicht, ob Farbe, Schnitt
 * oder Preis gestört hat. Ab dem zweiten Mal dasselbe steht es im Profil (s. KNOWN).
 */
export function learnFromSwap(t: TasteProfile, removed: Product, chosen: Product): TasteProfile {
  return learnFromProducts(learnFromProducts(t, [removed], -0.3), [chosen], 0.5);
}

/** ab hier gilt eine Vorliebe oder Abneigung als bekannt: einmal gespeichert oder mehrmals dasselbe gewählt */
const KNOWN = 0.6;
/** Stile, Arten, Marken und Preisklassen zählen je Teil nur etwa halb (s. learnFromProducts) */
const KNOWN_HALF = 0.3;

/** Die stärksten Vorlieben, z. B. für die Profil-Seite oder den KI-Hinweis. */
export function topPreferences(t: TasteProfile, limit = 3) {
  const top = <K extends string>(map: Partial<Record<K, number>>, from = KNOWN) =>
    (Object.entries(map) as [K, number][])
      .filter(([, v]) => v >= from)
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([k]) => k);
  const avoid = (map: Record<string, number>) =>
    Object.entries(map)
      .filter(([, v]) => v <= -KNOWN)
      .sort((a, b) => a[1] - b[1])
      .slice(0, limit)
      .map(([k]) => k);
  return {
    styles: top(t.styles, KNOWN_HALF),
    colors: top(t.colors),
    types: top(t.types, KNOWN_HALF),
    brands: top(t.brands, KNOWN_HALF),
    tiers: top(t.tiers, KNOWN_HALF),
    niches: top(t.niches ?? {}),
    looks: top(t.looks ?? {}),
    traits: top(t.traits ?? {}),
    avoidColors: avoid(t.colors),
  };
}

/**
 * Wie gut passt ein fertiges Outfit zum gelernten Geschmack? (0 … 0,2, für das Outfit des Tages)
 * Bewusst kleiner als der Bonus für die selbst gewählten Stile (0,3) – was jemand auswählt, geht vor.
 */
export function tasteFit(o: Outfit, t: TasteProfile | null | undefined): number {
  if (!t || t.events < 3) return 0;
  const prefs = topPreferences(t, 4);
  let hits = 0;
  let misses = 0;
  o.items.forEach((p) => {
    const color = colorIdsOf(p)[0];
    if (color && prefs.colors.includes(color)) hits++;
    if (color && prefs.avoidColors.includes(color)) misses++;
    if (prefs.brands.includes(p.brand)) hits++;
    if (p.styles.some((s) => prefs.styles.includes(s))) hits++;
    if (nichesOfProduct(p).some((n) => prefs.niches.includes(n))) hits += 2;
  });
  return Math.max(-0.2, Math.min(0.2, hits * 0.04 - misses * 0.1));
}

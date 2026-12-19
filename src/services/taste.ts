/**
 * "Die App lernt deinen Geschmack."
 * Jede Aktion (speichern, tauschen, Inspiration wählen) verschiebt ein paar
 * Zahlen. Diese Zahlen fließen in die Auswahl der nächsten Outfits ein
 * und werden der echten KI als Hinweis mitgegeben.
 */
import { colorIdFromHex } from '@/data/catalog';
import type { Product, StyleId, TasteProfile } from '@/services/types';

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
    events: t.events,
  };
}

export function learnFromProducts(t: TasteProfile, products: Product[], weight: number): TasteProfile {
  const next = clone(t);
  products.forEach((p) => {
    p.styles.forEach((s) => bump(next.styles, s, weight * 0.3));
    const color = colorIdFromHex(p.colorHex);
    if (color) bump(next.colors, color, weight);
    bump(next.types, p.type, weight * 0.5);
    bump(next.brands, p.brand, weight * 0.4);
    bump(next.tiers, p.tier, weight * 0.4);
  });
  next.events += 1;
  return next;
}

export function learnFromStyles(t: TasteProfile, styles: StyleId[], weight = 0.5): TasteProfile {
  const next = clone(t);
  styles.forEach((s) => bump(next.styles, s, weight));
  next.events += 1;
  return next;
}

export const learnFromSave = (t: TasteProfile, items: Product[]) => learnFromProducts(t, items, 1);

export function learnFromSwap(t: TasteProfile, removed: Product, chosen: Product): TasteProfile {
  return learnFromProducts(learnFromProducts(t, [removed], -0.6), [chosen], 1);
}

/** Die stärksten Vorlieben, z. B. für die Profil-Seite oder den KI-Hinweis. */
export function topPreferences(t: TasteProfile, limit = 3) {
  const top = <K extends string>(map: Partial<Record<K, number>>) =>
    (Object.entries(map) as [K, number][])
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([k]) => k);
  const avoid = (map: Record<string, number>) =>
    Object.entries(map)
      .filter(([, v]) => v < -0.5)
      .sort((a, b) => a[1] - b[1])
      .slice(0, limit)
      .map(([k]) => k);
  return {
    styles: top(t.styles),
    colors: top(t.colors),
    types: top(t.types),
    brands: top(t.brands),
    tiers: top(t.tiers),
    avoidColors: avoid(t.colors),
  };
}

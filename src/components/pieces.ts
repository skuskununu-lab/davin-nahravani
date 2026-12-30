import type { Product, Slot } from '@/services/types';

const ORDER: Slot[] = ['head', 'outer', 'top', 'bottom', 'shoes', 'accessory'];

/** Teile von Kopf bis Fuß sortieren (Accessoires am Ende). */
export function sortHeadToToe(items: Product[]): Product[] {
  return [...items].sort((a, b) => ORDER.indexOf(a.slot) - ORDER.indexOf(b.slot));
}

import { CATALOG } from '@/data/catalog';
import type { Product } from '@/services/types';

import type { ProductProvider, ProductQuery } from './types';

export type { ProductProvider, ProductQuery } from './types';

export function matchesGender(product: Product, gender: Product['gender']): boolean {
  if (gender === 'unisex') return true;
  return product.gender === gender || product.gender === 'unisex';
}

/** Demo-Quelle: durchsucht den erfundenen Katalog. */
export const demoProvider: ProductProvider = {
  id: 'demo',
  async search(query: ProductQuery) {
    const text = query.text?.toLowerCase().trim();
    const results = CATALOG.filter(
      (p) =>
        matchesGender(p, query.gender) &&
        (!query.slot || p.slot === query.slot) &&
        (!query.type || p.type === query.type) &&
        (!query.tier || p.tier === query.tier) &&
        (!text ||
          [p.name.de, p.name.en, p.brand, p.colorName.de, p.colorName.en, ...p.fabrics]
            .join(' ')
            .toLowerCase()
            .includes(text)),
    );
    return results.slice(0, query.limit ?? 50);
  },
  async getById(id: string) {
    return CATALOG.find((p) => p.id === id);
  },
};

/**
 * Hier kommen später weitere Quellen dazu, z. B.:
 *   export const awinProvider: ProductProvider = { ... }
 * und die App fragt dann alle Quellen und mischt die Ergebnisse.
 */
export const productProviders: ProductProvider[] = [demoProvider];

export function getProductSync(id: string): Product | undefined {
  return CATALOG.find((p) => p.id === id);
}

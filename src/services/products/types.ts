import type { Gender, GarmentType, PriceTier, Product, Slot } from '@/services/types';

export interface ProductQuery {
  gender: Gender;
  slot?: Slot;
  type?: GarmentType;
  tier?: PriceTier | null;
  /** Freitext, z. B. "Kaschmir Pullover Camel" */
  text?: string;
  limit?: number;
}

/**
 * Eine Produkt-Quelle. Heute gibt es nur den Demo-Katalog.
 *
 * Geplant (legal, ohne Scraping):
 *  - Affiliate-Netzwerke: Produkt-Feeds von Shops über z. B. Awin,
 *    Rakuten Advertising, CJ, Impact. Viele Luxus-Shops sind dort vertreten.
 *  - Shopping-Suche: eine offizielle Such-API, die auf Shops verlinkt.
 *
 * Wichtig: Diese Quellen laufen auf dem Server (API-Route), weil dort die
 * geheimen Schlüssel liegen. Die App selbst kennt keine Schlüssel.
 */
export interface ProductProvider {
  id: string;
  search(query: ProductQuery): Promise<Product[]>;
  getById(id: string): Promise<Product | undefined>;
}

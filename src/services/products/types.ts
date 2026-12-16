import type { Audience, GarmentType, PriceTier, Product, Slot, StyleId } from '@/services/types';

export interface ProductQuery {
  /** Damen- oder Herren-Outfit – wird streng eingehalten */
  gender: Audience;
  slot: Slot;
  /** gewünschte Art, z. B. "coat" */
  type?: GarmentType;
  /** Suchtext, z. B. "Herren Kaschmirpullover camel Rundhals" */
  text?: string;
  /** Höchstpreis in € für dieses Teil */
  maxPrice?: number | null;
  /** Preisniveau als Hinweis */
  tier?: PriceTier | null;
  styles?: StyleId[];
  limit?: number;
}

/**
 * Eine Produkt-Quelle.
 *  - `demo`: erfundener Beispiel-Katalog (läuft ohne Schlüssel)
 *  - `channel3`: echte Produkte aus Online-Shops mit Foto und direktem
 *    Produktlink (braucht CHANNEL3_API_KEY, läuft nur auf dem Server)
 *
 * Später können Affiliate-Netzwerke (Awin, CJ, Rakuten …) dazukommen.
 * Quellen mit Schlüssel laufen immer auf dem Server, nie in der App.
 */
export interface ProductProvider {
  id: 'demo' | 'channel3';
  search(query: ProductQuery): Promise<Product[]>;
  /** Foto-Prüfung (nur Server): passendes Foto pro Produkt-ID oder null = kein Foto passt; null = keine Prüfung möglich */
  pickPhotos?(products: Product[]): Promise<Map<string, string | null> | null>;
  /** true = nur planen, die Teile sucht danach die App (siehe StylistRequestBody.deferProducts) */
  defer?: boolean;
}

export class ProductSourceError extends Error {
  constructor(
    public readonly reason: 'auth' | 'credits' | 'rate' | 'network' | 'http',
    message: string,
  ) {
    super(message);
    this.name = 'ProductSourceError';
  }
}

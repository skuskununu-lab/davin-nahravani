/**
 * Echte Preise aus den Shops (geprüft mit scripts/catalog/browse.mjs, erzeugt mit scripts/catalog/prices.mjs).
 * Schlüssel = "Marke Modell|Link". was = alter Preis, wenn der Shop das Teil reduziert hat.
 * Nicht von Hand ändern.
 */
export interface LivePrice {
  price: number;
  was?: number;
  checked: string;
}

export const LIVE_PRICES: Record<string, LivePrice> = {};

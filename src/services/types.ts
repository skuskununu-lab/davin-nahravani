/**
 * Gemeinsame Datentypen der App.
 * Alles, was zwischen App, KI und Produkt-Quellen ausgetauscht wird, steht hier.
 */

export type Locale = 'de' | 'en';
export type Localized = Record<Locale, string>;

export type Gender = 'women' | 'men' | 'unisex';

/** Wo ein Teil am Körper sitzt – bestimmt die Reihenfolge im Flat-Lay. */
export type Slot = 'head' | 'outer' | 'top' | 'bottom' | 'shoes' | 'accessory';

export type GarmentType =
  | 'cap'
  | 'beanie'
  | 'bucket'
  | 'tshirt'
  | 'shirt'
  | 'sweater'
  | 'hoodie'
  | 'blazer'
  | 'jacket'
  | 'coat'
  | 'trousers'
  | 'jeans'
  | 'shorts'
  | 'skirt'
  | 'sneakers'
  | 'boots'
  | 'loafers'
  | 'heels'
  | 'bag'
  | 'scarf';

export type StyleId =
  | 'oldmoney'
  | 'minimal'
  | 'streetwear'
  | 'smartcasual'
  | 'sporty'
  | 'classic'
  | 'boho'
  | 'avantgarde';

export type OccasionId =
  | 'everyday'
  | 'office'
  | 'date'
  | 'party'
  | 'wedding'
  | 'sport'
  | 'travel'
  | 'interview';

export type PriceTier = 'budget' | 'mid' | 'premium' | 'luxury';

export type FabricId =
  | 'cotton'
  | 'linen'
  | 'wool'
  | 'cashmere'
  | 'silk'
  | 'denim'
  | 'leather'
  | 'technical'
  | 'suede';

/** Ein kaufbares Produkt (heute Beispieldaten, später aus Affiliate-Feeds / Shopping-Suche). */
export interface Product {
  id: string;
  name: Localized;
  brand: string;
  slot: Slot;
  type: GarmentType;
  gender: Gender;
  colorName: Localized;
  colorHex: string;
  fabrics: FabricId[];
  /** 1 = sehr leicht, 5 = sehr warm */
  warmth: 1 | 2 | 3 | 4 | 5;
  /** 1 = sehr lässig, 5 = sehr formell */
  formality: 1 | 2 | 3 | 4 | 5;
  styles: StyleId[];
  occasions: OccasionId[];
  price: number;
  currency: 'EUR';
  tier: PriceTier;
  shop: string;
  /** Link zum Shop / zur Suche. Bei Affiliate-Produkten ist das der Tracking-Link. */
  url: string;
  /** Woher das Produkt kommt – wichtig für Transparenz (z. B. "Anzeige"). */
  source: 'demo' | 'affiliate' | 'shopping-search';
  imageUrl?: string;
}

/** Was die Person auf der Startseite einstellt. */
export interface OutfitRequest {
  gender: Gender;
  occasion: OccasionId | null;
  styles: StyleId[];
  budget: PriceTier | null;
  /** Temperatur in °C, manuell eingegeben */
  temperature: number | null;
  rain: boolean;
  fabrics: FabricId[];
  /** Wunschfarben (Farb-IDs aus dem Katalog), z. B. aus dem Chat */
  colors?: string[];
  /** Freitext, z. B. aus dem Chat oder einer Inspiration */
  note?: string;
  /** Name einer Inspiration aus dem Feed */
  inspirationId?: string;
}

export interface Outfit {
  id: string;
  title: string;
  description: string;
  /** Produkt-IDs in Flat-Lay-Reihenfolge */
  items: Product[];
  createdAt: number;
  request: OutfitRequest;
  /** Wer das Outfit gebaut hat – echte KI oder Demo-Logik */
  generatedBy: 'claude' | 'demo';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  /** lokale Bild-URIs (nur zur Anzeige in der App) */
  imageUris?: string[];
  /** IDs der Outfits, die zu dieser Antwort gehören */
  outfitIds?: string[];
  createdAt: number;
}

/** Ein Referenzbild, wie es an die KI geschickt wird. */
export interface ReferenceImage {
  uri: string;
  base64?: string;
  mimeType?: string;
}

export interface User {
  id: string;
  name: string;
  email?: string;
  provider: 'apple' | 'google' | 'demo';
}

/** Gelernter Geschmack: positive Werte = mag die Person, negative = eher nicht. */
export interface TasteProfile {
  styles: Partial<Record<StyleId, number>>;
  colors: Record<string, number>;
  types: Partial<Record<GarmentType, number>>;
  brands: Record<string, number>;
  tiers: Partial<Record<PriceTier, number>>;
  events: number;
}

export const emptyTaste = (): TasteProfile => ({
  styles: {},
  colors: {},
  types: {},
  brands: {},
  tiers: {},
  events: 0,
});

export const defaultRequest = (): OutfitRequest => ({
  gender: 'women',
  occasion: null,
  styles: [],
  budget: null,
  temperature: null,
  rain: false,
  fabrics: [],
});

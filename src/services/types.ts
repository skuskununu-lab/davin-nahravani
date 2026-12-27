/**
 * Gemeinsame Datentypen der App.
 * Alles, was zwischen App, KI und Produkt-Quellen ausgetauscht wird, steht hier.
 */

import type { FabricId } from '@/data/fabrics';
import { GARMENTS, GARMENT_TYPES } from '@/data/garments';
import type { TraitId } from '@/data/traits';

export type Locale = 'de' | 'en';
export type Localized = Record<Locale, string>;

export type Gender = 'women' | 'men' | 'unisex';
/** Für wen das Outfit ist. Damen = Damen-Outfit, Herren = Herren-Outfit – nie gemischt. */
export type Audience = 'women' | 'men';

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
  | 'scarf'
  | 'watch'
  | 'belt'
  | 'sunglasses'
  | 'jewelry';

export type StyleId = 'oldmoney' | 'minimal' | 'streetwear' | 'smartcasual' | 'sporty' | 'classic' | 'boho' | 'avantgarde';

export type OccasionId = 'everyday' | 'office' | 'date' | 'party' | 'wedding' | 'sport' | 'travel' | 'interview';

export type PriceTier = 'budget' | 'mid' | 'premium' | 'luxury';

export type { FabricId };

/** Woher ein Teil kommt. */
export type ProductSource = 'demo' | 'channel3' | 'affiliate' | 'own';

/** Ein kaufbares Produkt (Demo-Katalog, echte Shopping-Suche) oder ein eigenes Teil aus dem Schrank. */
export interface Product {
  id: string;
  name: Localized;
  brand: string;
  slot: Slot;
  type: GarmentType;
  gender: Gender;
  colorName: Localized;
  colorHex: string;
  /** alle deutlich sichtbaren Farben laut Foto-Analyse des Shops (Farb-ids aus COLORS), für No-Go-Farben */
  colorIds?: string[];
  fabrics: FabricId[];
  /** Merkmale aus den Bild-Beschreibungen des Shops (gestreift, Aufdruck …), die im Namen oft fehlen */
  seen?: TraitId[];
  /** 1 = sehr leicht, 5 = sehr warm */
  warmth: 1 | 2 | 3 | 4 | 5;
  /** 1 = sehr lässig, 5 = sehr formell */
  formality: 1 | 2 | 3 | 4 | 5;
  styles: StyleId[];
  occasions: OccasionId[];
  price: number;
  /** alter Preis, wenn der Shop das Teil gerade reduziert hat (durchgestrichen) */
  originalPrice?: number;
  /** in so vielen Shops verglichen; der Link führt zum preiswertesten (Davin, 16.12. 22:18) */
  shopCount?: number;
  /** für dieses Outfit gesucht (Herren/Damen): die Foto-Prüfung lehnt Teile fürs andere Geschlecht ab, auch wenn der Shop „unisex“ sagt */
  forGender?: Audience;
  /** wann der Preis im Shop geprüft wurde (JJJJ-MM-TT) */
  priceCheckedAt?: string;
  /** wann Preis und Verfügbarkeit zuletzt bei Channel3 nachgesehen wurden (ms, nur nach echter Prüfung gesetzt) */
  checkedAt?: number;
  /** true = bei der letzten Prüfung nicht mehr kaufbar (dann kein Kaufen-Knopf) */
  soldOut?: boolean;
  /** Größen laut Shop, umgerechnet in die Größen der App (products/sizes.ts); fehlt = der Shop nennt keine lesbaren */
  sizes?: AppSizes;
  /** ISO-Währung, z. B. "EUR" */
  currency: string;
  tier: PriceTier;
  shop: string;
  /** Direkter Link zur Produktseite im Shop (bei Demo-Produkten: eine Suche). */
  url: string;
  /** Woher das Produkt kommt – wichtig für Transparenz (z. B. "Anzeige"). */
  source: ProductSource;
  /** Echtes Produktfoto aus dem Shop (bei eigenen Teilen: dein Foto). */
  imageUrl?: string;
  /** weitere Shop-Fotos desselben Teils (ohne Model), bestes zuerst – daraus sucht die Foto-Prüfung das passendste aus */
  gallery?: string[];
  /** true = die Foto-Prüfung hat ein passendes Foto (nur das Teil, ausgelegt) gefunden */
  photoOk?: boolean;
  /** Shop sagt: Hauptfoto ist flach ausgelegt / reines Produktfoto (Ersatz, wenn die Foto-Prüfung nicht läuft) */
  flatShot?: boolean;
  /** Schuhe: laut Shop gibt es ein Foto mit beiden Schuhen (nur dafür lohnt sich die Foto-Prüfung) */
  pairShot?: boolean;
  /** Demo-Teile: freigestelltes Produktfoto, das fest in der App liegt (Schlüssel in data/packshots.ts) */
  packshot?: string;
}

/** Größen der App (Kleidung „M“, Schuhe „42“): kaufbar / geführt, aber gerade ausverkauft */
export interface AppSizes {
  in: string[];
  out: string[];
}

/** Wetter für eine Reise (Davin 26.12.), beim Einstellen einmal nachgesehen */
export interface Trip {
  place: string;
  /** 1 bis 12; null = in den nächsten Tagen */
  month: number | null;
  temperature: number;
  /** gefühlt, mit Wind (nur bei einer Vorhersage) */
  feels?: number;
  rain: boolean;
}

/** Was die Person auf der Startseite einstellt. */
export type ClothingSize = 'XS' | 'S' | 'M' | 'L' | 'XL' | 'XXL' | '3XL';
/** Schuhgrößen (EU), die man einstellen kann */
export const SHOE_SIZES = Array.from({ length: 15 }, (_, i) => 35 + i);

export interface OutfitRequest {
  gender: Audience;
  /** Alter in Jahren – die KI passt den Stil an (siehe data/age.ts) */
  age?: number | null;
  /** Konfektionsgröße */
  size?: ClothingSize | null;
  /** Schuhgröße (EU) */
  shoeSize?: number | null;
  occasion: OccasionId | null;
  styles: StyleId[];
  /** Preisniveau als Stil-Hinweis (z. B. aus dem Chat: "edler", "günstiger"). Die €-Grenzen gehen immer vor. */
  budget: PriceTier | null;
  /** Harte Obergrenze in € fürs ganze Outfit */
  maxBudget: number | null;
  /** Harte Obergrenze in € für ein einzelnes Teil */
  maxItemPrice: number | null;
  /** Temperatur in °C, manuell eingegeben */
  temperature: number | null;
  rain: boolean;
  fabrics: FabricId[];
  /** Wunschfarben (Farb-IDs aus dem Katalog), z. B. aus dem Chat */
  colors?: string[];
  /** Freitext, z. B. aus dem Chat */
  note?: string;
  /** Stil in eigenen Worten, z. B. „Gothic mit viel Silber“ (Davin 22.12.); geht vor `styles` */
  styleText?: string | null;
  /** Eigene Teile aus dem Schrank, die in jedes Outfit sollen */
  ownItemIds?: string[];
  /** Schalter „Meinen Kleiderschrank einbeziehen“: die KI darf eigene Teile mit neuen kombinieren */
  useWardrobe?: boolean;
  /** Arten, die in keinem Outfit vorkommen sollen (Davin 26.12., statt der Auswahl „Welche Teile“), s. exclude.ts */
  exclude?: GarmentType[];
  /** nur noch aus älteren Fassungen: die gewählten Bereiche; normalizeRequest macht daraus `exclude` */
  slots?: Slot[];
  /** Stile aus der Sammlung (Namen aus data/moreStyles.ts), z. B. „Y2K“; zählen wie `styles` */
  looks?: string[];
  /** „Kein Limit“ bewusst gewählt; ohne das und ohne `maxBudget` ist das Budget noch offen */
  noLimit?: boolean;
  /** „Weitere Wünsche“ im Formular, eigene Worte */
  extra?: string | null;
  /** Reise: das Wetter gilt für diesen Ort und Zeitraum statt für hier und heute */
  trip?: Trip | null;
  /** Eigene Vorlieben aus den Einstellungen (gelten immer) */
  preferences?: Preferences | null;
}

/** Eigene Vorlieben aus den Einstellungen – gelten für jede Anfrage. */
export interface Preferences {
  /** Freitext, z. B. "Ich mag erdige Töne, keine Röcke, lieber weite Hosen" */
  notes: string;
  /** Farb-IDs aus dem Katalog */
  likeColors: string[];
  avoidColors: string[];
  /** Teile, die jemand gern trägt (z. B. Sneaker, Loafer) */
  likeTypes?: GarmentType[];
  /** Teile, die jemand nie tragen will (z. B. Pumps, Röcke) */
  avoidTypes?: GarmentType[];
  /** Lieblingsmarken */
  likeBrands?: string[];
  /** Größe je Marke (Davin 20.12.), Schlüssel = Marke klein geschrieben, z. B. { zara: 'M', cos: 'S' } */
  brandSizes?: Record<string, ClothingSize>;
}

/** Größe für ein Teil: eigene Größe bei dieser Marke, sonst die allgemeine Größe */
export function sizeForBrand(brand: string | undefined, prefs: Pick<Preferences, 'brandSizes'>, fallback?: ClothingSize | null) {
  const own = brand ? prefs.brandSizes?.[brand.trim().toLowerCase()] : undefined;
  return own ?? fallback ?? null;
}

export function emptyPreferences(): Preferences {
  return { notes: '', likeColors: [], avoidColors: [], likeTypes: [], avoidTypes: [], likeBrands: [] };
}

/** Ergebnis der Budget-Prüfung eines Outfits. */
export interface BudgetCheck {
  max: number;
  total: number;
  ok: boolean;
  /** mehr als 30 % unter dem Budget (Davin 22.12.): wird nicht gezeigt, s. tooCheap in fulfill.ts */
  low?: boolean;
}

export interface Outfit {
  id: string;
  title: string;
  description: string;
  /** Produkt-IDs in Flat-Lay-Reihenfolge */
  items: Product[];
  createdAt: number;
  /** wann es als Favorit gespeichert wurde */
  savedAt?: number;
  request: OutfitRequest;
  /** Wer das Outfit gebaut hat – echte KI oder Demo-Logik */
  generatedBy: 'claude' | 'gemini' | 'demo';
  /** Weitere passende Treffer pro Körperbereich – für "Tauschen" */
  options?: Partial<Record<Slot, Product[]>>;
  budget?: BudgetCheck;
  /** So hat die KI es geplant (Art + Suchtext): danach richten sich auch die Teile zum Tauschen */
  plan?: Partial<Record<Slot, { type: GarmentType; query: string }>>;
  /** Outfit nur aus dem eigenen Schrank (ideas: früher Kaufideen, bleibt leer, damit ältere App-Stände es noch lesen) */
  closet?: { ideas: unknown[] };
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  /** lokale Bild-URIs (nur zur Anzeige in der App) */
  imageUris?: string[];
  /** IDs der Outfits, die zu dieser Antwort gehören */
  outfitIds?: string[];
  /** Antwort-Vorschläge zum Antippen */
  suggestions?: string[];
  /** das Budget hat nicht gereicht: Regler direkt unter der Antwort, er steht auf diesem Betrag */
  tryBudget?: number;
  createdAt: number;
}

/** so viele Stilfotos liest die KI höchstens je Anfrage (Formular: erst 5, auf Wunsch mehr) */
export const MAX_REF_PHOTOS = 10;
/** … und so viele merkt sich der Chat */
export const MAX_CHAT_PHOTOS = 5;

/** Ein Referenzbild, wie es an die KI geschickt wird. */
export interface ReferenceImage {
  uri: string;
  base64?: string;
  mimeType?: string;
}

/** Ein eigenes Kleidungsstück. Das Foto liegt als kleines JPEG (data:-URI) auf dem Gerät. */
export type Fit = 'slim' | 'regular' | 'relaxed' | 'oversized' | 'cropped';

export type WardrobeItem = Product & {
  source: 'own';
  imageUrl: string;
  /** freigestelltes Bild (data:-URI, nur auf dem Gerät); fehlt = die Person zeigt das Foto, wie es ist */
  cutout?: string;
  addedAt: number;
  /** nur bei Kleidung, nicht bei Schuhen, Mützen und Taschen */
  fit?: Fit;
  /** Stil in Worten, vom Scan erkannt („Gorpcore“) */
  look?: string;
  /** eigene Notiz, z. B. "Lieblingsjacke, sitzt etwas kurz" */
  note?: string;
};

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
  /** feinere Stil-Richtungen (Vintage, Gorpcore, Quiet Luxury …), siehe services/niches.ts – fehlt bei alten Profilen */
  niches?: Record<string, number>;
  /** auf Referenzfotos erkannte Stile (nur Namen, nie das Foto) – fehlt bei alten Profilen */
  looks?: Record<string, number>;
  /** Schnitte, Stoffe und Muster (s. data/traits.ts), von Referenzfotos und gespeicherten Teilen – fehlt bei alten Profilen */
  traits?: Record<string, number>;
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

/** so lang darf der Stil in eigenen Worten sein */
export const STYLE_TEXT_MAX = 200;
export const EXTRA_MAX = 300;
/** so viele Stile lassen sich mischen */
export const MAX_STYLES = 3;

export const defaultRequest = (): OutfitRequest => ({
  gender: 'women',
  age: null,
  size: null,
  shoeSize: null,
  occasion: null,
  styles: [],
  budget: null,
  maxBudget: null,
  maxItemPrice: null,
  temperature: null,
  rain: false,
  fabrics: [],
  ownItemIds: [],
  exclude: [],
  looks: [],
});

/** Pflichtangaben auf der Startseite, die noch fehlen (Davin 26.12.): Stil (angetippt, beschrieben, als Foto) und Budget */
export function missingFields(r: OutfitRequest, hasPhotos: boolean): ('style' | 'budget')[] {
  const style = hasPhotos || !!r.styles.length || !!r.looks?.length || !!r.styleText?.trim();
  const budget = r.maxBudget !== null || !!r.noLimit;
  return [...(style ? [] : ['style' as const]), ...(budget ? [] : ['budget' as const])];
}

/** Ältere gespeicherte Anfragen (z. B. mit "unisex") in die aktuelle Form bringen. */
export function normalizeRequest(r: Partial<OutfitRequest> | null | undefined): OutfitRequest {
  const base = defaultRequest();
  const merged = { ...base, ...(r ?? {}) } as OutfitRequest;
  if (merged.gender !== 'women' && merged.gender !== 'men') merged.gender = 'women';
  if (typeof merged.maxBudget !== 'number' || !(merged.maxBudget > 0)) merged.maxBudget = null;
  if (typeof merged.maxItemPrice !== 'number' || !(merged.maxItemPrice > 0)) merged.maxItemPrice = null;
  if (typeof merged.age !== 'number' || !(merged.age >= 10 && merged.age <= 100)) merged.age = null;
  if (!['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'].includes(merged.size as string)) merged.size = null;
  if (!SHOE_SIZES.includes(merged.shoeSize as number)) merged.shoeSize = null;
  merged.styles = merged.styles ?? [];
  merged.fabrics = merged.fabrics ?? [];
  merged.styleText = merged.styleText?.trim().slice(0, STYLE_TEXT_MAX) || null;
  merged.ownItemIds = merged.ownItemIds ?? [];
  const chosen = Array.isArray(r?.slots) ? r.slots : [];
  merged.exclude = Array.isArray(r?.exclude)
    ? GARMENT_TYPES.filter((t) => r.exclude!.includes(t))
    : GARMENT_TYPES.filter((t) => chosen.length && !chosen.includes(GARMENTS[t].slot));
  merged.looks = Array.isArray(merged.looks) ? merged.looks.map(String).slice(0, MAX_STYLES) : [];
  merged.extra = merged.extra?.trim().slice(0, EXTRA_MAX) || null;
  const p = merged.preferences;
  merged.preferences =
    p &&
    (p.notes?.trim() ||
      p.likeColors?.length ||
      p.avoidColors?.length ||
      p.likeTypes?.length ||
      p.avoidTypes?.length ||
      p.likeBrands?.length ||
      Object.keys(p.brandSizes ?? {}).length)
      ? {
          notes: String(p.notes ?? '').slice(0, 600),
          likeColors: Array.isArray(p.likeColors) ? p.likeColors.slice(0, 30) : [],
          avoidColors: Array.isArray(p.avoidColors) ? p.avoidColors.slice(0, 30) : [],
          likeTypes: Array.isArray(p.likeTypes) ? p.likeTypes.slice(0, 20) : [],
          avoidTypes: Array.isArray(p.avoidTypes) ? p.avoidTypes.slice(0, 20) : [],
          likeBrands: Array.isArray(p.likeBrands) ? p.likeBrands.map(String).slice(0, 20) : [],
          ...(p.brandSizes ? { brandSizes: p.brandSizes } : {}),
        }
      : null;
  return merged;
}

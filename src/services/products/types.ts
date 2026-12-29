import type { Audience, GarmentType, PriceTier, Product, Slot, StyleId } from '@/services/types';

import type { SizeWish } from './sizes';

export interface ProductQuery {
  /** Damen- oder Herren-Outfit – wird streng eingehalten */
  gender: Audience;
  slot: Slot;
  /** gewünschte Art, z. B. "coat" */
  type?: GarmentType;
  /** Suchtext, z. B. "men's camel cashmere crewneck sweater" (s. shopText.ts) */
  text?: string;
  /** Höchstpreis in € für dieses Teil */
  maxPrice?: number | null;
  /** Mindestpreis in € (Davin 21.12.: das Budget wird genutzt – bei 3.000 € keine 30-€-Teile) */
  minPrice?: number | null;
  /** sehr hohes Budget: mit genau diesen Preisgrenzen suchen, nicht mit den groben Stufen (s. searchMin) */
  exactPrice?: boolean;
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
  /** Teile, von denen auf diesem Handy kein Foto passt, fehlen; stark gedrehte Paare (turnedPhoto) sind dabei */
  search(query: ProductQuery): Promise<Product[]>;
  /**
   * Foto-Prüfung: passendes Foto pro Produkt-ID oder null = kein Foto passt; null = keine Prüfung möglich.
   * onPart: jedes fertige Paket sofort melden (nicht erst, wenn das langsamste da ist)
   * enough: true = es wird kein Teil mehr gebraucht, keine weitere (kostenpflichtige) Prüfung anfangen
   */
  pickPhotos?(
    products: Product[],
    onPart?: (part: Map<string, string | null>) => void,
    enough?: () => boolean,
  ): Promise<Map<string, string | null> | null>;
  /** Foto auf diesem Handy schon geprüft und gut: kostet keine Prüfung mehr */
  photoKnown?(p: Product): boolean;
  /** stark gedrehtes Paar (nur Notlösung, siehe isTurned): sein Foto mit Markierung, sonst null */
  turnedPhoto?(p: Product): string | null;
  /**
   * Kostenlos nachsehen, ob Teile gerade kaufbar sind: neuer Stand (Preis, Link) je Produkt-ID, null = ausverkauft
   * oder laut Shop etwas anderes. Was nicht nachgesehen werden konnte, fehlt im Ergebnis.
   * wish: gibt es das Teil in der gewünschten Größe gerade nicht, zählt es auch als ausverkauft (null)
   * reserve: nur vorsorglich, alle anderen Teile kommen vorher dran
   */
  stock?(products: Product[], wish: SizeWish, reserve?: boolean): Promise<Map<string, Product | null>>;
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

/**
 * Schuh-Foto nur „schräg von der Seite“ (3/4-Ansicht, ein Schuh halb vor dem anderen). Davin (16.12. 22:05):
 * nicht gewünscht, nur als Notlösung, wenn es kein Paar-Foto von vorne gibt. Die Foto-Prüfung hängt diese
 * Markierung an die Foto-Adresse; die Outfits nehmen solche Schuhe nur, wenn kein Paar von vorne da ist.
 */
export const ANGLED_FALLBACK = '#schraeg';
/** Davin (16.12. 22:18): „je weiter von vorne, desto besser“ → jedes Schuh-Foto trägt seine Drehung in Grad, z. B. „#turn-10“ */
const MARK = /#(schraeg|turn)(?:-(\d+))?$/;
export const markShoe = (url: string, fallback: boolean, turn?: number): string =>
  `${url}${fallback ? ANGLED_FALLBACK : '#turn'}${typeof turn === 'number' ? `-${Math.max(0, Math.round(turn))}` : ''}`;
export const isAngledFallback = (url: string | null | undefined): boolean => MARK.exec(url ?? '')?.[1] === 'schraeg';
/** Drehung weg von „genau von vorne“ in Grad (unbekannt: von vorne 25, Notlösung 45) */
export const turnOf = (url: string | null | undefined): number => {
  const m = MARK.exec(url ?? '');
  if (!m) return 25;
  return m[2] ? Number(m[2]) : m[1] === 'schraeg' ? 45 : 25;
};
export const withoutMark = (url: string): string => url.replace(MARK, '');
/**
 * Stark gedrehtes Paar (ca. 53–65°), beide Schuhe gut zu sehen. Davin (24.12. 17:44): „Ja, nur als Notlösung“, wenn
 * sonst ein Outfit fehlt oder „Weitere Schuhe prüfen“ zu wenig findet. Zählt überall sonst als „kein Foto passt“.
 * Steht als „#schraeg-158“ am Foto (Drehung + 100): eine ältere Version liest das als schlechteste Notlösung.
 */
export const TURNED = 100;
export const isTurned = (url: string | null | undefined): boolean => isAngledFallback(url) && turnOf(url) >= TURNED;
/** Foto-Adresse für alle Stellen, an denen stark gedrehte Paare nicht erlaubt sind */
export const strictPhoto = (url: string | null): string | null => (isTurned(url) ? null : url);

/**
 * Foto-Prüfung nur einmal pro Teil (spart Gemini-Guthaben, Davin 16.12. 23:08): das Ergebnis wird gespeichert –
 * auf dem Handy und (wenn eingerichtet) auf dem Server für alle. Ändern sich die Prüf-Regeln, hier hochzählen,
 * dann werden alle Teile neu geprüft.
 */
export const PHOTO_RULES_VERSION = 'r2';
export const photoVerdictKey = (
  p: Pick<Product, 'id' | 'gender' | 'slot' | 'forGender'> & Partial<Pick<Product, 'gallery' | 'imageUrl'>>,
): string => `${PHOTO_RULES_VERSION}|${p.id}|${p.forGender ?? p.gender}|${p.slot}|${photoPrint(p)}`;

/**
 * Welches Bild ist das? Channel3 hängt an jede Foto-Adresse die Nummer der Suche („?aid=…“), die jedes Mal anders ist;
 * das Bild selbst steht im Pfad. Bis 24.12. wurde die ganze Adresse verglichen: von 153 Teilen, die in zwei Suchen
 * vorkamen, wurde keins wiedererkannt, also jedes neu geprüft.
 */
export const photoId = (url: string): string => (CHECKABLE_PHOTO.test(url) ? url.replace(/[?#].*$/, '') : withoutMark(url));

/** gemerktes Prüf-Ergebnis mit der heutigen Adresse desselben Fotos (Markierung der Schuhe bleibt) */
export function currentPhoto(p: Pick<Product, 'gallery'>, url: string | null): string | null {
  const now = url && p.gallery?.find((u) => photoId(u) === photoId(url));
  return now ? `${now}${MARK.exec(url)?.[0] ?? ''}` : url;
}

/**
 * Fingerabdruck der Shop-Fotos (Davin 21.12.: Cache ungültig, wenn sich die Fotos ändern):
 * tauscht der Shop die Fotos aus, gibt es einen neuen Schlüssel → das Teil wird neu geprüft.
 */
export function photoPrint(p: Partial<Pick<Product, 'gallery' | 'imageUrl'>>): string {
  const text = (p.gallery?.length ? p.gallery : p.imageUrl ? [p.imageUrl] : []).slice(0, 4).map(photoId).join('\n');
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/** so viele Fotos je Teil sieht die Prüfung höchstens an */
export const PHOTOS_PER_PRODUCT = 2;
/** Schuhe: mehr Fotos als bei Kleidung (das Paar von vorne/schräg vorne ist oft nicht das erste) */
export const SHOE_PHOTOS = 4;
/** nur Fotos von den Bild-Servern der Produktquellen werden geprüft */
export const CHECKABLE_PHOTO = /^https:\/\/cdn\.(trychannel3|shopify)\.com\//;
/** Schuhe in zwei Schritten: 'first' = nur das erste Foto, 'rest' = die weiteren (nur bei unklaren Schuhen) */
export type ShoeLook = 'first' | 'rest';
/** Foto-Adresse → Bild als base64 */
export type PhotoData = Record<string, string>;

/** Platzhalter beim Tauschen: es wird ein Teil HINZUGEFÜGT (z. B. Schuhe, wenn das Outfit noch keine hat) */
export const ADD_ITEM_ID = '__add__';

// Höchstpreis in Stufen an Channel3 schicken, damit ähnliche Budgets dieselbe Suche teilen.
// Genau gefiltert wird danach (Server und App).
const PRICE_STEPS = [
  30, 50, 80, 120, 180, 250, 400, 600, 900, 1500, 2500, 4000, 6000, 10000, 20000, 50000, 100000, 150000, 200000, 250000, 300000,
  400000, 500000,
];

export function priceStep(max: number): number | null {
  return PRICE_STEPS.find((s) => s >= max) ?? null;
}

/** Mindestpreis in Stufen (abgerundet, damit ähnliche Budgets dieselbe Suche teilen); unter 30 € kein Mindestpreis */
export function priceFloorStep(min: number): number | null {
  return [...PRICE_STEPS].reverse().find((s) => s <= min) ?? null;
}

type PriceLimits = Pick<ProductQuery, 'minPrice' | 'maxPrice' | 'exactPrice'>;
/**
 * Preisgrenzen, wie sie die Produktsuche bekommt. Bei sehr hohen Budgets sind die Stufen zu grob: aus „ab 8.500 €“ wurde
 * „ab 6.000 €“, und drei solche Teile reichten zusammen nicht für das Budget (Davin 28.12.)
 */
export const searchMin = (q: PriceLimits) =>
  !q.minPrice || q.minPrice < 0 ? null : q.exactPrice ? q.minPrice : priceFloorStep(q.minPrice);
export const searchMax = (q: PriceLimits) =>
  !q.maxPrice || q.maxPrice < 0 ? null : q.exactPrice ? Math.ceil(q.maxPrice / 500) * 500 : priceStep(q.maxPrice);

export const isShopify = (id: string) => id.startsWith('sh-');
/** Teil, das der Shopify-Katalog nachsieht: erst er nennt alle Fotos, und er erlaubt nur wenige Abfragen. Mit Punkt = der Shop selbst. */
export const fromCatalog = (id: string) => isShopify(id) && !id.includes('.');

/**
 * Echte Produkte über Channel3 (https://channel3.ai) – NUR auf dem Server.
 *
 * Channel3 kennt Millionen Produkte aus Online-Shops und liefert pro Produkt:
 * echte Fotos, Preis, Verfügbarkeit und den direkten Link zur Produktseite
 * (dort wählt man Größe und kauft). Kein Scraping – die Shops sind dort
 * angebunden, Käufe über die Links können Provision bringen.
 *
 * Schlüssel: CHANNEL3_API_KEY in der Datei `.env` (siehe README).
 * Kostenlos: 1.000 Suchen pro Monat.
 */
import { loadCached, saveCached } from '@/services/photoStore.server';
import { takeSubrequest } from '@/services/subrequests.server';
import { BABY_WORD } from '@/services/ai/intent';
import { hasPhotoCheck, pickPhotos } from '@/services/ai/photoCheck.server';
import { COLORS } from '@/data/catalog';
import { pieceColors } from '@/data/colorId';
import { fabricsInText } from '@/data/fabrics';
import { isPlain, traitsDescribed, traitsIn, type TraitId } from '@/data/traits';
import type { FabricId, Gender, PriceTier, Product } from '@/services/types';

import { wrongKind } from './pieceKind';
import { appSizes, kidsSizes, shopSizes, type ShopSize } from './sizes';
import {
  photoPrint,
  priceFloorStep,
  priceStep,
  ProductSourceError,
  strictPhoto,
  type ProductProvider,
  type ProductQuery,
} from './types';
import { shopTraits, type ShopAttributes } from './shopTraits';
import { colorsInText } from './userRules';

const DEFAULT_ENDPOINT = 'https://api.trychannel3.com/v1/search';
// Gleiche Suchen 3 Stunden wiederverwenden (für alle Nutzer) → spart Guthaben. Vorher 24 Stunden:
// Channel3 empfiehlt höchstens „ein paar Stunden“ (channel3.ai/docs/guides/caching, gelesen 23.12.).
// Die Liste enthält nur Teile, die bei der Suche lieferbar waren; Preis, Link und Bestand prüft die App zusätzlich frisch.
const CACHE_MS = 3 * 60 * 60 * 1000;
/** im Speicher des Servers kürzer (Preise!) und nicht unbegrenzt viele; gezeigte Teile prüft die App zusätzlich frisch */
const MEMORY_MS = 60 * 60 * 1000;
const MEMORY_MAX = 100;
/** hochzählen, wenn sich das Format der gespeicherten Treffer ändert (s2: die Suche selbst steht mit im Eintrag) */
const SEARCH_CACHE_VERSION = 's2';
// Höchstpreis in Stufen schicken, damit ähnliche Budgets dieselbe Suche teilen.
// Genau gefiltert wird danach hier auf dem Server.
export { priceStep } from './types';

// ---- Antwort-Format von Channel3 (nur die Felder, die wir brauchen) ----
interface C3Image {
  url?: string | null;
  cleaned_url?: string | null;
  is_main_image?: boolean | null;
  /** z. B. flat_lay, hero, on_model, lifestyle … */
  shot_type?: string | null;
  alt_text?: string | null;
}
interface C3Offer {
  url: string;
  domain: string;
  price: { price: number; compare_at_price?: number | null; currency: string };
  /** nur diese beiden sind sofort kaufbar; dazu gibt es u. a. SoldOut, Discontinued, PreOrder (channel3.ai/docs/variants) */
  availability: 'InStock' | 'LimitedAvailability' | string;
  condition?: string | null;
}
export interface C3Product {
  id: string;
  title: string;
  description?: string | null;
  brands?: { id?: string; name?: string }[] | null;
  images?: C3Image[] | null;
  gender?: string | null;
  materials?: string[] | null;
  /** aus dem Foto gelesen; percentage ist ein Anteil von 0 bis 1 */
  colors?: { hex?: string; percentage?: number }[] | null;
  /** Schnitt, Muster, Stoff …, soweit der Katalog sie kennt */
  structured_attributes?: ShopAttributes | null;
  offers?: C3Offer[] | null;
  /** Kategorie mit Pfad von oben, z. B. apparel-accessories > shoes > slippers */
  category?: { path?: { slug?: string }[] | null } | null;
  /** Größen und Farben; welche Größe lieferbar ist, steht nur in der Produkt-Abfrage (nicht in der Suche) */
  variants?: Parameters<typeof shopSizes>[0];
}

const categoryPath = (p: C3Product): string[] => (p.category?.path ?? []).flatMap((c) => c?.slug ?? []);

type SearchCache = Map<string, { at: number; products: C3Product[] }>;

export interface Channel3Config {
  apiKey: string;
  /** gemerkte Suchen (sonst nur für diese Produktquelle) */
  cache?: SearchCache;
  country?: string;
  currency?: string;
  language?: string;
  fetchImpl?: typeof fetch;
  /** nur für Tests mit einem Ersatz-Server */
  endpoint?: string;
  /** Wartezeit vor dem zweiten Versuch bei "zu viele Anfragen" */
  retryDelayMs?: number;
  /** false = gemeinsamen Such-Speicher (Upstash) nicht benutzen (Tests) */
  sharedCache?: boolean;
}

// Davin hat den Schlüssel auf expo.dev als "Davinapi" angelegt → beide Namen gelten
function channel3Key(): string | undefined {
  return process.env.CHANNEL3_API_KEY || process.env.Davinapi || undefined;
}

export function hasChannel3Key(): boolean {
  return Boolean(channel3Key());
}

export function fabricsFrom(p: Pick<C3Product, 'materials' | 'title'>): FabricId[] {
  return fabricsInText([...(p.materials ?? []), p.title].join(' '));
}

function genderFrom(value?: string | null): Gender {
  const v = (value ?? '').toLowerCase();
  if (v === 'male' || v === 'men' || v === 'man') return 'men';
  if (v === 'female' || v === 'women' || v === 'woman') return 'women';
  return 'unisex';
}

/** Grobe Preisklasse, z. B. für das "Luxus"-Abzeichen. */
export function tierForPrice(price: number, slot: Product['slot']): PriceTier {
  const scale = slot === 'outer' ? 2 : slot === 'head' || slot === 'accessory' ? 0.6 : 1;
  if (price < 60 * scale) return 'budget';
  if (price < 180 * scale) return 'mid';
  if (price < 600 * scale) return 'premium';
  return 'luxury';
}

function hostName(domain: string, url: string): string {
  const raw =
    domain ||
    (() => {
      try {
        return new URL(url).hostname;
      } catch {
        return '';
      }
    })();
  return raw.replace(/^www\./, '');
}

// Davin will flach liegende Teile ohne Model: diese Fotoarten zuerst, Fotos mit Model zuletzt
const SHOT_RANK: Record<string, number> = {
  flat_lay: 0,
  hero: 1,
  angle_view: 2,
  detail: 4,
  on_model: 6,
  lifestyle: 7,
  in_use: 7,
};
const MODEL_SHOTS = ['on_model', 'lifestyle', 'in_use'];

// Rückansicht (z. B. Jacke mit Kapuze von hinten): der Bildtext ist nur ein Hinweis, er verwechselt vorne und hinten oft
// (24.12.: Hoodie von vorne als „shown from the back“) → solche Fotos nur später ansehen, das Hauptbild trotzdem
const BACK_VIEW = /\b(back|rear|behind)\b|rück|hinten/i;

// Bildtext sagt, dass jemand das Teil trägt („Man wearing a blue linen shirt“): Channel3 stuft auch solche Fotos oft als
// „hero“ ein (28 von 224 bei Kleidung, 24.12.). Die Foto-Prüfung lehnt sie immer ab → gar nicht erst hinschicken.
const PERSON_TEXT =
  /\bwearing\b|\bworn (by|on|with)\b|\b(on|by) an? (\w+ )?(model|man|woman|person)\b|\b(model|man|woman|person) (\w+ing|\w+ed|in|wears|from)\b|\bträgt\b|\bgetragen\b|\bam (model|fuß)\b/i;

// Schuhe: Bildtexte, die auf das Paar deuten (zuerst prüfen) bzw. auf Seite/oben/Ferse (zuletzt)
const SHOE_PAIR = /\b(pair|(two|both)(?![- ](tone|sides?))|together|paar\w*|(zwei|beide)(?! seiten))\b/i;
/** so beschreibt der Shop-Text fast alle Paare, die wirklich von vorne zu sehen sind (10 von 11, 24.12.) */
const SHOE_TOGETHER = /\btogether\b|next to each other|nebeneinander/i;
const SHOE_OTHER = /\b(side|top|above|heel|inside|outer|inner)\b|seite|oben|ferse|innen|außen/i;
// Nahaufnahmen, Sohlen, Kartons: darauf ist nie das ganze Teil zu sehen, die Foto-Prüfung lehnt sie immer ab
const CLOSE_UP = /\bclose-?up\b|\bdetail(s|ed)? (shot|view|of)\b|nahaufnahme|detailansicht/i;
const SHOE_PART = /\b(of|on) the (\w+ ){0,4}(out)?sole\b|\b(insole|bottom|interior|box)\b|sohle|karton/i;

const altText = (i: C3Image) => (i.alt_text ?? '').replace(/\bside[ -]by[ -]side\b/gi, 'together');
/** Channel3 nennt das Foto, auf dem beide Schuhe stehen, meistens „lifestyle“ – gebraucht wird genau dieses */
const isPair = (i: C3Image, shoes: boolean) => shoes && i.shot_type !== 'on_model' && SHOE_PAIR.test(altText(i));
const isPart = (i: C3Image, shoes: boolean) => CLOSE_UP.test(altText(i)) || (shoes && SHOE_PART.test(altText(i)));
/** Foto mit Model oder Szene (nach Fotoart oder Bildtext) */
const isModelShot = (i: C3Image, shoes: boolean) =>
  PERSON_TEXT.test(altText(i)) || (MODEL_SHOTS.includes(i.shot_type ?? '') && !isPair(i, shoes));

function rankedImages(images?: C3Image[] | null, shoes = false): C3Image[] {
  // Das Hauptbild der Shops zeigt das Teil fast immer von vorne → stark bevorzugen
  const rank = (i: C3Image) => {
    const text = altText(i);
    const model = isModelShot(i, shoes);
    const pair = !model && isPair(i, shoes);
    return (
      (model ? 6 : pair ? 1 : (SHOT_RANK[i.shot_type ?? ''] ?? 3)) -
      (i.cleaned_url ? 0.5 : 0) -
      (i.is_main_image && !model ? 2 : 0) +
      (!BACK_VIEW.test(text) ? 0 : i.is_main_image ? 1 : 4) +
      (isPart(i, shoes) ? 5 : 0) +
      // ein einzelner Schuh besteht die Prüfung nie → das Paar immer zuerst ansehen
      (pair ? -5 : 0) +
      (shoes && SHOE_TOGETHER.test(text) ? -1 : 0) +
      (shoes && SHOE_OTHER.test(text) ? 3 : 0)
    );
  };
  return (images ?? []).filter((i) => usableImage(i?.cleaned_url || i?.url)).sort((a, b) => rank(a) - rank(b));
}

/**
 * Kostenlose technische Vorprüfung (Davin 21.12.): nur offensichtlich Unbrauchbares raus, bevor Gemini etwas sieht –
 * keine Adresse, kein https, Formate, die die Foto-Prüfung nicht lesen kann (GIF, SVG, BMP, TIFF, ICO),
 * und Mini-Vorschaubilder, die schon in der Adresse klein sind (z. B. „_50x50“, „w=80“).
 * Blickwinkel oder Bildqualität beurteilt diese Prüfung nie – das macht nur die KI.
 */
const BAD_FORMAT = /\.(gif|svg|bmp|tiff?|ico)(?:$|[?#])/i;
const TINY_SIZE = /[_-](\d{1,3})x(\d{1,3})(?:[_.-]|$)|[?&](?:w|width)=(\d{1,3})(?:&|$)/i;
export function usableImage(url?: string | null): url is string {
  if (!url || !/^https:\/\//i.test(url) || BAD_FORMAT.test(url)) return false;
  const m = TINY_SIZE.exec(url);
  if (!m) return true;
  const sizes = [m[1], m[2], m[3]].filter(Boolean).map(Number);
  return !sizes.some((n) => n < 200);
}

function bestImage(images?: C3Image[] | null, shoes = false): C3Image | undefined {
  return rankedImages(images, shoes)[0];
}

const GALLERY_MAX = 4;

/** Fotos ohne Model, auf denen das ganze Teil von vorne zu sehen ist (laut Shop), beste zuerst */
const isWhole = (i: C3Image, shoes: boolean) => !isPart(i, shoes) && (!!i.is_main_image || !BACK_VIEW.test(altText(i)));

/** Kandidaten für die Foto-Prüfung, beste zuerst: nie Model-Fotos; Rück- und Teilansichten nur, wenn es sonst nichts gibt */
function galleryOf(images: C3Image[] | null | undefined, shoes: boolean): string[] {
  const list = rankedImages(images, shoes).filter((i) => !isModelShot(i, shoes));
  const good = list.filter((i) => isWhole(i, shoes));
  return (good.length ? good : list)
    .map((i) => i.cleaned_url || i.url)
    .filter((u, n, all): u is string => !!u && all.indexOf(u) === n)
    .slice(0, GALLERY_MAX);
}

/**
 * Merkmale, die nur die Bild-Beschreibung nennt („Oversized striped t-shirt laid flat“, der Name sagt nur „T-Shirt“).
 * Nur Fotos ohne Model: bei den anderen steht auch die übrige Kleidung im Text. Beschreibt ein Text ein anderes Teil
 * (z. B. eine Strickjacke bei der Hose), zählt er nicht.
 * Dazu der erste Satz der Produkt-Beschreibung (Davin 25.12.: gleicher Stil wie auf den Fotos): Biker, Wildleder, Fransen
 * stehen oft nur dort. Muster und „sportlich“ zählen daraus nicht, der Satz ist auch Werbung.
 */
function seenTraits(p: C3Product, query: ProductQuery): TraitId[] {
  const { images, description } = p;
  const shoes = query.slot === 'shoes';
  const texts = (images ?? []).filter((i) => !isModelShot(i, shoes) && isWhole(i, shoes)).map(altText);
  const traits = (text: string) =>
    wrongKind({ name: { de: text, en: text }, slot: query.slot, type: query.type }) ? [] : traitsDescribed(text);
  const told = traits(description?.split(/[.!?]\s/)[0] ?? '').filter(isPlain);
  const shop = shopTraits(p.structured_attributes, categoryPath(p), query.slot, traitsIn(p.title));
  return [...new Set([...texts.flatMap(traits), ...told, ...shop])];
}

/** „… on a white background“: die Farbe gehört zum Hintergrund, nicht zum Teil */
const BACKDROP =
  /,?\s*\b(?:on|against|with|over|auf|vor|mit)\s+(?:an?\s+|einem\s+|einer\s+)?(?:[\w-]+\s+){0,3}(?:background|surface|backdrop|floor|hintergrund)\b/gi;

const WEAR = {
  shoes: 'boots?|booties|shoes?|sneakers?|trainers?|loafers?|heels|pumps?|sandals?|mules',
  bottom: 'trousers|pants|jeans|skirts?|shorts|joggers|sweatpants|chinos|leggings|slacks',
  top: '(?:t-?|sweat)?shirts?|tee|sweaters?|jumper|hoodie|blouse|(?<!(?:high|low)[ -])top|polo|pullover|cardigan',
  outer: '(?:over)?coat|jacket|blazer|parka|bomber|vest|gilet|overshirt|cardigan|trench',
};
const OTHER_PIECE = new RegExp(`\\b(?:wearing|wears|with|over|under|${Object.values(WEAR).join('|')})\\b|[,.;:]`, 'i');

/**
 * Was die Bild-Beschreibung über genau dieses Teil sagt. Bei „Man wearing a brown suede jacket and black pants“ ist die
 * Jacke braun, nicht schwarz. undefined = das Teil kommt nicht vor.
 */
function ownWords(text: string, slot: ProductQuery['slot']): string | undefined {
  const at = slot in WEAR ? text.search(new RegExp(`\\b(?:${WEAR[slot as keyof typeof WEAR]})\\b`, 'i')) : -1;
  if (at < 0) return undefined;
  const after = /^[\w-]+\s+in\s+(.*?)(?=\s(?:with|on|and an?)\b|[,.]|$)/i.exec(text.slice(at))?.[1] ?? '';
  return `${text.slice(0, at).split(OTHER_PIECE).pop()} ${after}`;
}

/** Farben des Teils, Hauptfarbe zuerst: Foto-Analyse des Shops, geprüft am Namen und an der Beschreibung des Hauptbilds */
function colorsOf(p: C3Product, slot: ProductQuery['slot'], main?: C3Image) {
  const photo = (p.colors ?? []).flatMap((c) => (c?.hex ? [{ hex: c.hex, share: c.percentage ?? 1 }] : []));
  const inName = colorsInText(p.title);
  const text = altText(main ?? {}).replace(BACKDROP, '');
  const own = ownWords(text, slot);
  const inText = colorsInText(own ?? text);
  const { ids, hex } = pieceColors(photo, inName.length ? inName : inText);
  // nennt der Shop für dieses Teil noch eine Farbe („black and white track jacket“), ist sie auch zu sehen (No-Go-Farben)
  return { ids: own === undefined ? ids : [...new Set([...ids, ...inText])], hex };
}

/**
 * Kinderartikel (Regel 6h): der Titel sagt es oft nicht („Cargobukser I Felt – Varsity“), die Beschreibung schon.
 * Bewusst eng (nicht „jungen“ allein: „für einen jungen Look“).
 */
const KIDS_TEXT = new RegExp(
  `\\b(kinder\\w*|kids?|für\\s+(?:jungen|mädchen)|boys'?|girls'?|${BABY_WORD.source}|kleinkind\\w*|toddler|teens?|mini\\s+boden|name\\s+it)\\b`,
  'i',
);

export function isKidsItem(p: Pick<C3Product, 'title' | 'description' | 'brands'>): boolean {
  return KIDS_TEXT.test(`${p.title} ${p.description ?? ''} ${(p.brands ?? []).map((b) => b?.name ?? '').join(' ')}`);
}

/**
 * Führt die Adresse zu einer Produktseite? (Davin 22.12.) Raus: kein https, unvollständig, nur die Startseite
 * oder die Suche eines Shops. Die Adresse selbst wird nie verändert oder erfunden.
 */
export function isProductUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || !u.hostname.includes('.')) return false;
    const path = u.pathname.replace(/^\/([a-z]{2}([-_][a-z]{2})?\/?)*$/i, '');
    if (!path && !u.search) return false;
    return !/\/(search|suche|catalogsearch)(\/|$)/i.test(u.pathname);
  } catch {
    return false;
  }
}

const letters = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

/** günstigstes Angebot zuerst; kostet es gleich viel, gewinnt der Shop der Marke selbst (verlässlichster Link) */
function cheapestFirst(p: Pick<C3Product, 'brands'>) {
  const brand = letters(p.brands?.find((b) => b?.name)?.name ?? '');
  const own = (o: C3Offer) => (brand.length > 2 && letters(hostName(o.domain, o.url)).includes(brand) ? 0 : 1);
  return (a: C3Offer, b: C3Offer) => a.price.price - b.price.price || own(a) - own(b);
}

const BUYABLE = ['InStock', 'LimitedAvailability'];
/** günstigstes kaufbares Neu-Angebot in der Währung (gleich für Suche und Aktualisierung), sonst null */
function cheapestOffer(p: Pick<C3Product, 'offers' | 'brands'>, currency: string): { offer: C3Offer; sameCurrency: C3Offer[] } | null {
  const offers = (p.offers ?? []).filter(
    (o) =>
      o?.url &&
      isProductUrl(o.url) &&
      o.price &&
      typeof o.price.price === 'number' &&
      // nur kaufbar und mit echtem Preis (0 € o. Ä. ist ein Fehler im Shop-Eintrag)
      o.price.price >= 1 &&
      BUYABLE.includes(o.availability) &&
      o.condition !== 'used',
  );
  if (!offers.length) return null;
  const sameCurrency = offers.filter((o) => o.price.currency === currency).sort(cheapestFirst(p));
  if (!sameCurrency.length) return null; // keine Umrechnung im Prototyp
  return { offer: sameCurrency[0], sameCurrency };
}

/** Wandelt ein Channel3-Produkt in unser Format. Falsche Art, ohne Foto oder ohne kaufbares Angebot → null. */
export function toProduct(p: C3Product, query: ProductQuery, currency = 'EUR'): Product | null {
  // Schuhe bei der Pullover-Suche & Co.: gehört nicht an diesen Platz (Davin 23.12.)
  if (wrongKind({ name: { de: p.title, en: p.title }, slot: query.slot, type: query.type }, categoryPath(p))) return null;
  const best = cheapestOffer(p, currency);
  if (!best) return null;
  const { offer, sameCurrency } = best;
  const listed = shopSizes(p.variants);
  // nur in Kindergrößen (98, 104, 110 …), obwohl Titel und Beschreibung nichts davon sagen
  if (kidsSizes(listed)) return null;

  const shoes = query.slot === 'shoes';
  const main = bestImage(p.images, shoes);
  const imageUrl = main?.cleaned_url || main?.url || undefined;
  if (!imageUrl) return null;

  const { ids: colorIds, hex: mainColor } = colorsOf(p, query.slot, main);
  const color = COLORS[colorIds[0]] ?? COLORS.grey;

  const gender = genderFrom(p.gender);
  const sizes = appSizes({ slot: query.slot, gender }, listed);
  const seen = seenTraits(p, query);
  return {
    id: `c3-${p.id}`,
    name: { de: p.title, en: p.title },
    brand: p.brands?.find((b) => b?.name)?.name ?? hostName(offer.domain, offer.url),
    slot: query.slot,
    type: query.type ?? 'tshirt',
    gender,
    colorName: color.name,
    colorHex: mainColor ?? color.hex,
    ...(colorIds.length ? { colorIds } : {}),
    ...(sizes ? { sizes } : {}),
    fabrics: fabricsFrom(p),
    ...(seen.length ? { seen } : {}),
    warmth: 3,
    formality: 3,
    styles: query.styles ?? [],
    occasions: [],
    price: offer.price.price,
    // Angebot: der Shop zeigt den alten Preis durchgestrichen
    originalPrice:
      offer.price.compare_at_price && offer.price.compare_at_price > offer.price.price ? offer.price.compare_at_price : undefined,
    currency: offer.price.currency,
    // Preisvergleich: der Link oben ist schon das günstigste Angebot; so viele Shops führen das Teil
    shopCount: new Set(sameCurrency.map((o) => hostName(o.domain, o.url))).size,
    tier: tierForPrice(offer.price.price, query.slot),
    shop: hostName(offer.domain, offer.url),
    url: offer.url,
    source: 'channel3',
    imageUrl,
    flatShot: ['flat_lay', 'hero'].includes(main?.shot_type ?? ''),
    ...(shoes && main && isPair(main, shoes) ? { pairShot: true } : {}),
    gallery: galleryOf(p.images, shoes),
  };
}

export function channel3Provider(config: Channel3Config): ProductProvider {
  const country = config.country ?? 'DE';
  const currency = config.currency ?? 'EUR';
  const language = config.language ?? 'de';
  const doFetch = config.fetchImpl ?? fetch;
  const endpoint = config.endpoint ?? DEFAULT_ENDPOINT;
  const cache: SearchCache = config.cache ?? new Map();

  async function rawSearch(body: Record<string, unknown>): Promise<C3Product[]> {
    const key = JSON.stringify(body);
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < MEMORY_MS) return hit.products;
    // gemeinsamer Speicher für alle Nutzer (Upstash, wenn eingerichtet): gleiche Suche → kein Channel3-Guthaben
    // zwei Fingerabdrücke (vorwärts + rückwärts) → praktisch keine Verwechslung zweier Suchen
    const sharedKey = `c3:${SEARCH_CACHE_VERSION}:${photoPrint({ gallery: [key] })}${photoPrint({ gallery: [[...key].reverse().join('')] })}`;
    const stored = config.sharedCache === false ? null : await loadCached<{ q?: string; products?: C3Product[] }>(sharedKey);
    // nur benutzen, wenn genau DIESE Suche gespeichert ist (zwei verschiedene Suchen mit gleichem Fingerabdruck
    // würden sonst die Treffer der anderen bekommen – extrem selten, aber dann sicher ausgeschlossen)
    const shared = stored?.q === key && Array.isArray(stored.products) ? stored.products : null;
    if (shared) {
      cache.set(key, { at: Date.now(), products: shared });
      return shared;
    }

    const send = () => {
      if (!takeSubrequest('search')) throw new Error('subrequest budget used up');
      return doFetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': config.apiKey,
        },
        body: JSON.stringify(body),
      });
    };
    let res: Response;
    try {
      res = await send();
      // zu viele Suchen gleichzeitig → kurz warten und einmal neu versuchen (jeder Versuch zählt als Abruf)
      for (let attempt = 1; res.status === 429 && attempt <= 1; attempt++) {
        await new Promise((r) => setTimeout(r, (config.retryDelayMs ?? 1500) * attempt));
        res = await send();
      }
    } catch (error) {
      throw new ProductSourceError('network', `Channel3 not reachable: ${String(error)}`);
    }
    if (res.status === 401 || res.status === 403) throw new ProductSourceError('auth', 'Channel3 key invalid');
    if (res.status === 402) throw new ProductSourceError('credits', 'Channel3 credits used up');
    if (res.status === 429) throw new ProductSourceError('rate', 'Channel3 rate limit');
    if (!res.ok) throw new ProductSourceError('http', `Channel3 HTTP ${res.status}`);
    const data = (await res.json()) as { products?: C3Product[] };
    const products = Array.isArray(data.products) ? data.products : [];
    if (cache.size >= MEMORY_MAX) cache.delete(cache.keys().next().value!);
    cache.set(key, { at: Date.now(), products });
    // nur kaufbare Treffer sind in der Liste (Filter „InStock“); lange Beschreibungen gekürzt (Speicherplatz)
    if (config.sharedCache !== false)
      await saveCached(
        sharedKey,
        { q: key, products: products.map((p) => ({ ...p, description: p.description?.slice(0, 400) ?? null })) },
        CACHE_MS / 1000,
      );
    return products;
  }

  return {
    id: 'channel3',
    async search(query: ProductQuery) {
      const filters: Record<string, unknown> = {
        availability: ['InStock'],
        conditions: ['new'],
      };
      // Kleidung streng nach Damen/Herren filtern; Mützen/Taschen gibt es oft als Unisex
      if (query.slot !== 'accessory' && query.slot !== 'head') {
        filters.gender = query.gender === 'men' ? 'male' : 'female';
      }
      const step = query.maxPrice && query.maxPrice > 0 ? priceStep(query.maxPrice) : null;
      const floor = query.minPrice && query.minPrice > 0 ? priceFloorStep(query.minPrice) : null;
      if (step || floor) filters.price = { ...(floor ? { min_price: floor } : {}), ...(step ? { max_price: step } : {}) };
      const body = {
        query: query.text || query.type || query.slot,
        limit: Math.min(30, query.limit ?? 12),
        filters,
        config: { country, currency, language },
      };
      const raw = await rawSearch(body);
      // Davin will nur das Teil selbst sehen, nie eine Person: Produkte nur mit Model-Fotos fliegen raus,
      // sicher flach/frontal fotografierte Teile kommen zuerst
      const shoes = query.slot === 'shoes';
      const sure = (p: C3Product) => {
        const best = bestImage(p.images, shoes);
        return !!best && ['flat_lay', 'hero'].includes(best.shot_type ?? '') && !isPart(best, shoes);
      };
      const flat = raw.filter((p) => galleryOf(p.images, shoes).length && !isKidsItem(p));
      const picked = [...flat.filter(sure), ...flat.filter((p) => !sure(p))];
      return picked
        .map((p) => toProduct(p, query, currency))
        .filter((p): p is Product => !!p && (!query.maxPrice || p.price <= query.maxPrice));
    },
  };
}

/** gilt für alle Anfragen dieser Server-Instanz (vorher je Anfrage neu und damit immer leer) */
const searchMemory: SearchCache = new Map();

export function channel3FromEnv(): ProductProvider | null {
  const apiKey = channel3Key();
  if (!apiKey) return null;
  const provider = channel3Provider({
    apiKey,
    country: process.env.CHANNEL3_COUNTRY || 'DE',
    currency: process.env.CHANNEL3_CURRENCY || 'EUR',
    language: process.env.CHANNEL3_LANGUAGE || 'de',
    endpoint: process.env.CHANNEL3_API_URL || undefined,
    cache: searchMemory,
  });
  // Mit Gemini-Schlüssel: Shop-Fotos prüfen (nur das Teil, ausgelegt, Schuhe als Paar)
  if (!hasPhotoCheck()) return provider;
  return {
    ...provider,
    pickPhotos: async (products) => {
      const found = await pickPhotos(products);
      return found && new Map([...found].map(([id, url]) => [id, strictPhoto(url)]));
    },
  };
}

/**
 * Aktueller Stand eines angezeigten Teils (Davin 21.12.): Preis und Verfügbarkeit über die KOSTENLOSE
 * Produkt-Abfrage von Channel3 (GET /v1/products/{id}, laut Preisliste „Free“) – keine neue Suche.
 * ok = kaufbar mit diesem Preis · soldout = kein kaufbares Angebot mehr · unknown = nicht geprüft (nichts ändern)
 */
export interface ShopOffer {
  url: string;
  shop: string;
  price: number;
  originalPrice?: number;
}
export type FreshState =
  | {
      id: string;
      status: 'ok';
      price: number;
      originalPrice?: number;
      currency: string;
      url: string;
      shop: string;
      shopCount: number;
      /** Angebote verschiedener Shops, günstigstes zuerst – falls ein Link nicht geht (Davin 22.12.) */
      offers: ShopOffer[];
      /** Kategorie-Pfad, damit ein Schuh nie als Oberteil gezeigt wird */
      category: string[];
      /** Größen des Shops und ob sie gerade kaufbar sind */
      sizes?: ShopSize[];
      checkedAt: number;
    }
  | { id: string; status: 'soldout'; checkedAt: number }
  | { id: string; status: 'unknown' };

const MAX_OFFERS = 6;
/** je Shop das günstigste Angebot (`offers` ist schon sortiert, günstigstes zuerst) */
function offersByShop(offers: C3Offer[]): ShopOffer[] {
  const byShop = new Map<string, ShopOffer>();
  offers.forEach((o) => {
    const shop = hostName(o.domain, o.url);
    if (byShop.has(shop)) return;
    const was = o.price.compare_at_price;
    byShop.set(shop, { url: o.url, shop, price: o.price.price, ...(was && was > o.price.price ? { originalPrice: was } : {}) });
  });
  return [...byShop.values()].slice(0, MAX_OFFERS);
}

const DETAIL_ENDPOINT = 'https://api.trychannel3.com/v1/products';
/** gleiches Teil kurz danach (anderer Nutzer, Neu mischen): nicht noch einmal fragen */
const FRESH_MS = 15 * 60 * 1000;
const freshCache = new Map<string, Exclude<FreshState, { status: 'unknown' }>>();
const FRESH_CACHE_MAX = 2000;
export const FRESH_ID = /^c3-[A-Za-z0-9_-]{1,64}$/;

export function clearFreshCache(): void {
  freshCache.clear();
}

export async function refreshProducts(
  ids: string[],
  config: Pick<Channel3Config, 'apiKey' | 'country' | 'currency' | 'language' | 'fetchImpl'>,
): Promise<FreshState[]> {
  const doFetch = config.fetchImpl ?? fetch;
  const currency = config.currency ?? 'EUR';
  const params = new URLSearchParams({ country: config.country ?? 'DE', currency, language: config.language ?? 'de' });
  let limited = false;
  const one = async (id: string): Promise<FreshState> => {
    const known = freshCache.get(id);
    if (known && Date.now() - known.checkedAt < FRESH_MS) return known;
    // Channel3 sagt „zu viele Abfragen“ → in dieser Anfrage nicht weiter fragen (Rate-Limit respektieren)
    if (limited || !FRESH_ID.test(id) || !takeSubrequest('lookup')) return { id, status: 'unknown' };
    let res: Response;
    try {
      res = await doFetch(`${DETAIL_ENDPOINT}/${encodeURIComponent(id.slice(3))}?${params}`, {
        headers: { 'x-api-key': config.apiKey },
        signal: AbortSignal.timeout(6_000),
      });
    } catch {
      return { id, status: 'unknown' };
    }
    if (res.status === 429) limited = true;
    const remember = (state: Exclude<FreshState, { status: 'unknown' }>) => {
      if (freshCache.size >= FRESH_CACHE_MAX) freshCache.delete(freshCache.keys().next().value as string);
      freshCache.set(id, state);
      return state;
    };
    // nicht mehr im Katalog = nicht mehr kaufbar
    if (res.status === 404) return remember({ id, status: 'soldout', checkedAt: Date.now() });
    if (!res.ok) return { id, status: 'unknown' };
    let data: C3Product;
    try {
      data = (await res.json()) as C3Product;
    } catch {
      return { id, status: 'unknown' };
    }
    const best = cheapestOffer(data, currency);
    const sizes = shopSizes(data.variants);
    // auch ausverkauft: das Angebot gilt noch als lieferbar, aber keine einzige Größe ist mehr da
    if (!best || (sizes && !sizes.some(([, ok]) => ok))) return remember({ id, status: 'soldout', checkedAt: Date.now() });
    const { offer, sameCurrency } = best;
    return remember({
      id,
      status: 'ok',
      price: offer.price.price,
      ...(offer.price.compare_at_price && offer.price.compare_at_price > offer.price.price
        ? { originalPrice: offer.price.compare_at_price }
        : {}),
      currency: offer.price.currency,
      url: offer.url,
      shop: hostName(offer.domain, offer.url),
      shopCount: new Set(sameCurrency.map((o) => hostName(o.domain, o.url))).size,
      offers: offersByShop(sameCurrency),
      category: categoryPath(data),
      ...(sizes ? { sizes } : {}),
      checkedAt: Date.now(),
    });
  };
  // höchstens 4 gleichzeitig (schont das Rate-Limit), Reihenfolge bleibt
  const out: FreshState[] = new Array(ids.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(4, ids.length) }, async () => {
      while (next < ids.length) {
        const i = next++;
        out[i] = await one(ids[i]);
      }
    }),
  );
  return out;
}

export function channel3Config(): Pick<Channel3Config, 'apiKey' | 'country' | 'currency' | 'language'> | null {
  const apiKey = channel3Key();
  if (!apiKey) return null;
  return {
    apiKey,
    country: process.env.CHANNEL3_COUNTRY || 'DE',
    currency: process.env.CHANNEL3_CURRENCY || 'EUR',
    language: process.env.CHANNEL3_LANGUAGE || 'de',
  };
}

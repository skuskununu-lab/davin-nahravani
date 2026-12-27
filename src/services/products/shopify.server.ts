/**
 * Echte Produkte über den Shopify-Katalog (https://shopify.dev/docs/agents/catalog/global-catalog) – NUR auf dem Server.
 * Kostet nichts je Suche (Stand 26.12.2026, Shopify darf das später ändern). Kein Auslesen von Shop-Seiten: die Shops
 * geben ihre Teile selbst frei.
 *
 * Schlüssel: SHOPIFY_CLIENT_ID und SHOPIFY_CLIENT_SECRET („Agent Identity“ auf dev.shopify.com, siehe README).
 */
import { brandOf } from '@/data/retailers';
import { THIN_OUTER, VEST, WARM_OUTER } from '@/data/weatherWords';
import { takeSubrequest } from '@/services/subrequests.server';
import type { GarmentType, Product } from '@/services/types';

import { isKidsItem, isProductUrl, toProduct, usableImage, type C3Product, type FreshState } from './channel3.server';
import { SHOPS } from './shopifyShops.server';
import { kidsSizes, shopSizes } from './sizes';
import { fromCatalog, priceFloorStep, priceStep, ProductSourceError, type ProductProvider, type ProductQuery } from './types';
import { colorsInText } from './userRules';

const ENDPOINT = 'https://catalog.shopify.com/api/ucp/mcp';
const TOKEN_ENDPOINT = 'https://api.shopify.com/auth/access_token';
/** der Zugang gilt 60 Minuten, etwas früher einen neuen holen */
const TOKEN_MS = 50 * 60 * 1000;
/** mehr geht nicht: 10 Abrufe je Server-Anfrage, für Suchen 6 (subrequests.server.ts) */
const RETRIES = 4;
const RETRY_AFTER_MAX_MS = 2000;
/**
 * Sagt Shopify, welche Funktionen die App nutzt (public/ucp/profile.json). Shopify ruft die Adresse ab und antwortet sonst
 * nicht: SHOPIFY_PROFILE hilft beim Prüfen, solange die Datei noch nicht online ist.
 */
const PROFILE = process.env.SHOPIFY_PROFILE || 'https://outfitbuilder.expo.app/ucp/profile.json';

export interface ShopifyConfig {
  /** null = ohne Schlüssel (SHOPIFY_KEYLESS): laut Shopify nur zum Testen, höchstens 20 Treffer je Suche */
  key: { clientId: string; clientSecret: string } | null;
  fetchImpl?: typeof fetch;
  /** Wartezeit vor jedem neuen Versuch bei „zu viele Anfragen“ */
  retryDelayMs?: number;
}

export function shopifyConfig(): ShopifyConfig | null {
  const clientId = process.env.SHOPIFY_CLIENT_ID;
  const clientSecret = process.env.SHOPIFY_CLIENT_SECRET;
  if (clientId && clientSecret) return { key: { clientId, clientSecret } };
  return process.env.SHOPIFY_KEYLESS === '1' ? { key: null } : null;
}

let token: { value: Promise<string>; at: number; clientId: string } | null = null;

export function forgetToken(): void {
  token = null;
}

async function send(config: ShopifyConfig, url: string, kind: 'search' | 'lookup', body: unknown, bearer?: string): Promise<Response> {
  if (!takeSubrequest(kind)) throw new ProductSourceError('network', 'subrequest budget used up');
  try {
    return await (config.fetchImpl ?? fetch)(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    throw new ProductSourceError('network', `Shopify not reachable: ${String(error)}`);
  }
}

/** mehrere Abfragen gleichzeitig holen den Zugang nur einmal */
async function accessToken(config: ShopifyConfig): Promise<string | undefined> {
  if (!config.key) return undefined;
  const { clientId } = config.key;
  if (token && token.clientId === clientId && Date.now() - token.at < TOKEN_MS) return token.value;
  const value = login(config, config.key);
  token = { value, at: Date.now(), clientId };
  value.catch(forgetToken);
  return value;
}

async function login(config: ShopifyConfig, key: NonNullable<ShopifyConfig['key']>): Promise<string> {
  const res = await send(config, TOKEN_ENDPOINT, 'lookup', {
    client_id: key.clientId,
    client_secret: key.clientSecret,
    grant_type: 'client_credentials',
  });
  const data = res.ok ? ((await res.json()) as { access_token?: string }) : null;
  if (!data?.access_token) throw new ProductSourceError('auth', `Shopify login HTTP ${res.status}`);
  return data.access_token;
}

const callBody = (tool: string, catalog: Record<string, unknown>) => ({
  jsonrpc: '2.0',
  id: 1,
  method: 'tools/call',
  params: { name: tool, arguments: { meta: { 'ucp-agent': { profile: PROFILE } }, catalog } },
});

/** eine Katalog-Abfrage; Fehler kommen als ProductSourceError */
export async function catalogCall<T>(
  config: ShopifyConfig,
  tool: 'search_catalog' | 'lookup_catalog' | 'get_product',
  catalog: Record<string, unknown>,
): Promise<T> {
  const ask = async () =>
    send(
      config,
      ENDPOINT,
      tool === 'search_catalog' ? 'search' : 'lookup',
      callBody(tool, catalog),
      await accessToken(config),
    );
  let res = await ask();
  // Shopify erlaubt 5 Abfragen pro Sekunde (alle Nutzer zusammen), eine Runde sucht 13-mal → etwas versetzt neu versuchen
  for (let attempt = 1; res.status === 429 && attempt <= RETRIES; attempt++) {
    const asked = Number(res.headers.get('Retry-After')) * 1000 || 0;
    // so lange zu warten lohnt hier nicht: die App fragt später selbst noch einmal (remote.ts)
    if (asked > RETRY_AFTER_MAX_MS) break;
    await new Promise((r) => setTimeout(r, Math.max(asked, (config.retryDelayMs ?? 400) * (1 + Math.random()))));
    res = await ask();
  }
  if (res.status === 401 || res.status === 403) {
    forgetToken();
    throw new ProductSourceError('auth', `Shopify HTTP ${res.status}`);
  }
  if (res.status === 429) throw new ProductSourceError('rate', 'Shopify rate limit');
  if (!res.ok) throw new ProductSourceError('http', `Shopify HTTP ${res.status}`);
  const data = (await res.json()) as { result?: { structuredContent?: T }; error?: { message?: string } };
  if (!data.result?.structuredContent) throw new ProductSourceError('http', `Shopify: ${data.error?.message ?? 'bad response'}`);
  return data.result.structuredContent;
}

// ---- Antwort-Format von Shopify (nur die Felder, die wir brauchen) ----
interface Money {
  amount: number;
  currency: string;
}
interface Media {
  type?: string;
  url?: string;
  alt_text?: string | null;
}
interface Variant {
  id: string;
  url?: string;
  price?: Money;
  list_price?: Money | null;
  availability?: { available?: boolean } | null;
  options?: { name?: string; label?: string }[] | null;
  seller?: { id?: string; name?: string; url?: string } | null;
}
export interface ShopifyProduct {
  title: string;
  description?: { plain?: string } | null;
  media?: Media[] | null;
  /** exists/available stehen nur in der Produkt-Abfrage (get_product), nicht in der Suche */
  options?: { name?: string; values?: { label?: string; exists?: boolean; available?: boolean }[] | null }[] | null;
  variants?: Variant[] | null;
}

const COUNTRY = 'DE';
const CURRENCY = 'EUR';
const CONTEXT = { address_country: COUNTRY, currency: CURRENCY, language: 'de' };
/** Shopify verbietet, Preise und Bestand länger als 10 Minuten zu merken */
const PRICE_MS = 10 * 60 * 1000;
const PAGE = 50;
const PAGE_KEYLESS = 10;
/** höchstens so viele Teile eines Shops vorne (bis 27.12. vier: dann standen beim Tauschen vier Schuhe derselben Marke oben) */
const PER_SHOP = 2;
/** hat ein Shop so viele der ersten 10 Treffer, sucht die zweite Abfrage in den anderen Shops weiter statt zu blättern */
const CROWDED = 3;
/** kommt dabei fast nichts, wird doch geblättert */
const FEW_OTHERS = 5;
/** groß genug für die Ausgelegt-Ansicht; die Originale haben oft 4000 Pixel */
const PHOTO_WIDTH = 1000;
const MAX_PHOTOS = 4;

const VARIANT = 'gid://shopify/ProductVariant/';
/**
 * sh-m… und sh-w… = Schuhe für Herren und Damen (andere Fotos als bei Kleidung, andere Umrechnung der Größen).
 * sh-<Shop>.<Teil> = diesen Shop fragen wir direkt (askShop), sein Foto aus der Suche ist schon das richtige.
 */
export const SHOPIFY_ID = /^sh-([mw]?)(?:(\d{1,20})\.)?(\d{1,20})$/;

const shopId = (v: Variant) => v.seller?.id?.replace(/^.*\//, '') ?? '';
const shopGid = (id: string) => `gid://shopify/Shop/${id}`;
const shopOf = (v: Variant) => SHOPS[shopId(v)];

const shopHost = (v: Variant): string => {
  try {
    return new URL(v.seller?.url || v.url || '').hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};

/** nur echte Produktseiten mit Preis in Euro */
const buyable = (v: Variant | undefined): v is Variant & { url: string; price: Money } =>
  !!v?.url && isProductUrl(v.url) && v.price?.currency === CURRENCY && v.price.amount >= 100;

const euro = (m: Money) => m.amount / 100;
const oldPrice = (v: Variant & { price: Money }) =>
  v.list_price?.currency === CURRENCY && v.list_price.amount > v.price.amount ? euro(v.list_price) : undefined;

/** Rückseite, Nahaufnahme oder getragen: sagt der Dateiname oder der Bildtext */
const OTHER_VIEW = /(?:^|[^a-z])(back|rear|detail|close-?up|sole|model|worn|lookbook|campaign|lifestyle)(?:[^a-z]|$)/i;

/** Fotos für die Prüfung, beste zuerst: jeder Shop fotografiert in fester Reihenfolge (shopifyShops.server.ts) */
export function shopPhotos(media: Media[] | null | undefined, order: number[]): string[] {
  const all = (media ?? []).filter((m) => (m.type ?? 'image') === 'image' && usableImage(m.url));
  const rank = (m: Media, i: number) => {
    const place = order.indexOf(i + 1);
    const name = `${m.url!.replace(/[?#].*$/, '').split('/').pop()} ${m.alt_text ?? ''}`;
    return (place < 0 ? order.length + i : place) + (OTHER_VIEW.test(name) ? 100 : 0);
  };
  return all
    .map((m, i) => ({ url: `${m.url!.replace(/[?#].*$/, '')}?width=${PHOTO_WIDTH}`, rank: rank(m, i) }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, MAX_PHOTOS)
    .map((m) => m.url);
}

const EU_NUMBER = /(?<![\d.,])(3[4-9]|4\d|50)(?:([.,]5|½| 1\/2))?(?![\d.,])/;
const UK_NUMBER = /\buk[ -]?(\d{1,2}(?:\.5)?)|(?<![\d.])(\d{1,2}(?:\.5)?) ?\(?uk\b/i;
const US_NUMBER = /\bus[ -]?(\d{1,2}(?:\.5)?)|(?<![\d.])(\d{1,2}(?:\.5)?) ?\(?us\b/i;
const PLAIN_NUMBER = /^(\d{1,2}(?:\.5)?)$/;
/**
 * Schuhgröße so schreiben, dass die App sie liest (sizes.ts): „10 | 44.5“, „8 UK“, „7 (US) / 40 (EU)“. Britische und
 * amerikanische Größen sind umgerechnet, das kann je Marke eine halbe Größe daneben liegen. Eine bloße „8“ zählt nur bei
 * Shops, deren Größen-Art bekannt ist; sonst bleibt die Größe unbekannt.
 */
function shoeLabel(label: string, women: boolean, plain?: 'uk' | 'us'): string {
  const eu = EU_NUMBER.exec(label);
  if (eu) return `EU ${eu[1]}${eu[2] ? '.5' : ''}`;
  const number = (re: RegExp) => {
    const m = re.exec(label);
    return m ? Number(m[1] ?? m[2]) : undefined;
  };
  const bare = number(PLAIN_NUMBER);
  const us = number(US_NUMBER) ?? (plain === 'us' ? bare : undefined);
  const uk = number(UK_NUMBER) ?? (plain === 'uk' ? bare : us && us - (women ? 2 : 1));
  return uk ? `EU ${uk + (women ? 33 : 34)}` : label;
}

/** „28 in“ ist der Bund in Zoll */
const clothesLabel = (label: string) => label.replace(/^(\d{2}) in$/, 'W$1');

/** women = nur bei Schuhen wichtig (Damen- und Herrengrößen zählen dort verschieden) */
const sizeOptions = (p: ShopifyProduct, shoes: boolean, women: boolean, plain?: 'uk' | 'us') => ({
  options: (p.options ?? []).map((o) => ({
    name: o.name,
    values: (o.values ?? []).map((v) => ({
      label: shoes ? shoeLabel(v.label ?? '', women, plain) : clothesLabel(v.label ?? ''),
      exists: v.exists,
      available: v.available === false ? 'SoldOut' : 'InStock',
    })),
  })),
});

/** Farbnamen der Shops, die userRules.ts nicht kennt (Zählung an 1.785 Teilen, 26.12.) */
const SHOP_COLORS: [RegExp, string][] = [
  [/\b(noir|nero|onyx|raven)\b/i, 'black'],
  [/\b(blanc|bianco|optic|cloud dancer)\b/i, 'white'],
  [/\b(natural|bone|vanilla|oat\w*|egret|pearl)\b/i, 'cream'],
  [/\b(marron[ei]?|espresso|cocoa|coffee|mocha|mahogany|tobacco|chestnut|bark|toffee)\b/i, 'brown'],
  [/\b(stone|greige|sesame|biscuit)\b/i, 'beige'],
  [/\b(gris|grigio|smoke|fog|pewter)\b/i, 'grey'],
  [/\bgraphite\b/i, 'charcoal'],
  [/\b(blu|bleu)\b/i, 'blue'],
  [/\b(verde|vert|forest|jungle)\b/i, 'green'],
  [/\b(rosso|rouge)\b/i, 'red'],
  [/\bmidnight\b/i, 'navy'],
  [/\bindigo|\b(raw|medium|light|dark|vintage|rinse) (wash|denim)\b/i, 'denim blue'],
];
const shopColor = (text: string) => SHOP_COLORS.find(([re]) => re.test(text))?.[1];

const plainText = (html?: string) => (html ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 600);

/** ein Treffer in unserem Format; gleiche Regeln wie bei Channel3 (falsche Art, Kinderteile, kein Foto → null) */
export function fromShopify(p: ShopifyProduct, query: ProductQuery): Product | null {
  const v = p.variants?.[0];
  const shop = v && shopOf(v);
  if (!shop || !buyable(v) || v.availability?.available === false) return null;
  const shoes = query.slot === 'shoes';
  // die Farbe steht oft nur in der Auswahl, nicht im Namen
  const named = v.options?.find((o) => /colou?r|farbe|couleur|colore/i.test(o.name ?? ''))?.label ?? '';
  const color = colorsInText(named).length ? named : (shopColor(`${named} ${p.title}`) ?? '');
  const photos = shopPhotos(p.media, []);
  const description = plainText(p.description?.plain);
  const like: C3Product = {
    id: v.id.replace(/^.*\//, ''),
    title: p.title,
    description,
    brands: [{ name: brandOf(shop.name, p.title, v.url, description) }],
    images: photos.map((url, i) => ({ url, is_main_image: i === 0, alt_text: color })),
    gender: query.slot === 'accessory' || query.slot === 'head' ? null : query.gender,
    offers: [
      {
        url: v.url,
        domain: shopHost(v),
        price: { price: euro(v.price), compare_at_price: oldPrice(v), currency: CURRENCY },
        availability: 'InStock',
      },
    ],
    variants: sizeOptions(p, shoes, query.gender === 'women', shop.sizes),
  };
  if (isKidsItem(like)) return null;
  const product = toProduct(like, query, CURRENCY);
  const direct = shop.host && (shoes ? shop.shoes : shop.clothes)[0] === 1 ? `${shopId(v)}.` : '';
  return product && { ...product, id: `sh-${shoes ? query.gender[0] : ''}${direct}${like.id}` };
}

/** erst höchstens PER_SHOP Teile je Shop, dann der Rest (Reihenfolge der Suche bleibt sonst) */
function mixShops(list: Product[]): Product[] {
  const count = new Map<string, number>();
  const first: Product[] = [];
  const rest: Product[] = [];
  list.forEach((p) => {
    const n = (count.get(p.shop) ?? 0) + 1;
    count.set(p.shop, n);
    (n <= PER_SHOP ? first : rest).push(p);
  });
  return [...first, ...rest];
}

/**
 * Zwei Teile, bei denen wir den Shop direkt fragen, dann eines, das der Katalog nachsehen muss: so wartet eine Runde kaum
 * auf dessen 5 Abfragen pro Sekunde (nachgestellt 26.12.: 23,8 statt 25,4 Sekunden je Runde).
 */
function directFirst(list: Product[]): Product[] {
  const direct = list.filter((p) => !fromCatalog(p.id));
  const other = list.filter((p) => fromCatalog(p.id));
  const out: Product[] = [];
  while (direct.length || other.length) out.push(...direct.splice(0, 2), ...other.splice(0, 1));
  return out;
}

/** gesucht ist etwas für den Winter („warm wool coat“, „padded jacket“) … */
const WARM = /\b(?:padded|puffer|puffa|puff|pad|quilt(?:ed)?|down|insulated|parka|shearling|lambskin|wool(?:len)?|winter|cashmere)\b/i;
/** … und so heißt das bei den Shops, auch auf Deutsch, Französisch, Italienisch und Spanisch */
const WARM_NAME = new RegExp(
  `${WARM.source}|cocoon|overcoat|duffle|daune|stepp|wattiert|gefüttert|winterjacke|lammfell|wollmantel|cappott|piumin|doudoune|plumas|abrigo`,
  'i',
);
/** hält im Winter nicht warm genug, auch wenn „Wool“ oder „Padded“ dabeisteht */
const THIN_NAME =
  /fleece(?!.?(?:lined|lining))|\b(?:vest|gilet|waistcoat|cardigan|blazer|overshirt|shacket|trench|windbreaker|softshell)\b|\bshirt jacket|weste\b|strickjacke|surchemise|light.?weight|\brain/i;
/** … auch in den anderen Sprachen */
const isThin = (name: string) => THIN_NAME.test(name) || VEST.test(name) || (THIN_OUTER.test(name) && !WARM_OUTER.test(name));

/** Wer etwas Warmes sucht, bekommt es zuerst; Fleecejacken und Westen kommen zuletzt (26.12.) */
function warmFirst(list: Product[], query: ProductQuery): Product[][] {
  const text = query.text ?? '';
  if (query.slot !== 'outer' || !WARM.test(text) || isThin(text)) return [list];
  const rank = ({ name }: Product) => (isThin(name.en) ? 2 : WARM_NAME.test(name.en) || WARM_OUTER.test(name.en) ? 0 : 1);
  return [0, 1, 2].map((r) => list.filter((p) => rank(p) === r));
}

/** alle Shops, die für diesen Bereich brauchbare Fotos haben */
const SHOE_SHOPS = Object.keys(SHOPS).filter((id) => SHOPS[id].shoes.length);
const OTHER_SHOPS = Object.keys(SHOPS).filter((id) => SHOPS[id].clothes.length);

/**
 * Zweige im Kategorien-Baum von Shopify (Unter-Zweige zählen mit). Ohne sie kam bei „women's camel wool coat“ zuerst eine
 * Strickhose (26.12.). https://shopify.github.io/product-taxonomy
 */
const CATEGORIES: Record<GarmentType, string[]> = {
  cap: ['aa-2-17-1', 'aa-2-17-10', 'aa-2-17-14'],
  beanie: ['aa-2-17-2', 'aa-2-17-16'],
  bucket: ['aa-2-17-5'],
  tshirt: ['aa-1-13-8', 'aa-1-13-9', 'aa-1-13-2', 'aa-1-13-6'],
  shirt: ['aa-1-13-7', 'aa-1-13-1', 'aa-1-13-5', 'aa-1-13-6', 'aa-1-13-11'],
  sweater: ['aa-1-13-12', 'aa-1-13-3', 'aa-1-13-14'],
  hoodie: ['aa-1-13-13', 'aa-1-13-14', 'aa-1-1-7'],
  blazer: ['aa-1-10-2-18'],
  jacket: ['aa-1-10-2', 'aa-1-10-6', 'aa-1-13-5', 'aa-1-1-8'],
  coat: ['aa-1-10-2'],
  trousers: ['aa-1-12', 'aa-1-1-1'],
  jeans: ['aa-1-12-4'],
  shorts: ['aa-1-14'],
  skirt: ['aa-1-15', 'aa-1-16'],
  sneakers: ['aa-8-8', 'aa-8-1'],
  boots: ['aa-8-3'],
  loafers: ['aa-8-9'],
  heels: ['aa-8-10'],
  bag: ['aa-5-4', 'lb-1', 'lb-2', 'lb-7', 'lb-10', 'lb-13'],
  scarf: ['aa-2-26'],
  watch: ['aa-6-11'],
  belt: ['aa-2-6'],
  sunglasses: ['aa-2-27'],
  jewelry: ['aa-6-1', 'aa-6-3', 'aa-6-5', 'aa-6-6', 'aa-6-7', 'aa-6-8', 'aa-6-9'],
};

/** unsere Farben (userRules.ts) in den Grundfarben von Shopify; benachbarte sind dabei, die genaue Reihenfolge macht die App */
const COLORS: Record<string, string[]> = {
  black: ['Black'],
  white: ['White'],
  cream: ['White', 'Beige'],
  camel: ['Beige', 'Brown'],
  navy: ['Navy', 'Blue'],
  grey: ['Gray'],
  charcoal: ['Gray', 'Black'],
  olive: ['Green'],
  brown: ['Brown'],
  burgundy: ['Red'],
  sage: ['Green'],
  sky: ['Blue'],
  denim: ['Blue'],
  coral: ['Orange', 'Pink', 'Red'],
  rose: ['Pink'],
  khaki: ['Green', 'Beige'],
  red: ['Red'],
  orange: ['Orange'],
  yellow: ['Yellow'],
  green: ['Green'],
  teal: ['Blue', 'Green'],
  blue: ['Blue', 'Navy'],
  purple: ['Purple'],
  pink: ['Pink'],
  beige: ['Beige'],
};
/**
 * Füllt ein Shop die erste Seite: alle Shops, von denen schon PER_SHOP Teile da sind. Nachgemessen am 27.12. an 34 echten
 * Suchen: „men's sneakers“ ab 550 € brachte 19 Teile von 2 Marken (17 von AMIRI), so sind es 20 Teile von 9 Marken.
 */
function fullShops(products: ShopifyProduct[]): string[] {
  const count = new Map<string, number>();
  products.forEach((p) => {
    const id = p.variants?.[0] ? shopGid(shopId(p.variants[0])) : '';
    count.set(id, (count.get(id) ?? 0) + 1);
  });
  const most = Math.max(0, ...count.values());
  return most < CROWDED ? [] : [...count.keys()].filter((id) => count.get(id)! >= PER_SHOP);
}

/** weniger Treffer in der gesuchten Farbe: noch einmal ohne Farbe suchen */
const FEW_HITS = 10;

const searches = new Map<string, { at: number; products: ShopifyProduct[] }>();
const SEARCHES_MAX = 100;

export function forgetSearches(): void {
  searches.clear();
}

export function shopifyProvider(config: ShopifyConfig): ProductProvider {
  return {
    id: 'channel3',
    async search(query) {
      const shoes = query.slot === 'shoes';
      const max = query.maxPrice && query.maxPrice > 0 ? priceStep(query.maxPrice) : null;
      const min = query.minPrice && query.minPrice > 0 ? priceFloorStep(query.minPrice) : null;
      const colors = [...new Set(colorsInText(query.text ?? '').flatMap((c) => COLORS[c] ?? []))];
      const attributes = [
        ...(query.slot !== 'accessory' && query.slot !== 'head'
          ? [{ name: 'Target gender', values: [query.gender === 'men' ? 'Male' : 'Female'] }]
          : []),
        ...(colors.length ? [{ name: 'Color', values: colors }] : []),
      ];
      const catalog = {
        // „warm padded jacket“ brachte viele Fleecejacken, „padded jacket“ kaum (26.12.)
        query: (WARM.test(query.text ?? '') ? query.text!.replace(/\bwarm /i, '') : query.text) || query.type || query.slot,
        view: 'compact',
        context: CONTEXT,
        pagination: { limit: config.key ? PAGE : PAGE_KEYLESS },
        filters: {
          ships_to: { country: COUNTRY },
          condition: ['new'],
          shops: (shoes ? SHOE_SHOPS : OTHER_SHOPS).map(shopGid),
          ...(max || min ? { price: { ...(min ? { min: min * 100 } : {}), ...(max ? { max: max * 100 } : {}) } } : {}),
          ...(query.type ? { categories: CATEGORIES[query.type].map((id) => `gid://shopify/TaxonomyCategory/${id}`) } : {}),
          ...(attributes.length ? { attributes } : {}),
        },
      };
      const key = JSON.stringify(catalog);
      let hit = searches.get(key);
      if (!hit || Date.now() - hit.at > PRICE_MS) {
        type Page = { products?: ShopifyProduct[]; pagination?: { cursor?: string } };
        const found = await catalogCall<Page>(config, 'search_catalog', catalog);
        hit = { at: Date.now(), products: found.products ?? [] };
        const cursor = !config.key && found.pagination?.cursor;
        const few = colors.length > 0 && hit.products.length < FEW_HITS;
        if (cursor || few) {
          // ohne Schlüssel kommen nur 10 auf einmal; klappt die zweite Abfrage nicht, reicht die erste
          const page2 = { ...catalog, pagination: { ...catalog.pagination, cursor } };
          const full = few ? [] : fullShops(hit.products);
          const next = few
            ? { ...catalog, filters: { ...catalog.filters, attributes: attributes.filter((a) => a.name !== 'Color') } }
            : full.length
              ? { ...catalog, filters: { ...catalog.filters, shops: catalog.filters.shops.filter((id) => !full.includes(id)) } }
              : page2;
          const ask = (c: Record<string, unknown>) =>
            catalogCall<Page>(config, 'search_catalog', c).then(({ products }) => products ?? [], () => null);
          const more = await ask(next);
          const rest = full.length && more && more.length < FEW_OTHERS ? await ask(page2) : null;
          hit.products = [...hit.products, ...(more ?? []), ...(rest ?? [])];
        }
        if (searches.size >= SEARCHES_MAX) searches.delete(searches.keys().next().value!);
        searches.set(key, hit);
      }
      const products = hit.products
        .map((p) => fromShopify(p, query))
        .filter((p): p is Product => !!p && (!query.maxPrice || p.price <= query.maxPrice))
        // die zweite Seite wiederholt manchmal Teile der ersten
        .filter((p, i, all) => all.findIndex((q) => q.id === p.id) === i);
      return warmFirst(products, query)
        .flatMap((list) => directFirst(mixShops(list)))
        .slice(0, query.limit ?? 30);
    },
  };
}

const lookupOf = (variant: string) => ({
  id: VARIANT + variant,
  view: 'compact',
  context: CONTEXT,
  // available: false = auch ausverkaufte Größen nennen (sonst fehlt das ganze Teil, wenn nur diese eine Größe weg ist)
  filters: { ships_to: { country: COUNTRY }, available: false },
});

const stateOf = (id: string, p: ShopifyProduct, price: Money, shoes: string, shop: (typeof SHOPS)[string]) => {
  const sizes = shopSizes(sizeOptions(p, !!shoes, shoes === 'w', shop.sizes));
  const there = sizes ? sizes.some(([, ok]) => ok) : p.variants?.[0]?.availability?.available !== false;
  if (!there || kidsSizes(sizes)) return { id, status: 'soldout' as const, checkedAt: Date.now() };
  return { id, status: 'ok' as const, price: euro(price), currency: CURRENCY, shopCount: 1, category: [], ...(sizes ? { sizes } : {}), checkedAt: Date.now() };
};

/**
 * Preis und Größen direkt beim Shop (https://shopify.dev/docs/agents/catalog/storefront-catalog): jeder Shop hat seine eigene
 * Grenze. Ohne Schlüssel, denn mit Schlüssel verlangt Shopify die Internet-Adresse der Person. Er nennt weder alle Fotos
 * noch den Link mit Herkunft: beides behält die App aus der Suche. null = keine brauchbare Antwort → Katalog fragen.
 */
async function askShop(id: string, config: ShopifyConfig): Promise<FreshState | null> {
  const [, shoes, shopNumber, variant] = SHOPIFY_ID.exec(id)!;
  const shop = SHOPS[shopNumber];
  if (!shop?.host) return null;
  try {
    const res = await send(config, `https://${shop.host}.myshopify.com/api/ucp/mcp`, 'lookup', callBody('get_product', lookupOf(variant)));
    if (!res.ok) return null;
    const data = (await res.json()) as { result?: { structuredContent?: { product?: ShopifyProduct } } };
    const p = data.result?.structuredContent?.product;
    const v = p?.variants?.[0];
    if (!v?.price || v.price.currency !== CURRENCY || v.price.amount < 100) return null;
    const state = stateOf(id, p!, v.price, shoes, shop);
    const old = oldPrice({ ...v, price: v.price });
    return state.status === 'ok' && old ? { ...state, originalPrice: old } : state;
  } catch {
    return null;
  }
}

/** aktueller Preis, lieferbare Größen und alle Fotos eines Teils (kostenlos) */
async function refreshOne(id: string, config: ShopifyConfig): Promise<FreshState> {
  const [, shoes, shopNumber, variant] = SHOPIFY_ID.exec(id)!;
  const direct = shopNumber ? await askShop(id, config) : null;
  if (direct) return direct;
  let p: ShopifyProduct | undefined;
  try {
    const found = await catalogCall<{ product?: ShopifyProduct; messages?: { code?: string }[] }>(config, 'get_product', lookupOf(variant));
    p = found.product;
    if (!p) return found.messages?.some((m) => m.code === 'not_found') ? { id, status: 'soldout', checkedAt: Date.now() } : { id, status: 'unknown' };
  } catch {
    return { id, status: 'unknown' };
  }
  const v = p.variants?.[0];
  const shop = v && shopOf(v);
  if (!shop || !buyable(v)) return { id, status: 'soldout', checkedAt: Date.now() };
  const state = stateOf(id, p, v.price, shoes, shop);
  if (state.status !== 'ok') return state;
  const offer = { url: v.url, shop: shopHost(v), price: state.price, ...(oldPrice(v) ? { originalPrice: oldPrice(v) } : {}) };
  // viaCatalog: der Shop hat nicht selbst geantwortet, die App fragt dann wieder langsamer (fresh.ts)
  return { ...state, ...offer, offers: [offer], ...(shopNumber ? { viaCatalog: true } : {}), photos: shopPhotos(p.media, shoes ? shop.shoes : shop.clothes) };
}

export function refreshShopify(ids: string[], config: ShopifyConfig): Promise<FreshState[]> {
  return Promise.all(ids.map((id) => refreshOne(id, config)));
}

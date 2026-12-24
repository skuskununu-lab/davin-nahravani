/**
 * DEMO-KATALOG
 *
 * Echte Marken und echte Modelle (siehe realProducts.ts), damit der Prototyp ohne
 * Verträge und API-Schlüssel funktioniert. Preise sind ungefähr.
 * Bild: das ausgelegte Foto von der Shopseite (packshots.ts), sonst ein freies Beispielfoto (photos.ts).
 * Der Link führt direkt auf die Produktseite (productUrls.ts).
 *
 * Später ersetzen echte Quellen diesen Katalog (siehe services/products).
 */
import type { FabricId, GarmentType, Gender, Localized, OccasionId, PriceTier, Product, Slot, StyleId } from '@/services/types';
import { hexToHsl, type Hsl } from '@/utils/colorHarmony';
import { remember } from '@/utils/remember';

import { LIVE_PRICES } from './livePrices';
import { PACKSHOTS } from './packshots';
import { packshotKey, photoColors, photoFor } from './photos';
import { PRODUCT_URLS } from './productUrls';
import { REAL_PRODUCTS, type RealModel } from './realProducts';

interface ColorDef {
  id: string;
  hex: string;
  name: Localized;
}

export const COLORS: Record<string, ColorDef> = {
  black: { id: 'black', hex: '#1F1E22', name: { de: 'Schwarz', en: 'Black' } },
  white: { id: 'white', hex: '#F7F5F0', name: { de: 'Weiß', en: 'White' } },
  cream: { id: 'cream', hex: '#EAE0CC', name: { de: 'Creme', en: 'Cream' } },
  camel: { id: 'camel', hex: '#C29B6C', name: { de: 'Camel', en: 'Camel' } },
  navy: { id: 'navy', hex: '#24324D', name: { de: 'Marine', en: 'Navy' } },
  grey: { id: 'grey', hex: '#9A9893', name: { de: 'Grau', en: 'Grey' } },
  charcoal: {
    id: 'charcoal',
    hex: '#3C3C40',
    name: { de: 'Anthrazit', en: 'Charcoal' },
  },
  olive: { id: 'olive', hex: '#5F6B46', name: { de: 'Oliv', en: 'Olive' } },
  brown: { id: 'brown', hex: '#6E4B36', name: { de: 'Braun', en: 'Brown' } },
  burgundy: {
    id: 'burgundy',
    hex: '#6E2233',
    name: { de: 'Bordeaux', en: 'Burgundy' },
  },
  sage: { id: 'sage', hex: '#A9B79C', name: { de: 'Salbei', en: 'Sage' } },
  sky: { id: 'sky', hex: '#A8C4E0', name: { de: 'Hellblau', en: 'Sky blue' } },
  denim: {
    id: 'denim',
    hex: '#4C6C92',
    name: { de: 'Denim-Blau', en: 'Denim blue' },
  },
  coral: { id: 'coral', hex: '#E2603F', name: { de: 'Koralle', en: 'Coral' } },
  rose: { id: 'rose', hex: '#E7B7BA', name: { de: 'Rosé', en: 'Rose' } },
  khaki: { id: 'khaki', hex: '#BFB08A', name: { de: 'Khaki', en: 'Khaki' } },
};

/** Farben, die zu fast allem passen. */
export const NEUTRALS = ['black', 'white', 'cream', 'camel', 'navy', 'grey', 'charcoal', 'brown', 'khaki', 'denim'];

interface Template {
  type: GarmentType;
  slot: Slot;
  name: Localized;
  genders: Gender[];
  /** 1 = sehr lässig, 5 = sehr formell */
  formality: Product['formality'];
  warmth: Product['warmth'];
  fabrics: FabricId[];
  /** bessere Stoffe ab dieser Preisklasse */
  luxuryFabrics?: FabricId[];
  styles: StyleId[];
  occasions: OccasionId[];
  colors: string[];
  tiers: PriceTier[];
}

const ALL_TIERS: PriceTier[] = ['budget', 'mid', 'premium', 'luxury'];

const TEMPLATES: Template[] = [
  // ---------- Kopf ----------
  {
    type: 'cap',
    slot: 'head',
    name: { de: 'Baseball-Cap', en: 'Baseball cap' },
    genders: ['unisex'],
    formality: 1,
    warmth: 1,
    fabrics: ['cotton'],
    luxuryFabrics: ['cashmere'],
    styles: ['streetwear', 'sporty', 'minimal'],
    occasions: ['everyday', 'sport', 'travel'],
    colors: ['black', 'navy', 'cream', 'olive'],
    tiers: ALL_TIERS,
  },
  {
    type: 'beanie',
    slot: 'head',
    name: { de: 'Strickmütze', en: 'Knit beanie' },
    genders: ['unisex'],
    formality: 2,
    warmth: 4,
    fabrics: ['wool'],
    luxuryFabrics: ['cashmere'],
    styles: ['minimal', 'streetwear', 'oldmoney', 'smartcasual'],
    occasions: ['everyday', 'travel'],
    colors: ['camel', 'grey', 'cream', 'burgundy', 'black'],
    tiers: ALL_TIERS,
  },
  {
    type: 'bucket',
    slot: 'head',
    name: { de: 'Bucket Hat', en: 'Bucket hat' },
    genders: ['unisex'],
    formality: 1,
    warmth: 1,
    fabrics: ['cotton', 'linen'],
    styles: ['streetwear', 'boho', 'avantgarde'],
    occasions: ['everyday', 'travel', 'party'],
    colors: ['cream', 'khaki', 'black', 'sage'],
    tiers: ['budget', 'mid', 'premium'],
  },
  // ---------- Oberteile ----------
  {
    type: 'tshirt',
    slot: 'top',
    name: { de: 'T-Shirt', en: 'T-shirt' },
    genders: ['women', 'men'],
    formality: 2,
    warmth: 1,
    fabrics: ['cotton'],
    luxuryFabrics: ['cotton', 'silk'],
    styles: ['minimal', 'streetwear', 'sporty', 'smartcasual'],
    occasions: ['everyday', 'travel', 'sport', 'date'],
    colors: ['white', 'black', 'grey', 'cream', 'sage', 'navy'],
    tiers: ALL_TIERS,
  },
  {
    type: 'shirt',
    slot: 'top',
    name: { de: 'Hemd', en: 'Shirt' },
    genders: ['men'],
    formality: 4,
    warmth: 2,
    fabrics: ['cotton'],
    luxuryFabrics: ['linen', 'silk'],
    styles: ['oldmoney', 'classic', 'smartcasual', 'minimal'],
    occasions: ['office', 'date', 'wedding', 'interview', 'everyday'],
    colors: ['white', 'sky', 'cream', 'navy'],
    tiers: ALL_TIERS,
  },
  {
    type: 'shirt',
    slot: 'top',
    name: { de: 'Bluse', en: 'Blouse' },
    genders: ['women'],
    formality: 4,
    warmth: 2,
    fabrics: ['cotton'],
    luxuryFabrics: ['silk'],
    styles: ['oldmoney', 'classic', 'smartcasual', 'boho'],
    occasions: ['office', 'date', 'wedding', 'interview', 'party'],
    colors: ['white', 'cream', 'rose', 'sky', 'black'],
    tiers: ALL_TIERS,
  },
  {
    type: 'sweater',
    slot: 'top',
    name: { de: 'Strickpullover', en: 'Knit sweater' },
    genders: ['women', 'men'],
    formality: 3,
    warmth: 4,
    fabrics: ['wool'],
    luxuryFabrics: ['cashmere'],
    styles: ['oldmoney', 'minimal', 'classic', 'smartcasual'],
    occasions: ['everyday', 'office', 'date', 'travel'],
    colors: ['camel', 'cream', 'navy', 'grey', 'burgundy', 'sage'],
    tiers: ALL_TIERS,
  },
  {
    type: 'hoodie',
    slot: 'top',
    name: { de: 'Hoodie', en: 'Hoodie' },
    genders: ['women', 'men'],
    formality: 1,
    warmth: 3,
    fabrics: ['cotton'],
    luxuryFabrics: ['cashmere'],
    styles: ['streetwear', 'sporty'],
    occasions: ['everyday', 'sport', 'travel'],
    colors: ['grey', 'black', 'olive', 'cream', 'coral'],
    tiers: ALL_TIERS,
  },
  // ---------- Jacken & Mäntel ----------
  {
    type: 'blazer',
    slot: 'outer',
    name: { de: 'Blazer', en: 'Blazer' },
    genders: ['women', 'men'],
    formality: 5,
    warmth: 2,
    fabrics: ['wool'],
    luxuryFabrics: ['wool', 'cashmere'],
    styles: ['oldmoney', 'classic', 'smartcasual', 'minimal', 'avantgarde'],
    occasions: ['office', 'interview', 'wedding', 'date', 'party'],
    colors: ['navy', 'black', 'camel', 'charcoal', 'cream'],
    tiers: ALL_TIERS,
  },
  {
    type: 'jacket',
    slot: 'outer',
    name: { de: 'Leichte Jacke', en: 'Light jacket' },
    genders: ['women', 'men'],
    formality: 2,
    warmth: 3,
    fabrics: ['technical'],
    luxuryFabrics: ['suede'],
    styles: ['streetwear', 'sporty', 'smartcasual', 'minimal'],
    occasions: ['everyday', 'travel', 'sport'],
    colors: ['olive', 'black', 'khaki', 'navy', 'brown'],
    tiers: ALL_TIERS,
  },
  {
    type: 'jacket',
    slot: 'outer',
    name: { de: 'Lederjacke', en: 'Leather jacket' },
    genders: ['women', 'men'],
    formality: 3,
    warmth: 3,
    fabrics: ['leather'],
    styles: ['streetwear', 'avantgarde', 'classic'],
    occasions: ['party', 'date', 'everyday'],
    colors: ['black', 'brown', 'burgundy'],
    tiers: ['mid', 'premium', 'luxury'],
  },
  {
    type: 'coat',
    slot: 'outer',
    name: { de: 'Wollmantel', en: 'Wool coat' },
    genders: ['women', 'men'],
    formality: 4,
    warmth: 5,
    fabrics: ['wool'],
    luxuryFabrics: ['cashmere'],
    styles: ['oldmoney', 'classic', 'minimal', 'smartcasual'],
    occasions: ['office', 'everyday', 'wedding', 'interview', 'date'],
    colors: ['camel', 'charcoal', 'navy', 'black', 'cream'],
    tiers: ALL_TIERS,
  },
  {
    type: 'coat',
    slot: 'outer',
    name: { de: 'Trenchcoat', en: 'Trench coat' },
    genders: ['women', 'men'],
    formality: 4,
    warmth: 3,
    fabrics: ['cotton', 'technical'],
    styles: ['classic', 'oldmoney', 'minimal'],
    occasions: ['office', 'everyday', 'travel'],
    colors: ['khaki', 'black', 'navy'],
    tiers: ALL_TIERS,
  },
  // ---------- Unterteile ----------
  {
    type: 'trousers',
    slot: 'bottom',
    name: { de: 'Stoffhose', en: 'Tailored trousers' },
    genders: ['women', 'men'],
    formality: 4,
    warmth: 3,
    fabrics: ['wool'],
    luxuryFabrics: ['wool', 'cashmere'],
    styles: ['oldmoney', 'classic', 'minimal', 'smartcasual', 'avantgarde'],
    occasions: ['office', 'interview', 'wedding', 'date', 'everyday'],
    colors: ['charcoal', 'navy', 'cream', 'camel', 'black', 'grey'],
    tiers: ALL_TIERS,
  },
  {
    type: 'trousers',
    slot: 'bottom',
    name: { de: 'Leinenhose', en: 'Linen trousers' },
    genders: ['women', 'men'],
    formality: 3,
    warmth: 1,
    fabrics: ['linen'],
    styles: ['oldmoney', 'boho', 'minimal'],
    occasions: ['everyday', 'travel', 'date', 'wedding'],
    colors: ['cream', 'white', 'khaki', 'sage'],
    tiers: ALL_TIERS,
  },
  {
    type: 'trousers',
    slot: 'bottom',
    name: { de: 'Jogginghose', en: 'Sweatpants' },
    genders: ['women', 'men'],
    formality: 1,
    warmth: 3,
    fabrics: ['cotton'],
    luxuryFabrics: ['cashmere'],
    styles: ['sporty', 'streetwear'],
    occasions: ['sport', 'everyday', 'travel'],
    colors: ['grey', 'black', 'navy', 'cream'],
    tiers: ALL_TIERS,
  },
  {
    type: 'jeans',
    slot: 'bottom',
    name: { de: 'Jeans', en: 'Jeans' },
    genders: ['women', 'men'],
    formality: 2,
    warmth: 2,
    fabrics: ['denim'],
    styles: ['streetwear', 'smartcasual', 'minimal', 'classic', 'boho'],
    occasions: ['everyday', 'date', 'travel', 'party'],
    colors: ['denim', 'black', 'white', 'sky'],
    tiers: ALL_TIERS,
  },
  {
    type: 'shorts',
    slot: 'bottom',
    name: { de: 'Shorts', en: 'Shorts' },
    genders: ['women', 'men'],
    formality: 1,
    warmth: 1,
    fabrics: ['cotton', 'linen'],
    styles: ['sporty', 'streetwear', 'boho', 'minimal'],
    occasions: ['everyday', 'sport', 'travel'],
    colors: ['khaki', 'navy', 'cream', 'black'],
    tiers: ['budget', 'mid', 'premium'],
  },
  {
    type: 'skirt',
    slot: 'bottom',
    name: { de: 'Midirock', en: 'Midi skirt' },
    genders: ['women'],
    formality: 4,
    warmth: 2,
    fabrics: ['cotton', 'wool'],
    luxuryFabrics: ['silk'],
    styles: ['oldmoney', 'classic', 'boho', 'minimal', 'avantgarde'],
    occasions: ['office', 'date', 'wedding', 'party', 'everyday'],
    colors: ['black', 'cream', 'camel', 'burgundy', 'sage', 'rose'],
    tiers: ALL_TIERS,
  },
  // ---------- Schuhe ----------
  {
    type: 'sneakers',
    slot: 'shoes',
    name: { de: 'Sneaker', en: 'Sneakers' },
    genders: ['unisex'],
    formality: 2,
    warmth: 2,
    fabrics: ['leather'],
    luxuryFabrics: ['leather', 'suede'],
    styles: ['streetwear', 'minimal', 'sporty', 'smartcasual'],
    occasions: ['everyday', 'travel', 'sport', 'date'],
    colors: ['white', 'black', 'cream', 'grey'],
    tiers: ALL_TIERS,
  },
  {
    type: 'boots',
    slot: 'shoes',
    name: { de: 'Stiefeletten', en: 'Ankle boots' },
    genders: ['unisex'],
    formality: 3,
    warmth: 4,
    fabrics: ['leather'],
    luxuryFabrics: ['suede', 'leather'],
    styles: ['classic', 'oldmoney', 'streetwear', 'avantgarde', 'boho'],
    occasions: ['everyday', 'office', 'date', 'party', 'travel'],
    colors: ['brown', 'black', 'camel'],
    tiers: ALL_TIERS,
  },
  {
    type: 'loafers',
    slot: 'shoes',
    name: { de: 'Loafer', en: 'Loafers' },
    genders: ['unisex'],
    formality: 4,
    warmth: 2,
    fabrics: ['leather'],
    luxuryFabrics: ['suede'],
    styles: ['oldmoney', 'classic', 'smartcasual', 'minimal'],
    occasions: ['office', 'interview', 'wedding', 'date', 'everyday'],
    colors: ['brown', 'black', 'camel', 'burgundy'],
    tiers: ALL_TIERS,
  },
  {
    type: 'heels',
    slot: 'shoes',
    name: { de: 'Pumps', en: 'Heels' },
    genders: ['women'],
    formality: 5,
    warmth: 1,
    fabrics: ['leather'],
    luxuryFabrics: ['suede', 'leather'],
    styles: ['classic', 'oldmoney', 'avantgarde', 'minimal'],
    occasions: ['party', 'wedding', 'date', 'office', 'interview'],
    colors: ['black', 'camel', 'burgundy', 'rose'],
    tiers: ALL_TIERS,
  },
  // ---------- Accessoires ----------
  {
    type: 'bag',
    slot: 'accessory',
    name: { de: 'Ledertasche', en: 'Leather bag' },
    genders: ['unisex'],
    formality: 3,
    warmth: 1,
    fabrics: ['leather'],
    luxuryFabrics: ['leather', 'suede'],
    styles: ['oldmoney', 'classic', 'minimal', 'smartcasual', 'avantgarde'],
    occasions: ['office', 'everyday', 'date', 'travel', 'wedding', 'party'],
    colors: ['brown', 'black', 'camel', 'cream', 'burgundy'],
    tiers: ALL_TIERS,
  },
  {
    type: 'scarf',
    slot: 'accessory',
    name: { de: 'Schal', en: 'Scarf' },
    genders: ['unisex'],
    formality: 3,
    warmth: 4,
    fabrics: ['wool'],
    luxuryFabrics: ['cashmere'],
    styles: ['oldmoney', 'classic', 'minimal', 'smartcasual'],
    occasions: ['everyday', 'office', 'travel', 'date'],
    colors: ['camel', 'grey', 'burgundy', 'cream', 'navy'],
    tiers: ALL_TIERS,
  },
];

/**
 * Link zum Produkt: die echte Produktseite im Shop (productUrls.ts).
 * Nur falls dort nichts steht: Google-Suche nach Marke + Artikelname.
 */
export function productQuery(brand: string, model: string): string {
  return `${brand} ${model}`;
}

export function productLink(brand: string, model: string): string {
  return PRODUCT_URLS[`${brand}|${model}`] ?? `https://www.google.com/search?q=${encodeURIComponent(productQuery(brand, model))}`;
}

const HAS_PACKSHOTS = Object.keys(PACKSHOTS).length > 0;

function buildCatalog(): Product[] {
  const products: Product[] = [];
  TEMPLATES.forEach((t, ti) => {
    t.genders.forEach((gender) => {
      // Nur Farben, für die es ein echtes Foto gibt – sonst passt das Bild nicht zum Namen.
      const palette = photoColors(t.name.en, gender) ?? [];
      if (!HAS_PACKSHOTS && palette.length === 0) return;
      t.tiers.forEach((tier, tierIndex) => {
        // Pro Preisklasse zwei Farben, rotierend, damit es Abwechslung gibt.
        const colorIds = [0, 1].map((k) => palette[(tierIndex * 2 + k + ti) % palette.length]);
        // Eine Preisklasse kann mehrere Modelle haben (z. B. viele Sneaker)
        const reals = [REAL_PRODUCTS[t.name.en]?.[tier] ?? []].flat();
        reals.forEach((real, mi) => {
          const v: Partial<NonNullable<RealModel['women']>> =
            (gender === 'women' ? real.women : gender === 'men' ? real.men : undefined) ?? {};
          const model = v.model ?? real.model;
          const brand = v.brand ?? real.brand;
          const url = productLink(brand, model);
          // Shopname aus dem echten Link, damit „bei …“ immer zum Ziel von „Zum Shop“ passt.
          const site = PRODUCT_URLS[`${brand}|${model}`]
            ? new URL(url).hostname.replace(/^(www|en|us)\./, '')
            : (v.site ?? real.site);
          // Nur Artikel mit geprüftem Link UND flach ausgelegtem Shop-Foto – in den Farben der Fotos.
          // (Solange es noch keine Shop-Fotos gibt: Beispielfotos.)
          const product = packshotKey(brand, model);
          const shots = Object.entries(PACKSHOTS).filter(
            ([, s]) => s.product === product && (!s.gender || s.gender === gender) && COLORS[s.color],
          );
          if (HAS_PACKSHOTS && shots.length === 0) return;
          const colors = HAS_PACKSHOTS ? shots.map(([, s]) => s.color) : colorIds;
          // Echter Preis aus dem Shop (bei Angeboten der Angebotspreis), sonst ungefährer Listenpreis
          const live = LIVE_PRICES[`${brand} ${model}|${url}`];
          Array.from(new Set(colors)).forEach((colorId) => {
            const shot = shots.find(([, s]) => s.color === colorId);
            const color = COLORS[colorId];
            const fabrics = (tier === 'luxury' || tier === 'premium') && t.luxuryFabrics ? t.luxuryFabrics : t.fabrics;
            products.push({
              id: `${t.type}-${ti}-${gender}-${tier}-${colorId}${mi ? `-${mi}` : ''}`,
              name: { de: model, en: model },
              brand,
              slot: t.slot,
              type: t.type,
              gender,
              colorName: color.name,
              colorHex: color.hex,
              fabrics,
              warmth: t.warmth,
              formality: t.formality,
              styles: t.styles,
              occasions: t.occasions,
              price: live?.price ?? v.price ?? real.price,
              originalPrice: live?.was,
              priceCheckedAt: live?.checked,
              currency: 'EUR',
              tier,
              shop: site,
              url,
              imageUrl: photoFor(t.name.en, gender, colorId),
              packshot: shot?.[0],
              source: 'demo',
            });
          });
        });
      });
    });
  });
  return products;
}

export const CATALOG: Product[] = buildCatalog();

function rgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const GREYS = ['black', 'white', 'grey', 'charcoal'];

/**
 * Reiner Farbabstand hielt helles Grau und Beige für „Rosé“ (alle 46 „Rosé“-Teile einer echten Stichprobe, 24.12.):
 * ganz ohne Farbton gibt es nur Grautöne, und Rosé muss wirklich rötlich sein.
 */
function possible(id: string, c: Hsl | null): boolean {
  if (!c) return true;
  if (c.s < 0.08) return GREYS.includes(id);
  return id !== 'rose' || (c.s >= 0.15 && (c.h >= 325 || c.h <= 20));
}

/** Die ähnlichste Farbe aus unserer Palette, z. B. für Fotos aus Shops. */
export const nearestColorId = remember((hex): string => {
  const target = rgb(hex);
  if (!target) return 'grey';
  let best = 'grey';
  let bestDist = Infinity;
  const hsl = hexToHsl(hex);
  Object.values(COLORS).forEach((c) => {
    if (!possible(c.id, hsl)) return;
    const v = rgb(c.hex)!;
    // gewichtete Distanz – grob an das menschliche Sehen angepasst
    const d = 2 * (v[0] - target[0]) ** 2 + 4 * (v[1] - target[1]) ** 2 + 3 * (v[2] - target[2]) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = c.id;
    }
  });
  return best;
});

export function colorIdFromHex(hex: string): string | undefined {
  if (!hex) return undefined;
  return Object.values(COLORS).find((c) => c.hex.toLowerCase() === hex.toLowerCase())?.id ?? nearestColorId(hex);
}

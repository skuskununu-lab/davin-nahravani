/**
 * Outfit-Logik ohne KI-Schlüssel ("Demo-KI").
 *
 * Sie wird für zwei Dinge benutzt:
 *  1. Als Ersatz, wenn keine echte KI eingerichtet ist (Prototyp läuft sofort).
 *  2. Auf dem Server, um für die echte KI (Claude) passende Kandidaten
 *     vorzusortieren, damit sie nur aus kaufbaren Produkten wählt.
 */
import { CATALOG, COLORS, NEUTRALS, colorIdFromHex } from '@/data/catalog';
import { matchesGender } from '@/services/products';
import type {
  GarmentType,
  Locale,
  OccasionId,
  Outfit,
  OutfitRequest,
  PriceTier,
  Product,
  Slot,
  StyleId,
  TasteProfile,
} from '@/services/types';

const TIERS: PriceTier[] = ['budget', 'mid', 'premium', 'luxury'];

const OCCASION_FORMALITY: Record<OccasionId, number> = {
  sport: 1,
  travel: 2,
  everyday: 2.5,
  date: 3.5,
  party: 4,
  office: 4,
  wedding: 5,
  interview: 5,
};

const STYLE_FORMALITY: Record<StyleId, number> = {
  sporty: 1.5,
  streetwear: 2,
  boho: 2.5,
  minimal: 3,
  smartcasual: 3.5,
  avantgarde: 3.5,
  classic: 4,
  oldmoney: 4,
};

/** Kleiner, vorhersagbarer Zufallsgenerator (gleicher Seed = gleiches Ergebnis). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Wie warm sollte die Kleidung sein? 1 (leicht) bis 5 (sehr warm). */
export function targetWarmth(temperature: number | null): number {
  if (temperature === null) return 2.8;
  if (temperature < 0) return 5;
  if (temperature < 8) return 4.3;
  if (temperature < 14) return 3.5;
  if (temperature < 20) return 2.6;
  if (temperature < 25) return 1.8;
  return 1;
}

export function targetFormality(req: OutfitRequest): number {
  const values: number[] = [];
  if (req.occasion) values.push(OCCASION_FORMALITY[req.occasion]);
  req.styles.forEach((s) => values.push(STYLE_FORMALITY[s]));
  if (!values.length) return 2.8;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function isNeutral(p: Product): boolean {
  const id = colorIdFromHex(p.colorHex);
  return !!id && NEUTRALS.includes(id);
}

function tasteScore(p: Product, taste?: TasteProfile): number {
  if (!taste || taste.events === 0) return 0;
  const clamp = (v: number) => Math.max(-3, Math.min(3, v));
  const colorId = colorIdFromHex(p.colorHex) ?? '';
  let s = 0;
  s += clamp(p.styles.reduce((sum, st) => sum + (taste.styles[st] ?? 0), 0)) * 0.35;
  s += clamp(taste.colors[colorId] ?? 0) * 0.5;
  s += clamp(taste.types[p.type] ?? 0) * 0.4;
  s += clamp(taste.brands[p.brand] ?? 0) * 0.25;
  s += clamp(taste.tiers[p.tier] ?? 0) * 0.25;
  return s;
}

/** Punktzahl: Wie gut passt ein einzelnes Teil zur Anfrage? */
export function scoreProduct(p: Product, req: OutfitRequest, taste?: TasteProfile): number {
  let s = 0;
  const warmth = targetWarmth(req.temperature);
  const formality = targetFormality(req);

  if (req.styles.length) {
    const overlap = p.styles.filter((st) => req.styles.includes(st)).length;
    s += overlap > 0 ? 2 + overlap : -1.5;
  }
  if (req.occasion) s += p.occasions.includes(req.occasion) ? 2.5 : -1;

  if (req.budget) {
    const diff = Math.abs(TIERS.indexOf(p.tier) - TIERS.indexOf(req.budget));
    s += diff === 0 ? 3 : diff === 1 ? 0 : -4;
  } else {
    // ohne Budget: Mittelklasse leicht bevorzugen, Luxus nicht ausschließen
    s += p.tier === 'mid' || p.tier === 'premium' ? 0.5 : 0;
  }

  if (req.fabrics.length) {
    s += p.fabrics.some((f) => req.fabrics.includes(f)) ? 2.5 : -0.5;
  }

  if (p.slot !== 'outer' && p.slot !== 'accessory') {
    s -= Math.abs(p.warmth - warmth) * 1.1;
  }
  s -= Math.abs(p.formality - formality) * 0.9;

  if (req.rain) {
    if (p.fabrics.includes('suede')) s -= 2.5;
    if (p.type === 'boots' || p.fabrics.includes('technical')) s += 1.5;
    if (p.type === 'heels' || p.type === 'shorts') s -= 1.5;
  }

  if (req.colors?.length) {
    const id = colorIdFromHex(p.colorHex);
    if (id && req.colors.includes(id)) s += 3;
  }

  s += tasteScore(p, taste);
  return s;
}

/** Welche Teile braucht das Outfit? */
export function neededSlots(req: OutfitRequest): Slot[] {
  const t = req.temperature;
  const formality = targetFormality(req);
  const slots: Slot[] = [];
  const wantsHeadwear =
    (t !== null && t < 6) ||
    (t !== null && t > 24) ||
    req.styles.includes('streetwear') ||
    req.occasion === 'sport';
  if (wantsHeadwear && formality < 4) slots.push('head');
  const needsOuter = (t !== null && t < 17) || req.rain || (t === null && formality >= 4);
  if (needsOuter) slots.push('outer');
  slots.push('top', 'bottom', 'shoes');
  const wantsAccessory =
    (t !== null && t < 5) || ['office', 'date', 'wedding', 'party', 'travel', 'interview'].includes(req.occasion ?? '');
  if (wantsAccessory) slots.push('accessory');
  return slots;
}

/** Teile, die bei bestimmten Temperaturen keinen Sinn ergeben. */
function allowedForWeather(p: Product, req: OutfitRequest): boolean {
  const t = req.temperature;
  if (t === null) return p.type !== 'beanie' && p.type !== 'shorts' && p.type !== 'scarf';
  if (p.type === 'beanie' || p.type === 'scarf') return t < 8;
  if (p.type === 'shorts') return t >= 22;
  if (p.type === 'cap' || p.type === 'bucket') return t >= 8;
  if (p.slot === 'outer' && p.warmth >= 5) return t < 10;
  if (p.slot === 'outer' && p.warmth <= 2) return t >= 8;
  return true;
}

export function candidatesFor(
  slot: Slot,
  req: OutfitRequest,
  taste?: TasteProfile,
  catalog: Product[] = CATALOG,
): Product[] {
  return catalog
    .filter((p) => p.slot === slot && matchesGender(p, req.gender) && allowedForWeather(p, req))
    .map((p) => ({ p, s: scoreProduct(p, req, taste) }))
    .sort((a, b) => b.s - a.s)
    .map((x) => x.p);
}

/** Passen zwei Teile zusammen? (Farben + Formalität) */
export function pairScore(a: Product, b: Product): number {
  let s = 0;
  const fDiff = Math.abs(a.formality - b.formality);
  if (fDiff >= 3) s -= 4;
  else if (fDiff === 2) s -= 1;
  const aNeutral = isNeutral(a);
  const bNeutral = isNeutral(b);
  if (!aNeutral && !bNeutral && a.colorHex !== b.colorHex) s -= 2.5;
  if (a.colorHex === b.colorHex && a.slot !== 'shoes' && b.slot !== 'shoes') s -= 0.8;
  return s;
}

const SLOT_ORDER: Slot[] = ['head', 'outer', 'top', 'bottom', 'shoes', 'accessory'];

export function sortItems(items: Product[]): Product[] {
  return [...items].sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot));
}

const STYLE_TITLES: Record<StyleId, Record<Locale, string>> = {
  oldmoney: { de: 'Old Money', en: 'Old money' },
  minimal: { de: 'Clean & Minimal', en: 'Clean & minimal' },
  streetwear: { de: 'Streetwear', en: 'Streetwear' },
  smartcasual: { de: 'Smart Casual', en: 'Smart casual' },
  sporty: { de: 'Sportlich', en: 'Sporty' },
  classic: { de: 'Klassisch', en: 'Classic' },
  boho: { de: 'Boho', en: 'Boho' },
  avantgarde: { de: 'Mutig', en: 'Bold' },
};

function dominantStyle(items: Product[], req: OutfitRequest): StyleId {
  const counts = new Map<StyleId, number>();
  items.forEach((p) =>
    p.styles.forEach((s) => counts.set(s, (counts.get(s) ?? 0) + (req.styles.includes(s) ? 3 : 1))),
  );
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'minimal';
}

export function describeOutfit(items: Product[], req: OutfitRequest, locale: Locale): { title: string; description: string } {
  const main = items.find((p) => p.slot === 'outer') ?? items.find((p) => p.slot === 'top') ?? items[0];
  const style = STYLE_TITLES[dominantStyle(items, req)][locale];
  const inWord = locale === 'de' ? 'in' : 'in';
  const title = `${style} ${inWord} ${main.colorName[locale]}`;
  const parts = items
    .filter((p) => p.slot !== 'accessory')
    .map((p) => `${p.name[locale]} (${p.colorName[locale]})`);
  const total = items.reduce((sum, p) => sum + p.price, 0);
  const priceText =
    locale === 'de'
      ? `Gesamt ca. ${Math.round(total).toLocaleString('de-DE')} €.`
      : `Total approx. €${Math.round(total).toLocaleString('en-US')}.`;
  const weather =
    req.temperature !== null
      ? locale === 'de'
        ? ` Passend für ${req.temperature} °C${req.rain ? ' und Regen' : ''}.`
        : ` Works for ${req.temperature} °C${req.rain ? ' and rain' : ''}.`
      : '';
  const description = `${parts.join(' · ')}.${weather} ${priceText}`;
  return { title, description };
}

let idCounter = 0;
export function newId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export interface GenerateOptions {
  count?: number;
  seed?: number;
  locale?: Locale;
  taste?: TasteProfile;
  catalog?: Product[];
}

/** Baut `count` verschiedene Outfits (Standard: 3). */
export function generateOutfits(req: OutfitRequest, opts: GenerateOptions = {}): Outfit[] {
  const count = opts.count ?? 3;
  const locale = opts.locale ?? 'de';
  const rand = seededRandom(opts.seed ?? Date.now());
  const slots = neededSlots(req);
  const used = new Map<string, number>();
  const usedTopTypes = new Map<GarmentType, number>();
  const outfits: Outfit[] = [];

  const pools = new Map<Slot, Product[]>();
  slots.forEach((slot) => pools.set(slot, candidatesFor(slot, req, opts.taste, opts.catalog).slice(0, 24)));

  for (let i = 0; i < count; i++) {
    const chosen: Product[] = [];
    // Reihenfolge: zuerst das Hauptteil, dann der Rest passend dazu
    const order: Slot[] = ['top', 'bottom', 'outer', 'shoes', 'head', 'accessory'].filter((s) =>
      slots.includes(s as Slot),
    ) as Slot[];
    for (const slot of order) {
      const pool = pools.get(slot) ?? [];
      if (!pool.length) continue;
      let best: Product | undefined;
      let bestScore = -Infinity;
      pool.forEach((p, rank) => {
        let s = -rank * 0.35 + rand() * 1.8;
        s -= (used.get(p.id) ?? 0) * 6;
        if (slot === 'top') s -= (usedTopTypes.get(p.type) ?? 0) * 1.5;
        chosen.forEach((c) => (s += pairScore(p, c)));
        if (s > bestScore) {
          bestScore = s;
          best = p;
        }
      });
      if (best) chosen.push(best);
    }
    chosen.forEach((p) => used.set(p.id, (used.get(p.id) ?? 0) + 1));
    const top = chosen.find((p) => p.slot === 'top');
    if (top) usedTopTypes.set(top.type, (usedTopTypes.get(top.type) ?? 0) + 1);

    const items = sortItems(chosen);
    const { title, description } = describeOutfit(items, req, locale);
    outfits.push({
      id: newId('outfit'),
      title,
      description,
      items,
      createdAt: Date.now(),
      request: req,
      generatedBy: 'demo',
    });
  }
  return outfits;
}

/** Alternativen für ein einzelnes Teil ("Teil tauschen"). */
export function alternativesFor(
  product: Product,
  outfit: Outfit,
  taste?: TasteProfile,
  limit = 8,
): Product[] {
  const others = outfit.items.filter((p) => p.id !== product.id);
  return candidatesFor(product.slot, outfit.request, taste)
    .filter((p) => p.id !== product.id)
    .map((p, rank) => ({ p, s: -rank * 0.3 + others.reduce((sum, o) => sum + pairScore(p, o), 0) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.p);
}

// ---------------------------------------------------------------------------
// Chat ohne echte KI: einfache Schlüsselwörter verstehen
// ---------------------------------------------------------------------------

const KEYWORDS: { re: RegExp; apply: (r: OutfitRequest) => void; de: string; en: string }[] = [
  {
    re: /wärmer|warm|kalt|winter|friere|warmer|cold/i,
    apply: (r) => (r.temperature = Math.min(r.temperature ?? 12, 12) - 7),
    de: 'wärmer',
    en: 'warmer',
  },
  {
    re: /leichter|kühler|luftig|sommer|heiß|heiss|lighter|summer|hot/i,
    apply: (r) => (r.temperature = Math.max(r.temperature ?? 18, 18) + 7),
    de: 'leichter',
    en: 'lighter',
  },
  {
    re: /günstiger|billiger|preiswert|weniger geld|cheaper|budget/i,
    apply: (r) => (r.budget = TIERS[Math.max(0, TIERS.indexOf(r.budget ?? 'mid') - 1)]),
    de: 'günstiger',
    en: 'cheaper',
  },
  {
    re: /teurer|luxus|luxuriös|edler|hochwertiger|luxury|fancier/i,
    apply: (r) => (r.budget = TIERS[Math.min(3, TIERS.indexOf(r.budget ?? 'mid') + 1)]),
    de: 'hochwertiger',
    en: 'more premium',
  },
  { re: /sportlich|sporty|gym|training/i, apply: (r) => (r.styles = ['sporty']), de: 'sportlicher', en: 'sportier' },
  { re: /elegant|schick|schicker|fein|classy/i, apply: (r) => (r.styles = ['classic', 'oldmoney']), de: 'eleganter', en: 'more elegant' },
  { re: /street|lässig|locker|casual/i, apply: (r) => (r.styles = ['streetwear', 'smartcasual']), de: 'lässiger', en: 'more casual' },
  { re: /minimal|schlicht|clean/i, apply: (r) => (r.styles = ['minimal']), de: 'schlichter', en: 'more minimal' },
  { re: /old money|quiet luxury/i, apply: (r) => (r.styles = ['oldmoney']), de: 'Old Money', en: 'old money' },
  { re: /büro|arbeit|office|meeting/i, apply: (r) => (r.occasion = 'office'), de: 'fürs Büro', en: 'for the office' },
  { re: /date|verabredung/i, apply: (r) => (r.occasion = 'date'), de: 'fürs Date', en: 'for a date' },
  { re: /hochzeit|wedding/i, apply: (r) => (r.occasion = 'wedding'), de: 'für eine Hochzeit', en: 'for a wedding' },
  { re: /party|feiern|club/i, apply: (r) => (r.occasion = 'party'), de: 'für die Party', en: 'for a party' },
  { re: /vorstellungsgespräch|bewerbung|interview/i, apply: (r) => (r.occasion = 'interview'), de: 'fürs Vorstellungsgespräch', en: 'for an interview' },
  { re: /reise|urlaub|travel|flug/i, apply: (r) => (r.occasion = 'travel'), de: 'für die Reise', en: 'for travel' },
  { re: /regen|rain/i, apply: (r) => (r.rain = true), de: 'regenfest', en: 'rain-ready' },
  { re: /herren|männer|mann\b|for men|\bmen\b/i, apply: (r) => (r.gender = 'men'), de: 'für Herren', en: 'for men' },
  { re: /damen|frauen|frau\b|for women|\bwomen\b/i, apply: (r) => (r.gender = 'women'), de: 'für Damen', en: 'for women' },
];

export interface DemoChatResult {
  request: OutfitRequest;
  understood: string[];
}

/** Liest Wünsche aus einer Chat-Nachricht und passt die Anfrage an. */
export function applyChatMessage(base: OutfitRequest, message: string, locale: Locale): DemoChatResult {
  const req: OutfitRequest = { ...base, styles: [...base.styles], fabrics: [...base.fabrics], colors: [...(base.colors ?? [])] };
  const understood: string[] = [];
  KEYWORDS.forEach((k) => {
    if (k.re.test(message)) {
      k.apply(req);
      understood.push(locale === 'de' ? k.de : k.en);
    }
  });
  const lower = message.toLowerCase();
  Object.values(COLORS).forEach((c) => {
    if (lower.includes(c.name.de.toLowerCase()) || lower.includes(c.name.en.toLowerCase())) {
      if (!req.colors!.includes(c.id)) req.colors!.push(c.id);
      understood.push(c.name[locale]);
    }
  });
  const fabricWords: Record<string, Product['fabrics'][number]> = {
    kaschmir: 'cashmere',
    cashmere: 'cashmere',
    leinen: 'linen',
    linen: 'linen',
    wolle: 'wool',
    wool: 'wool',
    seide: 'silk',
    silk: 'silk',
    leder: 'leather',
    leather: 'leather',
    baumwolle: 'cotton',
    cotton: 'cotton',
  };
  Object.entries(fabricWords).forEach(([word, fabric]) => {
    if (lower.includes(word) && !req.fabrics.includes(fabric)) {
      req.fabrics.push(fabric);
      understood.push(word);
    }
  });
  req.note = message;
  return { request: req, understood };
}

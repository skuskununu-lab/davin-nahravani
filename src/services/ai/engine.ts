/**
 * Outfit-Logik ohne KI-Schlüssel ("Demo-KI").
 *
 * Sie wird für zwei Dinge benutzt:
 *  1. Als Ersatz, wenn keine echte KI eingerichtet ist (Prototyp läuft sofort).
 *  2. Auf dem Server, um für die echte KI (Claude) passende Kandidaten
 *     vorzusortieren, damit sie nur aus kaufbaren Produkten wählt.
 */
import { colorIdsOf, colorsInText, hitsNoGoColor } from '@/services/products/userRules';
import { ageProfile } from '@/data/age';
import { CATALOG, COLORS, NEUTRALS } from '@/data/catalog';
import { fabricMatch } from '@/data/fabrics';
import { GARMENTS } from '@/data/garments';
import { canCutout, packshotOf } from '@/data/photos';
import { LIGHT_OUTER, THICK_OUTER, THIN_OUTER, VEST, WARM_OUTER } from '@/data/weatherWords';
import { closedSlots, isExcluded } from '@/services/exclude';
import { fitsWith, formalityOf, pieceScore, styleBreaks, type Wanted } from '@/services/products/styleScore';
import { wrongKind } from '@/services/products/pieceKind';
import type { Rated } from '@/services/products/variety';
import { inSize } from '@/services/products/sizes';
import { ADD_ITEM_ID } from '@/services/products/types';
import { OPTIONAL_SLOTS, fitToBudget, hardItemCap, outfitTotal, slotCap } from '@/services/products/budget';
import { normalizeRequest } from '@/services/types';
import { colorsClash, colorsTonal } from '@/utils/colorHarmony';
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

import { avoidedTypes, detectAudience, fitsAudience, parseAge, parseBudget, parseSize } from './intent';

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
  const shift = ageProfile(req.age)?.formalityShift ?? 0;
  if (!values.length) return 2.8 + shift;
  return values.reduce((a, b) => a + b, 0) / values.length + shift;
}

function isNeutral(p: Product): boolean {
  const id = colorIdsOf(p)[0];
  return !!id && NEUTRALS.includes(id);
}

function tasteScore(p: Product, taste?: TasteProfile): number {
  if (!taste || taste.events === 0) return 0;
  const clamp = (v: number) => Math.max(-3, Math.min(3, v));
  const colorId = colorIdsOf(p)[0] ?? '';
  let s = 0;
  s += clamp(p.styles.reduce((sum, st) => sum + (taste.styles[st] ?? 0), 0)) * 0.35;
  s += clamp(taste.colors[colorId] ?? 0) * 0.5;
  s += clamp(taste.types[p.type] ?? 0) * 0.4;
  s += clamp(taste.brands[p.brand] ?? 0) * 0.25;
  s += clamp(taste.tiers[p.tier] ?? 0) * 0.25;
  return s;
}

/** Punktzahl: Wie gut passt ein einzelnes Teil zur Anfrage? */
export function scoreProduct(p: Product, req: OutfitRequest, taste?: TasteProfile, slots?: Slot[]): number {
  let s = 0;
  const warmth = targetWarmth(req.temperature);
  const formality = targetFormality(req);

  if (req.styles.length) {
    const overlap = p.styles.filter((st) => req.styles.includes(st)).length;
    s += overlap > 0 ? 2 + overlap : -1.5;
  }
  if (req.occasion) s += p.occasions.includes(req.occasion) ? 2.5 : -1;

  // Alter: passende Stile leicht bevorzugen, unpassende Teile abwerten
  const age = ageProfile(req.age);
  if (age) {
    if (!req.styles.length) s += p.styles.some((st) => age.styles.includes(st)) ? 1.5 : -1;
    if (age.avoid.includes(p.type)) s -= 4;
    else if (age.rarely.includes(p.type)) s -= 1.5;
    // Jogginghose & Co. (nur sportlich/Streetwear) passen ab 50 kaum
    if (age.formalityShift >= 0.5 && p.slot === 'bottom' && p.styles.every((st) => st === 'sporty' || st === 'streetwear'))
      s -= 3;
  }

  const cap = slotCap(p.slot, slots ?? neededSlots(req), req);
  if (cap) {
    // Budget gut ausnutzen, aber nie drüber
    const ratio = p.price / cap;
    s += ratio <= 1 ? 2 * ratio : -6 * ratio;
    if (req.budget) s += p.tier === req.budget ? 0.8 : 0;
  } else if (req.budget) {
    const diff = Math.abs(TIERS.indexOf(p.tier) - TIERS.indexOf(req.budget));
    s += diff === 0 ? 3 : diff === 1 ? 0 : -4;
  } else {
    // ohne Budget: Mittelklasse leicht bevorzugen, Luxus nicht ausschließen
    s += p.tier === 'mid' || p.tier === 'premium' ? 0.5 : 0;
  }

  if (req.fabrics.length) {
    s += fabricMatch(p.fabrics, req.fabrics) ? 2.5 : -0.5;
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
    const id = colorIdsOf(p)[0];
    if (id && req.colors.includes(id)) s += 3;
  }

  // Eigene Vorlieben aus den Einstellungen
  const prefs = req.preferences;
  if (prefs) {
    const id = colorIdsOf(p)[0];
    if (id && prefs.likeColors.includes(id)) s += 1.5;
    if (id && prefs.avoidColors.includes(id)) s -= 5;
    if (avoidedTypes(prefs.notes).includes(p.type) || prefs.avoidTypes?.includes(p.type)) s -= 9;
    if (prefs.likeTypes?.includes(p.type)) s += 2.5;
    if (prefs.likeBrands?.includes(p.brand)) s += 3;
  }

  // Demo: Teile mit sauberem Produktfoto (freistellbar) deutlich bevorzugen → saubere Übersicht ohne Foto-Kärtchen
  if (p.source === 'demo' && (packshotOf(p) || (p.imageUrl && canCutout(p.imageUrl)))) s += 2.5;

  s += tasteScore(p, taste);
  return s;
}

/** Welche Teile braucht das Outfit? */
export function neededSlots(req: OutfitRequest): Slot[] {
  const t = req.temperature;
  const formality = targetFormality(req);
  const slots: Slot[] = [];
  const wantsHeadwear =
    (t !== null && t < 6) || (t !== null && t > 24) || req.styles.includes('streetwear') || req.occasion === 'sport';
  if (wantsHeadwear && formality < 4) slots.push('head');
  const needsOuter = (t !== null && t < 17) || req.rain || (t === null && formality >= 4);
  if (needsOuter) slots.push('outer');
  slots.push('top', 'bottom', 'shoes');
  const wantsAccessory =
    (t !== null && t < 5) || ['office', 'date', 'wedding', 'party', 'travel', 'interview'].includes(req.occasion ?? '');
  if (wantsAccessory) slots.push('accessory');
  // ganz ausgeschlossene Bereiche fallen weg („ohne Jacken“)
  const closed = closedSlots(req);
  return slots.filter((s) => !closed.includes(s));
}

/**
 * Hier geht es nicht ohne Jacke oder Mantel (Davin 26.12.: „nur ein Pullover, obwohl Winter ist“): bei Kälte, und bei Regen,
 * solange es nicht warm ist. Außer die Person hat Jacken ausgeschlossen.
 */
export function needsJacket(req: OutfitRequest): boolean {
  const t = req.temperature;
  return t !== null && (t < 15 || (req.rain && t < 20)) && !closedSlots(req).includes('outer');
}

/** darunter muss die Jacke wirklich warm sein */
export const WINTER = 8;
/** im Winter ausdrücklich etwas Warmes suchen: „men's winter jacket“ */
export const winterText = (text: string, { temperature }: Pick<OutfitRequest, 'temperature'>) =>
  temperature !== null && temperature < WINTER ? text.replace(/(?=(?:coat|jacket)$)/, 'winter ') : text;
/** ab hier ist eine Winterjacke zu viel */
const MILD_DAY = 15;

/**
 * Zu dünn für dieses Wetter (Prüfung am Mac 26.12.: Harrington-Jacke bei 5 °C, eine Weste bei 2 °C)? Nur nach Art und
 * Namen, ohne KI: sagt der Name nichts, bleibt das Teil.
 */
export function tooThin(type: GarmentType, name: string, req: OutfitRequest): boolean {
  if (GARMENTS[type].slot !== 'outer' || !needsJacket(req)) return false;
  if (VEST.test(name)) return true;
  return req.temperature! < WINTER && (type === 'blazer' || THIN_OUTER.test(name)) && !WARM_OUTER.test(name);
}

/** Jacke oder Mantel für das falsche Wetter: im Winter zu dünn, an milden und warmen Tagen eine Winterjacke (Davin 27.12.) */
export function wrongOuter(type: GarmentType, name: string, req: OutfitRequest): boolean {
  const t = req.temperature;
  const thick = GARMENTS[type].slot === 'outer' && t !== null && t >= MILD_DAY && THICK_OUTER.test(name) && !LIGHT_OUTER.test(name);
  return thick || tooThin(type, name, req);
}

/** Teile, die bei bestimmten Temperaturen keinen Sinn ergeben. */
export function allowedForWeather(p: Product, req: OutfitRequest): boolean {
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
  slots?: Slot[],
): Product[] {
  const cap = hardItemCap(req);
  const fitting = catalog.filter(
    (p) => p.slot === slot && fitsAudience(p, req.gender) && allowedForWeather(p, req) && (!cap || p.price <= cap),
  );
  // Was jemand ausdrücklich nicht will (z. B. "keine Röcke"), fliegt raus – solange es Alternativen gibt.
  const avoided = avoidedTypes(req.preferences?.notes ?? '');
  const wanted = fitting.filter((p) => !avoided.includes(p.type) && !isExcluded(p.type, req));
  return (wanted.length ? wanted : fitting)
    .map((p) => ({ p, s: scoreProduct(p, req, taste, slots) }))
    .sort((a, b) => b.s - a.s)
    .map((x) => x.p);
}

/** Passen zwei Teile zusammen? (Farben + Formalität) */
export function pairScore(a: Product, b: Product): number {
  let s = 0;
  const fDiff = Math.abs(formalityOf(a) - formalityOf(b));
  if (fDiff >= 3) s -= 4;
  else if (fDiff === 2) s -= 1;
  const aNeutral = isNeutral(a);
  const bNeutral = isNeutral(b);
  // Farben, die sich beißen (z. B. Rot + Grün), stark abwerten; Ton-in-Ton kaum
  if (!aNeutral && !bNeutral && a.colorHex !== b.colorHex)
    s -= colorsClash(a.colorHex, b.colorHex) ? 3 : colorsTonal(a.colorHex, b.colorHex) ? 0.5 : 1.5;
  if (a.colorHex === b.colorHex && a.slot !== 'shoes' && b.slot !== 'shoes') s -= 0.8;
  return s;
}

const SLOT_ORDER: Slot[] = ['head', 'outer', 'top', 'bottom', 'shoes', 'accessory'];

export function sortItems(items: Product[]): Product[] {
  return [...items].sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot));
}

export const STYLE_TITLES: Record<StyleId, Record<Locale, string>> = {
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
  items.forEach((p) => p.styles.forEach((s) => counts.set(s, (counts.get(s) ?? 0) + (req.styles.includes(s) ? 3 : 1))));
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'minimal';
}

export function describeOutfit(items: Product[], req: OutfitRequest, locale: Locale): { title: string; description: string } {
  const main = items.find((p) => p.slot === 'outer') ?? items.find((p) => p.slot === 'top') ?? items[0];
  const style = STYLE_TITLES[dominantStyle(items, req)][locale];
  const inWord = locale === 'de' ? 'in' : 'in';
  const title = `${style} ${inWord} ${main.colorName[locale]}`;
  const parts = items
    .filter((p) => p.slot !== 'accessory' && p.source !== 'own')
    .map((p) => {
      // Modellnamen sind lang – in der Beschreibung lieber die Art nennen ("Mantel")
      const label = GARMENTS[p.type].name[locale].split(' / ')[0];
      return `${label} (${p.colorName[locale]})`;
    });
  const total = outfitTotal(items);
  const own = items.filter((p) => p.source === 'own');
  const ownText = own.length
    ? locale === 'de'
      ? ` Mit deinem Teil: ${own.map((p) => p.name.de).join(', ')}.`
      : ` With your own: ${own.map((p) => p.name.en).join(', ')}.`
    : '';
  const priceText =
    locale === 'de'
      ? `Gesamt ca. ${Math.round(total).toLocaleString('de-DE')} €.`
      : `Total approx. €${Math.round(total).toLocaleString('en-US')}.`;
  const weather =
    req.temperature !== null
      ? locale === 'de'
        ? ` Passend für gefühlte ${req.temperature} °C${req.rain ? ' und Regen' : ''}.`
        : ` Works when it feels like ${req.temperature} °C${req.rain ? ' and rain' : ''}.`
      : '';
  const description = `${parts.join(' · ')}.${weather}${ownText} ${priceText}`;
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
  /** eigene Teile aus dem Schrank, die in jedes Outfit sollen */
  ownItems?: Product[];
}

/** Baut `count` verschiedene Outfits (Standard: 3). */
export function generateOutfits(req: OutfitRequest, opts: GenerateOptions = {}): Outfit[] {
  const count = opts.count ?? 3;
  const locale = opts.locale ?? 'de';
  const rand = seededRandom(opts.seed ?? Date.now());
  const own = (opts.ownItems ?? []).filter((p, i, all) => all.findIndex((o) => o.slot === p.slot) === i);
  const ownSlots = own.map((p) => p.slot);
  const slots = Array.from(new Set([...neededSlots(req), ...ownSlots]));
  const buySlots = slots.filter((s) => !ownSlots.includes(s));
  const used = new Map<string, number>();
  const usedTopTypes = new Map<GarmentType, number>();
  const outfits: Outfit[] = [];

  const pools = new Map<Slot, Product[]>();
  const formality = targetFormality(req);
  buySlots.forEach((slot) => {
    let all = candidatesFor(slot, req, opts.taste, opts.catalog, buySlots);
    // Pflicht-Teil (z. B. Schuhe) passt in kein Budget? Dann trotzdem das günstigste
    // nehmen – ein Outfit ohne Schuhe ist kein Outfit. Die App sagt dann klar,
    // dass es für dieses Budget kein ganzes Outfit gibt.
    if (!all.length && !OPTIONAL_SLOTS.includes(slot)) {
      all = candidatesFor(slot, { ...req, maxBudget: null }, opts.taste, opts.catalog, buySlots).sort(
        (a, b) => a.price - b.price,
      );
    }
    // Kein Hoodie zur Hochzeit: Teile, die vom Anlass zu weit weg sind, fliegen raus
    // (solange genug andere übrig bleiben).
    const fitting = all.filter((p) => Math.abs(p.formality - formality) <= 2);
    pools.set(slot, (fitting.length >= 3 ? fitting : all).slice(0, 40));
  });
  const poolRecord = Object.fromEntries(pools) as Partial<Record<Slot, Product[]>>;

  for (let i = 0; i < count; i++) {
    const chosen: Product[] = [...own];
    // Reihenfolge: zuerst das Hauptteil, dann der Rest passend dazu
    const order: Slot[] = ['top', 'bottom', 'outer', 'shoes', 'head', 'accessory'].filter((s) =>
      buySlots.includes(s as Slot),
    ) as Slot[];
    let spent = 0;
    for (const [slotIndex, slot] of order.entries()) {
      let pool = pools.get(slot) ?? [];
      if (!pool.length) continue;
      // Gesamtbudget schon beim Aussuchen einhalten: für die noch fehlenden
      // Pflicht-Teile das günstigste mögliche Teil zurücklegen.
      if (req.maxBudget) {
        const reserve = order
          .slice(slotIndex + 1)
          .filter((s) => !OPTIONAL_SLOTS.includes(s))
          .reduce((sum, s) => sum + Math.min(...(pools.get(s) ?? []).map((p) => p.price), Infinity), 0);
        const allowed = req.maxBudget - spent - (Number.isFinite(reserve) ? reserve : 0);
        const affordable = pool.filter((p) => p.price <= allowed);
        if (!affordable.length && OPTIONAL_SLOTS.includes(slot)) continue;
        if (affordable.length) pool = affordable;
      }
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
      if (best) {
        chosen.push(best);
        spent += best.price;
      }
    }
    const fitted = fitToBudget(chosen, poolRecord, req);
    fitted.items.forEach((p) => used.set(p.id, (used.get(p.id) ?? 0) + 1));
    const top = fitted.items.find((p) => p.slot === 'top');
    if (top) usedTopTypes.set(top.type, (usedTopTypes.get(top.type) ?? 0) + 1);

    const items = sortItems(fitted.items);
    if (!items.length) continue;
    const { title, description } = describeOutfit(items, req, locale);
    outfits.push({
      id: newId('outfit'),
      title,
      description,
      items,
      createdAt: Date.now(),
      request: req,
      generatedBy: 'demo',
      budget: fitted.budget,
    });
  }
  // das Budget wird nie überschritten (Davin 26.12.)
  return outfits.filter((o) => !o.budget || o.budget.ok);
}

/**
 * Alternativen für ein einzelnes Teil ("Teil tauschen"), die beste zuerst: gleiche Bewertung wie beim Erstellen (Davin
 * 25.12., Phase 8), also mit Blick auf den geplanten Stil UND auf alle anderen Teile. Was mit einem davon einen Stilbruch
 * gäbe (beißende Farben, Trainingsjacke zum Sakko …), steht nicht in der Liste. Ohne KI-Aufruf.
 */
export const alternativesFor = (product: Product, outfit: Outfit, taste?: TasteProfile, aimPrice?: number | null): Product[] =>
  ratedAlternatives(product, outfit, taste, aimPrice).map((x) => x.p);

/** wie alternativesFor, mit den Punkten: das Tausch-Fenster mischt danach nur Teile, die ähnlich gut passen (variety.ts) */
export function ratedAlternatives(
  product: Product,
  outfit: Outfit,
  taste?: TasteProfile,
  // ähnlicher Preis zuerst, damit das Outfit in seiner Preisklasse bleibt; beim Spar-Tipp zählt er nicht (null)
  aimPrice: number | null = product.id === ADD_ITEM_ID ? null : product.price || null,
): Rated[] {
  const others = outfit.items.filter((p) => p.id !== product.id);
  const req = normalizeRequest(outfit.request);
  // Beim Tauschen darf das Gesamtbudget nicht gesprengt werden
  const room = req.maxBudget ? req.maxBudget - outfitTotal(others) : Infinity;
  const fromOptions = outfit.options?.[product.slot];
  // Live-Outfits nie mit den alten Demo-Teilen auffüllen (Schuhe dort: einzeln, von der Seite – Regeln 6e/6j)
  const live = outfit.items.some((p) => p.source === 'channel3' || p.source === 'affiliate');
  const pool = fromOptions?.length ? fromOptions : live ? [] : candidatesFor(product.slot, req, taste);
  const adding = product.id === ADD_ITEM_ID;
  // Schuhe: ein Schuh, der nicht teurer ist als der jetzige, ist immer erlaubt (sonst bleibt bei knappem Budget kaum Auswahl)
  const maxPrice = product.slot === 'shoes' && !adding ? Math.max(room, product.price) : room;
  // so war das Teil geplant; ältere Outfits haben den Plan nicht gespeichert, dann ist das bisherige Teil das Vorbild
  const goal = outfit.plan?.[product.slot] ?? { type: product.type, query: adding ? '' : product.name.en };
  const wanted: Wanted = { ...goal, exactStyle: true, aimPrice };
  const breaks = styleBreaks(others, outfit.plan).length;
  const breaksWith = (p: Product) => styleBreaks([...others, p], outfit.plan).length;
  // auch beim Tauschen zählt das Wetter, für das das Outfit gebaut ist (27.12.: bei 2 °C standen Jeansjacken zur Wahl)
  const wrongWeather = (p: Product) => p.source !== 'own' && wrongOuter(p.type, `${p.name.de} ${p.name.en}`, req);
  const anyJacket = !adding && wrongWeather(product);
  const allowed = pool
    .filter((p) => p.id !== product.id && !others.some((o) => o.id === p.id) && p.price <= maxPrice)
    // nichts Ausverkauftes und kein Schuh in der Pullover-Liste (ältere Outfits haben solche Teile noch gespeichert)
    .filter((p) => !p.soldOut && inSize(p, req) !== false && (p.source === 'own' || !wrongKind(p)))
    // No-Go-Farben gelten auch beim Tauschen (Davin 21.12.), Ausgeschlossenes genauso
    .filter((p) => !hitsNoGoColor(p, req.preferences?.avoidColors) && (p.type === product.type || !isExcluded(p.type, req)))
    .filter((p) => anyJacket || !wrongWeather(p));
  const clean = allowed.filter((p) => breaksWith(p) <= breaks);
  // Verträgt sich schon das jetzige Teil nicht ganz mit dem Rest, bliebe oft gar nichts übrig: dann nichts Schlechteres als jetzt
  const now = clean.length || adding ? breaks : breaksWith(product);
  return (now > breaks ? allowed.filter((p) => breaksWith(p) <= now) : clean)
    .map((p, rank) => ({
      p,
      points: pieceScore(p, wanted, req, taste) + fitsWith(p, others, outfit.plan) - Math.min(rank, 10) * 0.1,
    }))
    .sort((a, b) => b.points - a.points)
    // Schuhe kommen aus mehreren Suchen (Sneaker, Stiefel, Loafer …) → mehr zeigen
    .slice(0, product.slot === 'shoes' ? 150 : 40);
}

/**
 * Spar-Tipp: dasselbe Teil (gleiche Art) deutlich günstiger, passend zum Rest des Outfits.
 * `usable` kann Teile ausschließen (z. B. Schuhe ohne geprüftes Paar-Foto) oder das geprüfte Foto einsetzen.
 */
export function cheaperTwin(
  product: Product,
  outfit: Outfit,
  taste?: TasteProfile,
  usable: (p: Product) => Product | null = (p) => p,
): Product | null {
  if (product.source === 'own') return null;
  for (const p of alternativesFor(product, outfit, taste, null)) {
    if (p.type !== product.type || p.price > product.price * 0.7 || product.price - p.price < 20) continue;
    const ok = usable(p);
    if (ok) return ok;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Chat ohne echte KI: einfache Schlüsselwörter verstehen
// ---------------------------------------------------------------------------

const KEYWORDS: {
  re: RegExp;
  apply: (r: OutfitRequest) => void;
  de: string;
  en: string;
}[] = [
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
    re: /günstiger|billiger|preiswert|weniger geld|weniger ausgeben|cheaper|less money/i,
    apply: (r) => {
      if (r.maxBudget) r.maxBudget = Math.max(30, Math.round((r.maxBudget * 0.7) / 10) * 10);
      else if (r.maxItemPrice) r.maxItemPrice = Math.max(10, Math.round((r.maxItemPrice * 0.7) / 5) * 5);
      else r.budget = TIERS[Math.max(0, TIERS.indexOf(r.budget ?? 'mid') - 1)];
    },
    de: 'günstiger',
    en: 'cheaper',
  },
  {
    re: /teurer|luxus|luxuriös|edler|hochwertiger|luxury|fancier|premium/i,
    apply: (r) => (r.budget = TIERS[Math.min(3, TIERS.indexOf(r.budget ?? 'mid') + 1)]),
    de: 'hochwertiger',
    en: 'more premium',
  },
  {
    re: /sportlich|sporty|gym|training/i,
    apply: (r) => (r.styles = ['sporty']),
    de: 'sportlicher',
    en: 'sportier',
  },
  {
    re: /elegant|schick|schicker|fein|classy/i,
    apply: (r) => (r.styles = ['classic', 'oldmoney']),
    de: 'eleganter',
    en: 'more elegant',
  },
  {
    re: /street|lässig|locker|casual/i,
    apply: (r) => (r.styles = ['streetwear', 'smartcasual']),
    de: 'lässiger',
    en: 'more casual',
  },
  {
    re: /minimal|schlicht|clean/i,
    apply: (r) => (r.styles = ['minimal']),
    de: 'schlichter',
    en: 'more minimal',
  },
  {
    re: /old money|quiet luxury/i,
    apply: (r) => (r.styles = ['oldmoney']),
    de: 'Old Money',
    en: 'old money',
  },
  {
    re: /alltag|everyday|jeden tag|daily/i,
    apply: (r) => (r.occasion = 'everyday'),
    de: 'für den Alltag',
    en: 'for everyday',
  },
  {
    re: /büro|arbeit|office|meeting/i,
    apply: (r) => (r.occasion = 'office'),
    de: 'fürs Büro',
    en: 'for the office',
  },
  {
    re: /date|verabredung/i,
    apply: (r) => (r.occasion = 'date'),
    de: 'fürs Date',
    en: 'for a date',
  },
  {
    re: /hochzeit|wedding/i,
    apply: (r) => (r.occasion = 'wedding'),
    de: 'für eine Hochzeit',
    en: 'for a wedding',
  },
  {
    re: /party|feiern|club/i,
    apply: (r) => (r.occasion = 'party'),
    de: 'für die Party',
    en: 'for a party',
  },
  {
    re: /vorstellungsgespräch|bewerbung|interview/i,
    apply: (r) => (r.occasion = 'interview'),
    de: 'fürs Vorstellungsgespräch',
    en: 'for an interview',
  },
  {
    re: /reise|urlaub|travel|flug/i,
    apply: (r) => (r.occasion = 'travel'),
    de: 'für die Reise',
    en: 'for travel',
  },
  {
    re: /regen|rain/i,
    apply: (r) => (r.rain = true),
    de: 'regenfest',
    en: 'rain-ready',
  },
];

export interface DemoChatResult {
  request: OutfitRequest;
  understood: string[];
}

/** Liest Wünsche aus einer Chat-Nachricht und passt die Anfrage an. */
export function applyChatMessage(base: OutfitRequest, message: string, locale: Locale): DemoChatResult {
  const req: OutfitRequest = {
    ...base,
    styles: [...base.styles],
    fabrics: [...base.fabrics],
    colors: [...(base.colors ?? [])],
  };
  const understood: string[] = [];
  const budget = parseBudget(message);
  KEYWORDS.forEach((k) => {
    // Eine genannte Summe ("300 €") geht vor "günstiger"/"Luxus"
    if (budget && (k.de === 'günstiger' || k.de === 'hochwertiger')) return;
    if (k.re.test(message)) {
      k.apply(req);
      understood.push(locale === 'de' ? k.de : k.en);
    }
  });
  const age = parseAge(message);
  if (age) {
    req.age = age;
    understood.push(locale === 'de' ? `${age} Jahre` : `${age} years`);
  }
  const size = parseSize(message);
  if (size) {
    req.size = size;
    understood.push(locale === 'de' ? `Größe ${size}` : `size ${size}`);
  }
  const temp = message.match(/(-?\d{1,2})\s*(?:°|grad\b|degrees?\b)/i);
  if (temp) {
    req.temperature = Math.max(-30, Math.min(45, parseInt(temp[1], 10)));
    understood.push(`${req.temperature} °C`);
  }
  const audience = detectAudience(message);
  if (audience) {
    req.gender = audience;
    understood.push(
      locale === 'de'
        ? audience === 'men'
          ? 'Herren-Outfit'
          : 'Damen-Outfit'
        : audience === 'men'
          ? "men's outfit"
          : "women's outfit",
    );
  }
  if (budget?.kind === 'clear') {
    req.maxBudget = null;
    req.maxItemPrice = null;
    understood.push(locale === 'de' ? 'ohne Budget-Grenze' : 'no budget limit');
  } else if (budget) {
    if (budget.perItem) req.maxItemPrice = budget.amount;
    else req.maxBudget = budget.amount;
    req.budget = null;
    const amount = budget.amount.toLocaleString(locale === 'de' ? 'de-DE' : 'en-GB');
    understood.push(
      locale === 'de'
        ? `max. ${amount} € ${budget.perItem ? 'pro Teil' : 'fürs ganze Outfit'}`
        : `max. €${amount} ${budget.perItem ? 'per piece' : 'for the whole outfit'}`,
    );
  }
  const lower = message.toLowerCase();
  colorsInText(message).forEach((id) => {
    if (!req.colors!.includes(id)) req.colors!.push(id);
    understood.push(COLORS[id].name[locale]);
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

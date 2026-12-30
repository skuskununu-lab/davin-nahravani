/**
 * Ein "Outfit-Plan" beschreibt, WAS gesucht wird (z. B. "men's camel wool
 * coat, max. 180 €") – noch ohne konkretes Produkt. Die Produkt-Quelle
 * (Demo-Katalog oder Channel3) sucht dann echte Teile dazu.
 *
 * Mit Claude schreibt die KI den Plan. Ohne Claude baut die Demo-Logik ihn.
 */
import { COLORS } from '@/data/catalog';
import { FABRICS, fabricsForSlot, type FabricId } from '@/data/fabrics';
import { GARMENTS, GARMENT_TYPES } from '@/data/garments';
import type { StyleHint } from '@/data/traits';
import { isExcluded } from '@/services/exclude';
import { slotCap } from '@/services/products/budget';
import { plainText, shopText } from '@/services/products/shopText';
import { pieceScore } from '@/services/products/styleScore';
import { colorMatch, colorsInText } from '@/services/products/userRules';
import type { Audience, GarmentType, Locale, OutfitRequest, Product, Slot, TasteProfile } from '@/services/types';

import { OCCASION_STYLES, trendPieces } from '@/data/trends';

import { STYLE_TITLES, WINTER, generateOutfits, neededSlots, needsJacket, seededRandom, tooThin } from './engine';
import { avoidedTypes } from './intent';
import { wishesIn, type Wish } from './wishes';

export interface PlanPiece {
  slot: Slot;
  type: GarmentType;
  /** Suchtext für die Produkt-Quelle */
  query: string;
  /** Höchstpreis in € für dieses Teil */
  maxPrice: number | null;
  /** Mindestpreis in €, damit das Outfit das Budget nutzt (setzt die App selbst, s. slotFloor) */
  minPrice?: number | null;
  /** sehr hohes Budget: genau in diesen Preisgrenzen suchen (setzt die App selbst) */
  exactPrice?: boolean;
  /** Wunschpreis in €: Teile nahe daran kommen zuerst, so liegt das Outfit nah am Budget (setzt die App selbst) */
  aimPrice?: number | null;
  /** ID eines eigenen Teils aus dem Schrank (dann wird nichts gesucht) */
  ownItemId?: string | null;
  /** hat die Person selbst genannt („mit Schal“): macht nie Platz für die Uhr, die sonst das Budget trägt */
  wished?: boolean;
  /** im Chat verlangt: nur ein Teil, das so ist, kommt ins Outfit (s. wishes.ts) */
  must?: Wish;
  /** Stil des ganzen Outfits (setzt die App selbst, s. OutfitPlan) */
  style?: StyleHint;
  /** der Stil kommt aus Fotos oder eigenen Worten (setzt die App selbst, s. FulfillContext) */
  exactStyle?: boolean;
}

export interface OutfitPlan {
  title: string;
  description: string;
  pieces: PlanPiece[];
  /** was der gewählte Stil mag und was nicht (Server, aus der Stil-Sammlung): zählt beim Aussuchen der Teile mit */
  style?: StyleHint;
}

const AUDIENCE_WORD: Record<Audience, Record<Locale, string>> = {
  women: { de: 'Damen', en: "women's" },
  men: { de: 'Herren', en: "men's" },
};

/** Stoff im Suchtext; „Denim“ und „Funktion“ stecken schon im Namen des Teils */
const fabricWord = (id: FabricId | undefined, lang: Locale) => {
  if (!id || id === 'denim' || id === 'technical') return '';
  const name = FABRICS[id]?.name[lang] ?? '';
  return lang === 'en' ? name.toLowerCase() : name;
};

/** Suchtext für ein Demo-Teil, z. B. "Herren Camel Kaschmir Pullover". */
export function queryFor(p: Product, audience: Audience, lang: Locale = 'de'): string {
  const color = COLORS[Object.keys(COLORS).find((id) => COLORS[id].hex === p.colorHex) ?? '']?.name[lang] ?? p.colorName[lang];
  const fabric = fabricWord(p.fabrics[0], lang);
  return [AUDIENCE_WORD[audience][lang], color, fabric, GARMENTS[p.type].name[lang].split(' / ')[0]].filter(Boolean).join(' ');
}

/** Plan ohne echte KI: die Demo-Logik stellt Outfits zusammen, daraus werden Suchaufträge. */
export function demoPlan(
  req: OutfitRequest,
  opts: {
    locale: Locale;
    taste?: TasteProfile;
    seed?: number;
    ownItems?: Product[];
    queryLanguage?: Locale;
  },
): OutfitPlan[] {
  const outfits = generateOutfits(req, {
    locale: opts.locale,
    taste: opts.taste,
    seed: opts.seed,
    ownItems: opts.ownItems,
  });
  return outfits.map((o) => {
    const buySlots = o.items.filter((p) => p.source !== 'own').map((p) => p.slot);
    return {
      title: o.title,
      description: '',
      pieces: o.items.map((p) =>
        p.source === 'own'
          ? {
              slot: p.slot,
              type: p.type,
              query: '',
              maxPrice: null,
              ownItemId: p.id,
            }
          : {
              slot: p.slot,
              type: p.type,
              query: queryFor(p, req.gender, opts.queryLanguage ?? 'de'),
              maxPrice: slotCap(p.slot, buySlots, req),
            },
      ),
    };
  });
}

/** ab hier ist eine dicke Winterjacke zu warm */
const MILD = 12;
const THICK_OUTER = /winterjacke|lammfell|puffer/i;

/**
 * Plan für die Live-Suche ohne Bezahl-KI: Für jedes Outfit wird ein Stil gewählt
 * (gewählte Stile oder passend zum Anlass) und pro Bereich ein typisches Teil aus
 * dem Stilwissen (data/trends.ts) – mit Wetter, No-Gos und Lieblingsteilen.
 * Die Produktsuche findet dann jedes Mal andere, echte Produkte dazu.
 */
export function trendPlan(
  req: OutfitRequest,
  opts: { locale: Locale; seed?: number; ownItems?: Product[]; count?: number },
): OutfitPlan[] {
  const rand = seededRandom(opts.seed ?? Date.now());
  const own = opts.ownItems ?? [];
  const ownSlots = own.map((p) => p.slot);
  const slots = neededSlots(req).filter((s) => !ownSlots.includes(s));
  const styles = req.styles.length ? req.styles : (OCCASION_STYLES[req.occasion ?? 'none'] ?? OCCASION_STYLES.none);
  const start = Math.floor(rand() * styles.length);
  const avoid = GARMENT_TYPES.filter((type) => isExcluded(type, req)).concat(avoidedTypes(req.preferences?.notes ?? ''));
  const like = req.preferences?.likeTypes ?? [];
  const t = req.temperature;
  const weatherOk = (type: GarmentType) => {
    if (type === 'beanie' || type === 'scarf') return t !== null && t < 8;
    if (type === 'shorts') return t !== null && t >= 22;
    if (type === 'sunglasses') return !req.rain;
    if (type === 'coat') return t === null || t < 17;
    if (type === 'cap' || type === 'bucket') return t === null || t >= 8;
    return true;
  };
  const wrongOuter = (type: GarmentType, text: string) =>
    tooThin(type, text, req) || (t !== null && t >= MILD && THICK_OUTER.test(text));
  const used = new Set<string>();
  const color = req.colors?.[0] ? COLORS[req.colors[0]]?.name.de : '';

  return Array.from({ length: opts.count ?? 3 }, (_, i) => {
    const style = styles[(start + i) % styles.length];
    const pieces: PlanPiece[] = own.map((p) => ({ slot: p.slot, type: p.type, query: '', maxPrice: null, ownItemId: p.id }));
    slots.forEach((slot) => {
      // erst der Stil selbst, dann zur Not ein neutraler Stil
      const options = [style, 'minimal' as const, 'smartcasual' as const]
        .map((st) =>
          trendPieces(st, req.gender, slot).filter(
            (x) =>
              GARMENTS[x.type].audiences.includes(req.gender) &&
              weatherOk(x.type) &&
              !avoid.includes(x.type) &&
              !(slot === 'outer' && wrongOuter(x.type, x.text)),
          ),
        )
        .find((list) => list.length);
      if (!options) return;
      const liked = options.filter((x) => like.includes(x.type));
      const fresh = (list: typeof options) => list.filter((x) => !used.has(x.text));
      const pool = (liked.length && rand() < 0.75 ? fresh(liked) : []).concat(fresh(options));
      const pick = (pool.length ? pool : options)[Math.floor(rand() * (pool.length || options.length))];
      used.add(pick.text);
      const extra = [slot === 'top' ? color : '', fabricWord(fabricsForSlot(req.fabrics, slot)[0], 'de')].filter(Boolean);
      pieces.push({
        slot,
        type: pick.type,
        query: [AUDIENCE_WORD[req.gender].de, pick.text, ...extra].join(' '),
        maxPrice: slotCap(slot, slots, req),
      });
    });
    return { title: `${STYLE_TITLES[style][opts.locale]} Look`, description: '', pieces };
  });
}

/**
 * Hat die KI bei Kälte oder Regen die Jacke vergessen, kommt eine dazu (Davin 26.12.), ohne weiteren KI-Aufruf.
 * Nicht, wenn die Person „ohne Jacke“ sagt (`said`) oder an einem gezeigten Outfit nur etwas ändert (`shown`).
 * Eine zu dünne Jacke der KI wird warm, in derselben Farbe, außer die Person hat selbst eine Jacke genannt.
 */
export function withJacket(plans: OutfitPlan[], request: OutfitRequest, said: string, shown: Product[] = []): OutfitPlan[] {
  if (!needsJacket(request) || avoidedTypes(said).includes('jacket')) return plans;
  const cold = request.temperature! < WINTER;
  const texts: Partial<Record<GarmentType, string>> = {
    coat: cold ? 'warm wool coat' : 'trench coat',
    jacket: cold ? 'warm padded jacket' : request.rain ? 'rain jacket' : 'bomber jacket',
  };
  const allowed = (kinds: GarmentType[]) => kinds.find((t) => !isExcluded(t, request));
  const named = wishesIn([said]).some((w) => w.slot === 'outer');
  const warmer = (p: PlanPiece): PlanPiece => {
    if (named || p.ownItemId || !tooThin(p.type, p.query, request)) return p;
    const type = allowed(p.type === 'jacket' ? ['jacket', 'coat'] : ['coat', 'jacket']);
    const colors = colorsInText(p.query).map((c) => COLORS[c].name.en.toLowerCase());
    return type ? { ...p, type, query: shopText(request.gender, [...colors, texts[type]].join(' ')) } : p;
  };
  return plans.map((plan) => {
    const pieces = plan.pieces.map(warmer);
    if (pieces.some((p) => p.slot === 'outer' || shown.some((q) => q.id === p.ownItemId))) return { ...plan, pieces };
    const formality = pieces.reduce((sum, p) => sum + GARMENTS[p.type].formality, 0) / pieces.length;
    const type = allowed(formality >= 2.5 ? ['coat', 'jacket'] : ['jacket', 'coat']);
    if (!type) return plan;
    return {
      ...plan,
      pieces: [...pieces, { slot: 'outer', type, query: shopText(request.gender, texts[type]!), maxPrice: null }],
    };
  });
}

/** höchstens so viele Teile aus dem Schrank je Outfit: es bleibt eine Shopping-Suche */
const MAX_FROM_WARDROBE = 2;
/** die KI schreibt für ein eigenes Teil nur seine Nummer („w3“), s. buildUserText */
const OWN_REF = /^\W*w(\d+)\W*$/i;

/**
 * Schalter „Meinen Kleiderschrank einbeziehen“ (Davin 25.12., Phase 7): die Nummern der KI werden zu eigenen Teilen.
 * Plant sie etwas zu kaufen, das es im Schrank schon genau so gibt, kommt das eigene Teil hinein statt noch einmal gekauft.
 * noAi = Plan ohne KI: hier wählt die App je Outfit ein passendes eigenes Teil.
 */
export function withWardrobe(plans: OutfitPlan[], wardrobe: Product[], request: OutfitRequest, noAi = false): OutfitPlan[] {
  if (!wardrobe.length) return plans;
  const points = (p: Product, piece: PlanPiece) => pieceScore(p, piece, { temperature: request.temperature });
  const already = (piece: PlanPiece) => {
    const colors = colorsInText(piece.query);
    if (!colors.length) return undefined;
    return wardrobe.find((p) => p.type === piece.type && colorMatch(p, colors) === 2 && points(p, piece) >= -0.3);
  };
  const taken = new Set<string>();
  return plans.map((plan) => {
    let left = Math.min(MAX_FROM_WARDROBE, plan.pieces.length - 1);
    const put = (piece: PlanPiece, p: Product): PlanPiece => {
      left--;
      taken.add(p.id);
      return { ...piece, slot: p.slot, type: p.type, query: '', maxPrice: null, ownItemId: p.id };
    };
    const pieces = plan.pieces.map((piece) => {
      if (piece.ownItemId) return piece;
      const ref = piece.query.match(OWN_REF);
      const own = ref ? wardrobe[Number(ref[1]) - 1] : already(piece);
      if (own && left > 0) return put(piece, own);
      if (!ref) return piece;
      // Nummer, die es nicht gibt, oder zu viele eigene Teile: dann eben kaufen
      return { ...piece, query: own ? queryFor(own, request.gender, 'en').toLowerCase() : plainText(request.gender, piece.type) };
    });
    if (!noAi || pieces.some((p) => p.ownItemId)) return { ...plan, pieces };
    const best = pieces
      .flatMap((piece) =>
        wardrobe.filter((p) => p.type === piece.type && !taken.has(p.id)).map((p) => ({ piece, p, s: points(p, piece) })),
      )
      .sort((a, b) => b.s - a.s)
      .at(0);
    return {
      ...plan,
      pieces: best && left > 0 ? pieces.map((piece) => (piece === best.piece ? put(piece, best.p) : piece)) : pieces,
    };
  });
}

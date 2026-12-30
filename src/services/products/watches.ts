/**
 * Uhren im Outfit (Davin 22.12.): nur im Luxus-Bereich, nur wenn sie wirklich zum Outfit passen, nie Pflicht.
 * Die KI entscheidet beim Planen mit (kein zusätzlicher KI-Aufruf). Die Uhr ist das eine Accessoire des Outfits
 * (statt Tasche oder Schal), dadurch höchstens eine Suche mehr.
 */
import { avoidedTypes } from '@/services/ai/intent';
import type { OutfitPlan } from '@/services/ai/plan';
import { isExcluded } from '@/services/exclude';
import type { GarmentType, OutfitRequest } from '@/services/types';

import { bigPiece, CLOTHES_MAX } from './budget';
import { shopText } from './shopText';

/** ab diesem Budget fürs ganze Outfit darf die KI von sich aus eine Uhr vorschlagen */
export const WATCH_BUDGET = 5000;
/** höchstens dieser Anteil des Budgets für die Uhr – das Outfit bleibt die Hauptsache (sehr hohe Budgets: s. bigPiece) */
const WATCH_SHARE = 0.5;

// „um 20 Uhr“ ist eine Uhrzeit, keine Uhr
const CLOCK_TIME = /\d\s*uhr\b|wie\s?viel\s+uhr/gi;
const WATCH_WISH =
  /\buhr(?:en)?\b|armbanduhr|\bwrist\s?watch|\bwatch(?:es)?\b|\b(?:rolex|omega|cartier|patek|audemars|breitling|tudor|nomos|jaeger|hublot)\b/i;

const wished = (message: string) => WATCH_WISH.test(message.replace(CLOCK_TIME, ' '));

type WatchRequest = Pick<
  OutfitRequest,
  'gender' | 'temperature' | 'maxBudget' | 'maxItemPrice' | 'budget' | 'exclude' | 'preferences'
>;

export function watchAllowed(req: WatchRequest, message = ''): boolean {
  if (wished(message)) return !avoidedTypes(message).includes('watch');
  if (isExcluded('watch', req) || avoidedTypes(req.preferences?.notes).includes('watch')) return false;
  return req.maxBudget ? req.maxBudget >= WATCH_BUDGET : req.budget === 'luxury';
}

/** Höchstpreis der Uhr (null = keine Grenze) */
export function watchCap(req: Pick<OutfitRequest, 'maxBudget'>): number | null {
  return req.maxBudget ? Math.floor(req.maxBudget * WATCH_SHARE) : null;
}

/** Mindestpreis der Uhr, damit im Luxus-Bereich keine Billig-Uhr kommt; mehr Budget heißt ab 50.000 € nicht mehr Mindestpreis */
export function watchFloor(req: Pick<OutfitRequest, 'maxBudget' | 'budget'>): number | null {
  if (req.maxBudget) return req.maxBudget >= WATCH_BUDGET ? Math.min(5000, Math.round(req.maxBudget * 0.1)) : null;
  return req.budget === 'luxury' ? 1500 : null;
}

/** Zubehör, das Uhren-Suchen mitliefern (Armband, Uhrenbox, Wanduhr …), Smartwatches, Nachbauten und umgebaute Uhren */
export const NOT_A_WATCH =
  /uhren?(?:arm)?band\b|ersatz(?:arm)?band|watch\s?(?:strap|band|box|case|roll|winder|stand)|uhren(?:box|beweger|etui|kasten|rolle|ständer|halter)|wanduhr|taschenuhr|tischuhr|standuhr|wecker|pocket\s?watch|wall\s?clock|\bclock\b|smart\s?watch|apple\s?watch|fitness|garmin|replica|replik|hommage|homage|spielzeug|umgebaut|umbau\b|after.?market|\bcustom(?:i[sz]ed|.?made)?\b|\bmodified\b|\bmodded\b|seiko\s?mod\b|iced.?out|bust.?down/i;

/** Hinweis für die KI – nur wenn eine Uhr erlaubt ist */
export function watchHint(req: WatchRequest, message = ''): string {
  if (req.maxBudget && req.maxBudget > CLOTHES_MAX) return bigPieceHint(req, message);
  if (!watchAllowed(req, message)) return '';
  const cap = watchCap(req);
  const brands =
    !cap || cap >= 50_000
      ? 'Cartier, Jaeger-LeCoultre, IWC, Omega, Rolex, Vacheron Constantin, Audemars Piguet, Patek Philippe'
      : cap >= 7_500
        ? 'Cartier, Jaeger-LeCoultre, IWC, Omega, Rolex, Grand Seiko, Breitling'
        : cap >= 2_500
          ? 'Longines, Tudor, Nomos Glashütte, TAG Heuer, Cartier, Omega'
          : 'Tissot, Hamilton, Junghans, Seiko, Citizen';
  return `Watch: garment type "watch" (accessory) is allowed for this request. For each outfit ask yourself like a stylist whether a fine wristwatch really completes it in style, metal, strap and formality (e.g. a slim dress watch on a leather strap with tailoring, a steel sports watch with a refined casual look). Only then plan it as the one accessory instead of a bag or scarf. Never because the budget is high, never by default: most outfits have none, usually at most one of the 3${
    wished(message) ? ' (the user mentions a watch – follow that wish)' : ''
  }. Search text: "men's watch" or "women's watch", then brand, metal and strap colour, matching the leather and metals of the outfit. Brands that fit this budget: ${brands}.${
    cap ? ` maxPrice for the watch: at most ${cap} €.` : ''
  }`;
}

type BigType = 'watch' | 'jewelry' | 'bag';
const BIG_KINDS: Record<BigType, { hint: string; search: string }> = {
  watch: { hint: 'a fine wristwatch (type "watch")', search: 'automatic watch' },
  jewelry: { hint: 'fine jewellery (type "jewelry")', search: 'fine gold jewellery' },
  bag: { hint: 'a luxury leather bag (type "bag")', search: 'luxury leather bag' },
};

/** was bei einem sehr hohen Budget den Rest tragen darf, ohne einen Wunsch zu brechen (beste Wahl zuerst) */
function bigTypes(req: WatchRequest, message: string): BigType[] {
  const big = bigPiece('watch', req.maxBudget);
  if (!big) return [];
  const never = [...avoidedTypes(req.preferences?.notes), ...avoidedTypes(message)];
  const allowed = {
    watch: watchAllowed(req, message),
    jewelry: !never.includes('jewelry') && !isExcluded('jewelry', req),
    bag: !never.includes('bag') && !isExcluded('bag', req) && big.aim <= 40_000,
  };
  return (Object.keys(BIG_KINDS) as BigType[]).filter((type) => allowed[type]);
}

/** Accessoires in den Worten der Person, auch zusammengesetzt („Kaschmirschal“) */
const NAMED: Partial<Record<GarmentType, RegExp>> = {
  watch: /uhr(?:en)?\b/i,
  jewelry: /schmuck|(?<!eti)kette|armb[aä]nd(?!uhr)|armreif|ohrring|\b(?:ringe?|rings)\b|necklace|bracelet|earring|jewel/i,
  bag: /tasche|rucks[aä]ck|\bbags?\b|backpack|clutch/i,
  scarf: /schals?\b|tuch\b|tücher|\bscar(?:f|ves)\b/i,
  belt: /gürtel|\bbelts?\b/i,
  sunglasses: /brille|sunglass/i,
};
const NEGATED = /\b(?:kein\w*|nie|niemals|nicht|ohne|weder|hasse|no|never|not|without|hate|dislike|don'?t)\b/i;
/** „ohne irgendwelche teuren Accessoires“, „nur Kleidung, nichts anderes“, „nur Hemd und Hose“ */
const ABOUT_ACCESSORIES =
  /acc?ess?oi?r|\b(?:nichts|nothing)\s+(?:anderes|weiter|sonst|dazu|else)|\b(?:nur|bloß|only|just)\b[^.!?\n]*(?:kleid|klamott|cloth|hose|pants|trousers|hemd|shirt|oberteil|schuh|shoe)/i;

/** Accessoires, die die Person klar ablehnt oder nennt, ohne sie klar abzulehnen (also wohl will) */
function namedAccessories(said: string): { declined: GarmentType[]; wished: GarmentType[] } {
  const parts = said.replace(CLOCK_TIME, ' ').split(/[.,;:!?\n]|\b(?:und|aber|sondern|and|but)\b/i);
  const named = (type: string, part: string) =>
    NAMED[type as GarmentType]!.test(part) || (type === 'watch' && WATCH_WISH.test(part));
  const types = (negated: boolean) =>
    Object.keys(NAMED).filter((type) => parts.some((part) => NEGATED.test(part) === negated && named(type, part)));
  return { declined: types(true) as GarmentType[], wished: types(false) as GarmentType[] };
}

/**
 * Hat die KI das teure Accessoire in allen Outfits vergessen, plant es die App selbst (sonst käme bei 50.000 € kein
 * einziges Outfit nah genug ans Budget). Nie gegen einen Wunsch: Schreibt die Person selbst etwas zu Accessoires
 * (`said`: Nachricht, Verlauf, Notizen), gilt der Plan der KI, und ein gewünschter Schal wird nie zur Uhr.
 */
export function withBigPiece(plans: OutfitPlan[], req: WatchRequest, said: string): OutfitPlan[] {
  if (!bigPiece('watch', req.maxBudget)) return plans;
  const { declined, wished } = namedAccessories(said);
  if (plans.some((plan) => plan.pieces.some((p) => bigPiece(p.type, req.maxBudget))))
    return plans.map((plan) => ({
      ...plan,
      pieces: plan.pieces.map((p) => (wished.includes(p.type) ? { ...p, wished: true } : p)),
    }));
  const type = bigTypes(req, said).find((t) => !declined.includes(t));
  if (!type || wished.length || ABOUT_ACCESSORIES.test(said)) return plans;
  const query = shopText(req.gender, BIG_KINDS[type].search);
  return plans.map((plan) => ({
    ...plan,
    pieces: [...plan.pieces.filter((p) => p.slot !== 'accessory'), { slot: 'accessory', type, query, maxPrice: null }],
  }));
}

/**
 * Sehr hohe Budgets (Davin 22.12. abends: „nah dran am Preisziel“): Kleidung allein kommt nie in die Nähe, darum trägt
 * das eine Accessoire den Rest – eine feine Uhr oder Schmuck, die wirklich zum Outfit passen.
 */
function bigPieceHint(req: WatchRequest, message: string): string {
  const big = bigPiece('watch', req.maxBudget)!;
  const kinds = bigTypes(req, message).map((type) => BIG_KINDS[type].hint);
  if (!kinds.length) return '';
  const brands =
    big.aim >= 100_000
      ? 'Patek Philippe Grand Complications, Audemars Piguet, Vacheron Constantin, A. Lange & Söhne; jewellery: Van Cleef & Arpels, Tiffany, Messika, Bulgari'
      : big.aim >= 30_000
        ? 'Patek Philippe, Audemars Piguet, Vacheron Constantin, A. Lange & Söhne; jewellery: Cartier, Van Cleef & Arpels, Messika'
        : 'Cartier, Jaeger-LeCoultre, IWC, Omega, Rolex, Vacheron Constantin; jewellery: Cartier, Tiffany, Bulgari';
  return `Accessory: clothes and shoes of one outfit cost about 8000–20000 € together, so exactly one accessory per outfit carries the rest of the budget: ${kinds.join(
    ' or ',
  )}, between ${big.min} € and ${big.max} €, ideally about ${big.aim} €. Choose it like a stylist: it must suit this outfit in style, metal, strap and formality. The 3 outfits get 3 different ones. Search text for a watch: "men's watch" or "women's watch", then brand, metal and strap colour. Brands at this price: ${brands}. Set its maxPrice to ${big.max}.`;
}

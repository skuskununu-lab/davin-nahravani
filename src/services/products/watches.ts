/**
 * Uhren im Outfit (Davin 22.12.): nur im Luxus-Bereich, nur wenn sie wirklich zum Outfit passen, nie Pflicht.
 * Die KI entscheidet beim Planen mit (kein zusätzlicher KI-Aufruf). Die Uhr ist das eine Accessoire des Outfits
 * (statt Tasche oder Schal), dadurch höchstens eine Suche mehr.
 */
import { avoidedTypes } from '@/services/ai/intent';
import type { OutfitRequest } from '@/services/types';

/** ab diesem Budget fürs ganze Outfit darf die KI von sich aus eine Uhr vorschlagen */
export const WATCH_BUDGET = 5000;
/** höchstens dieser Anteil des Budgets für die Uhr – das Outfit bleibt die Hauptsache */
const WATCH_SHARE = 0.5;

// „um 20 Uhr“ ist eine Uhrzeit, keine Uhr
const CLOCK_TIME = /\d\s*uhr\b|wie\s?viel\s+uhr/gi;
const WATCH_WISH =
  /\buhr(?:en)?\b|armbanduhr|\bwrist\s?watch|\bwatch(?:es)?\b|\b(?:rolex|omega|cartier|patek|audemars|breitling|tudor|nomos|jaeger|hublot)\b/i;

const wished = (message: string) => WATCH_WISH.test(message.replace(CLOCK_TIME, ' '));

type WatchRequest = Pick<OutfitRequest, 'maxBudget' | 'maxItemPrice' | 'budget' | 'slots' | 'preferences'>;

export function watchAllowed(req: WatchRequest, message = ''): boolean {
  if (req.slots?.length && !req.slots.includes('accessory')) return false;
  if (wished(message)) return !avoidedTypes(message).includes('watch');
  if (req.preferences?.avoidTypes?.includes('watch') || avoidedTypes(req.preferences?.notes).includes('watch')) return false;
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

/** Zubehör, das Uhren-Suchen mitliefern (Armband, Uhrenbox, Wanduhr …), Smartwatches und Nachbauten */
export const NOT_A_WATCH =
  /uhren?(?:arm)?band\b|ersatz(?:arm)?band|watch\s?(?:strap|band|box|case|roll|winder|stand)|uhren(?:box|beweger|etui|kasten|rolle|ständer|halter)|wanduhr|taschenuhr|tischuhr|standuhr|wecker|pocket\s?watch|wall\s?clock|\bclock\b|smart\s?watch|apple\s?watch|fitness|garmin|replica|replik|hommage|homage|spielzeug/i;

/** Hinweis für die KI – nur wenn eine Uhr erlaubt ist */
export function watchHint(req: WatchRequest, message = ''): string {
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
  }. Search text: "Herren"/"Damen", then "Armbanduhr", brand, metal and strap colour, matching the leather and metals of the outfit. Brands that fit this budget: ${brands}.${
    cap ? ` maxPrice for the watch: at most ${cap} €.` : ''
  }`;
}

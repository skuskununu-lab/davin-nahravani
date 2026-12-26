/**
 * Ausgeschlossene Teile (Davin 26.12.): im Formular angetippt („ohne Jacken“) oder in den Einstellungen „trage ich nie“.
 * Eine feste Regel für Plan, Suche, Tausch-Listen und Schrank. Ist im Formular ein ganzer Bereich ausgeschlossen
 * (z. B. Schuhe), kommt er im Outfit gar nicht vor. Was die Person selbst verlangt oder fest gewählt hat, geht vor.
 */
import { COLORS } from '@/data/catalog';
import { GARMENTS, GARMENT_TYPES } from '@/data/garments';
import type { OutfitPlan, PlanPiece } from '@/services/ai/plan';
import { plainText, shopText } from '@/services/products/shopText';
import { colorsInText } from '@/services/products/userRules';
import type { GarmentType, OutfitRequest, Slot } from '@/services/types';

type Rules = Pick<OutfitRequest, 'gender' | 'temperature' | 'exclude' | 'preferences'>;

/** darunter sind Shorts kein Ersatz für ausgeschlossene Hosen */
const SHORTS_FROM = 18;

const ALL_SLOTS: Slot[] = ['head', 'outer', 'top', 'bottom', 'shoes', 'accessory'];

/** Arten, die für diesen Bereich noch infrage kommen */
function allowedTypes(slot: Slot, req: Rules): GarmentType[] {
  const inForm = GARMENT_TYPES.filter(
    (t) =>
      GARMENTS[t].slot === slot &&
      GARMENTS[t].audiences.includes(req.gender) &&
      !req.exclude?.includes(t) &&
      (t !== 'shorts' || req.temperature === null || req.temperature >= SHORTS_FROM),
  );
  const never = req.preferences?.avoidTypes ?? [];
  const wanted = inForm.filter((t) => !never.includes(t));
  // „trage ich nie“ allein lässt keinen Bereich verschwinden: ohne Schuhe ist es kein Outfit
  return wanted.length ? wanted : inForm;
}

export const isExcluded = (type: GarmentType, req: Rules): boolean => {
  if (req.exclude?.includes(type)) return true;
  return !!req.preferences?.avoidTypes?.includes(type) && !allowedTypes(GARMENTS[type].slot, req).includes(type);
};

/** Bereiche, die im Outfit ganz wegfallen */
export const closedSlots = (req: Rules): Slot[] =>
  req.exclude?.length ? ALL_SLOTS.filter((slot) => !allowedTypes(slot, req).length) : [];

/** Plant die KI doch etwas Ausgeschlossenes: die nächste erlaubte Art in derselben Farbe, sonst fällt das Teil weg */
export function withoutExcluded(plans: OutfitPlan[], req: OutfitRequest): OutfitPlan[] {
  const instead = (piece: PlanPiece): PlanPiece[] => {
    if (piece.ownItemId || piece.must || !isExcluded(piece.type, req)) return [piece];
    const from = GARMENTS[piece.type];
    const far = (t: GarmentType) => Math.abs(GARMENTS[t].formality - from.formality) + Math.abs(GARMENTS[t].warmth - from.warmth);
    // eine Uhr plant nur die KI selbst (s. watches.ts), Accessoires und Mützen muss es nicht geben
    const type =
      from.slot === 'accessory' || from.slot === 'head'
        ? undefined
        : allowedTypes(from.slot, req).sort((a, b) => far(a) - far(b))[0];
    if (!type) return [];
    const color = COLORS[colorsInText(piece.query)[0]]?.name.en.toLowerCase();
    const kind = plainText(req.gender, type);
    return [{ ...piece, type, query: color ? shopText(req.gender, `${color} ${kind.replace(/^\S+\s/, '')}`) : kind }];
  };
  return plans.map((plan) => ({ ...plan, pieces: plan.pieces.flatMap(instead) }));
}

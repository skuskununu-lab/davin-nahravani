/**
 * Eigene Teile aus dem Schrank für beide Modi (Davin 25.12., Phase 7): nur aus dem Schrank (closet.ts) und
 * Shopping mit dem Schalter „Meinen Kleiderschrank einbeziehen“ (plan.ts). Kostenlos, ohne KI.
 */
import type { TraitId } from '@/data/traits';
import { allowedForWeather, scoreProduct } from '@/services/ai/engine';
import { fitsAudience } from '@/services/ai/intent';
import { isExcluded } from '@/services/exclude';
import { hitsNoGoColor } from '@/services/products/userRules';
import type { Fit, OutfitRequest, Product, TasteProfile, WardrobeItem } from '@/services/types';

/** so viele eigene Teile bekommt die KI höchstens zu sehen (die passendsten), das hält den Text kurz */
const MAX_FOR_AI = 40;

const CUT: Record<Fit, TraitId[]> = {
  slim: ['slim'],
  regular: [],
  relaxed: ['oversized'],
  oversized: ['oversized'],
  cropped: ['cropped'],
};

type OwnPiece = Pick<WardrobeItem, 'seen' | 'look'> & { fit?: Fit };

/** Was der Scan gesehen hat und die Passform zählen beim Kombinieren wie die Merkmale eines Shop-Teils */
export const ownTraits = ({ seen, fit }: OwnPiece): TraitId[] => [...(seen ?? []), ...((fit && CUT[fit]) || [])];

/** … und so liest es die KI, wenn sie Outfits mit eigenen Teilen plant („Gorpcore, striped, cargo“) */
export const scanWords = ({ look, seen }: OwnPiece): string => [look, ...(seen ?? [])].filter(Boolean).join(', ');

/** eigenes Teil verstößt gegen eine feste Vorgabe (No-Go-Farbe, ausgeschlossen, „trage ich nie“) */
export function isNoGo(p: Product, req: OutfitRequest): boolean {
  // für fest gewählte eigene Teile gilt die No-Go-Farbe nicht, hier wählt aber die App
  return isExcluded(p.type, req) || hitsNoGoColor({ ...p, source: 'demo' }, req.preferences?.avoidColors);
}

/** Eigene Teile, die für diese Shopping-Suche infrage kommen: passend zu Wetter und Vorgaben, die besten zuerst */
export function wardrobeFor(req: OutfitRequest, wardrobe: WardrobeItem[], taste?: TasteProfile): WardrobeItem[] {
  if (!req.useWardrobe) return [];
  return wardrobe
    .filter((p) => !req.ownItemIds?.includes(p.id))
    .filter((p) => fitsAudience(p, req.gender) && allowedForWeather(p, req) && !isNoGo(p, req))
    .map((p) => ({ p, s: scoreProduct(p, req, taste) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, MAX_FOR_AI)
    .map(({ p }) => p);
}

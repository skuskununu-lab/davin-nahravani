/**
 * Ein "Outfit-Plan" beschreibt, WAS gesucht wird (z. B. "Herren Wollmantel
 * camel, max. 180 €") – noch ohne konkretes Produkt. Die Produkt-Quelle
 * (Demo-Katalog oder Channel3) sucht dann echte Teile dazu.
 *
 * Mit Claude schreibt die KI den Plan. Ohne Claude baut die Demo-Logik ihn.
 */
import { COLORS } from '@/data/catalog';
import { GARMENTS } from '@/data/garments';
import { slotCap } from '@/services/products/budget';
import type { Audience, GarmentType, Locale, OutfitRequest, Product, Slot, TasteProfile } from '@/services/types';

import { generateOutfits } from './engine';

export interface PlanPiece {
  slot: Slot;
  type: GarmentType;
  /** Suchtext für die Produkt-Quelle */
  query: string;
  /** Höchstpreis in € für dieses Teil */
  maxPrice: number | null;
  /** ID eines eigenen Teils aus dem Schrank (dann wird nichts gesucht) */
  ownItemId?: string | null;
}

export interface OutfitPlan {
  title: string;
  description: string;
  pieces: PlanPiece[];
}

const AUDIENCE_WORD: Record<Audience, Record<Locale, string>> = {
  women: { de: 'Damen', en: "women's" },
  men: { de: 'Herren', en: "men's" },
};

const FABRIC_WORD: Record<string, Record<Locale, string>> = {
  cotton: { de: 'Baumwolle', en: 'cotton' },
  linen: { de: 'Leinen', en: 'linen' },
  wool: { de: 'Wolle', en: 'wool' },
  cashmere: { de: 'Kaschmir', en: 'cashmere' },
  silk: { de: 'Seide', en: 'silk' },
  denim: { de: '', en: '' },
  leather: { de: 'Leder', en: 'leather' },
  technical: { de: '', en: '' },
  suede: { de: 'Wildleder', en: 'suede' },
};

/** Suchtext für ein Demo-Teil, z. B. "Herren Camel Kaschmir Pullover". */
export function queryFor(p: Product, audience: Audience, lang: Locale = 'de'): string {
  const color = COLORS[Object.keys(COLORS).find((id) => COLORS[id].hex === p.colorHex) ?? '']?.name[lang] ?? p.colorName[lang];
  const fabric = p.fabrics[0] ? (FABRIC_WORD[p.fabrics[0]]?.[lang] ?? '') : '';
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

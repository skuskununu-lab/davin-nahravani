/**
 * Merkmale, die der Shop-Katalog zu einem Teil selbst angibt (Davin 25.12., Phase 3): Schnitt, Muster, Material,
 * sportlich. Sie kommen mit jeder Suche mit und wurden bisher nicht gelesen. Kostenlos, nichts wird geraten: was der
 * Katalog nicht angibt, bleibt offen.
 */
import type { TraitId } from '@/data/traits';
import type { Slot } from '@/services/types';

/** „structured_attributes“ aus der Channel3-Suche, z. B. { pattern: ['Striped'], 'top-fit': ['Oversized'] } */
export type ShopAttributes = Record<string, string[] | null | undefined>;

const PATTERNS: [RegExp, TraitId][] = [
  [/^Striped$/, 'striped'],
  [/^(?:Plaid|Checkered|Dog's tooth)$/, 'checked'],
  [/^Floral$/, 'floral'],
  [/^Animal$/, 'animal'],
  [/^Camouflage$/, 'camo'],
  [/^(?:Geometric|Abstract|Dots|Paisley|Tie-dye|Ethnic|Color-block|Chevron|Chinoiserie|Rainbow)$/, 'print'],
  [/^(?:Graphic|Text|Characters)$/, 'graphic'],
  [/^Herringbone$/, 'tweed'],
];
const FABRICS: Record<string, TraitId> = {
  Suede: 'suede',
  Leather: 'leather',
  'Faux leather': 'leather',
  Linen: 'linen',
  Velvet: 'velvet',
  Satin: 'satin',
  Silk: 'satin',
  Lace: 'lace',
  Denim: 'denim',
  Corduroy: 'corduroy',
  Fur: 'fur',
  'Faux fur': 'fur',
  Fleece: 'sporty',
};
const SPORT =
  /^(?:Training|Running|Tennis|Hiking|Football|Soccer|Basketball|Handball|Volleyball|Track & field|Skiing|Padel|Yoga|Climbing|Golf|Rugby)$/;

/**
 * told = Merkmale aus dem Namen: Sie gehen vor, wenn der Katalog beim Schnitt etwas anderes sagt.
 * Bei Schuhen beschreiben Muster und Material oft nur Sohle oder Futter, dort zählen nur Biker, Western und Schnallen.
 */
export function shopTraits(shop: ShopAttributes | null | undefined, category: string[], slot: Slot, told: TraitId[]): TraitId[] {
  const has = (key: string, ...values: string[]) => values.some((v) => shop?.[key]?.includes(v));
  const out: (TraitId | false)[] = [
    category.some((c) => c.startsWith('motorcycle-jackets')) && 'biker',
    has('boot-style', 'Biker') && 'biker',
    has('boot-style', 'Cowboy') && 'western',
  ];
  if (slot === 'shoes' || slot === 'accessory') return out.filter((t) => t !== false);

  const patterns = shop?.pattern ?? [];
  if (!patterns.includes('Solid')) out.push(...PATTERNS.filter(([re]) => patterns.some((p) => re.test(p))).map(([, t]) => t));
  // nur die ersten beiden: dahinter stehen Futter und Beimischungen
  out.push(...(shop?.fabric ?? []).slice(0, 2).map((f) => FABRICS[f] ?? false));
  const wide = has('top-fit', 'Oversized', 'Loose', 'Boxy') || has('fit', 'Wide', 'Loose', 'Oversized');
  const slim = has('top-fit', 'Slim', 'Fitted') || has('fit', 'Slim', 'Skinny leg', 'Skinny');
  if (wide !== slim && !told.includes('oversized') && !told.includes('slim')) out.push(wide ? 'oversized' : 'slim');
  out.push(
    (has('outerwear-length-type', 'Cropped') || has('top-length-type', 'Crop top')) && 'cropped',
    has('front-style', 'Single pleat', 'Double pleat') && 'pleated',
    has('knit-pattern', 'Cable') && 'cable',
    has('distressing-style', 'Ripped', 'Knee distressed', 'All-over distressed', 'Destroyed') && 'ripped',
    (shop?.activity?.some((a) => SPORT.test(a)) || category.some((c) => /^(?:track|training|jogg|activewear)/.test(c))) &&
      'sporty',
  );
  return [...new Set(out.filter((t) => t !== false))];
}

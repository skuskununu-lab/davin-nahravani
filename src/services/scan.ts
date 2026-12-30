/**
 * Kleidungs-Scan (Davin 26.12., Phase 4): Ist das Foto brauchbar, welche Farbe hat das Teil, und was davon kommt in den
 * Schrank? Messen und Rechnen laufen auf dem Gerät; die KI schaut sich jedes Teil genau einmal an (/api/wardrobe-detect).
 */
import { COLORS } from '@/data/catalog';
import { barColor, metalOf, type BarColor } from '@/data/colorBar';
import { nearestColorId, oklch, pieceColors } from '@/data/colorId';
import type { FabricId } from '@/data/fabrics';
import { GARMENTS } from '@/data/garments';
import type { TraitId } from '@/data/traits';
import type { GarmentType, OccasionId, Product, StyleId } from '@/services/types';

/** warum ein Foto nicht taugt; one_piece = Kleid oder Overall (kann der Schrank noch nicht), none = kein Kleidungsstück */
export const PHOTO_PROBLEMS = ['dark', 'blurry', 'cut_off', 'shadow', 'covered', 'several', 'one_piece', 'none'] as const;
export type PhotoProblem = (typeof PHOTO_PROBLEMS)[number];

/** auf dem Gerät gemessen (public/freisteller/messen.js) */
export interface PhotoCheck {
  /** Helligkeit der hellen Stellen, 0 … 255 */
  light: number;
  /** Unschärfe, 0 … 1 */
  blur: number;
}
/** Farbe des freigestellten Teils und ihr Anteil an der Fläche */
export interface Shade {
  hex: string;
  share: number;
}

/**
 * Grenzen an 48 echten Handy-Fotos gemessen (hell 119 bis 247, Unschärfe höchstens 0,41). Künstlich auf ein Zehntel des
 * Lichts abgedunkelt: 41 bis 86, deutlich verschwommen: ab 0,60.
 */
const MIN_LIGHT = 80;
const MAX_BLUR = 0.6;

export function measuredProblem({ light, blur }: PhotoCheck): PhotoProblem | null {
  if (light < MIN_LIGHT) return 'dark';
  return blur > MAX_BLUR ? 'blurry' : null;
}

/** Das hat die KI auf dem Foto gesehen (s. detect-garment.server.ts) */
export interface GarmentScan {
  photo: 'ok' | PhotoProblem;
  type: GarmentType;
  color: string;
  moreColors: string[];
  /** glänzt wie Silber, Gold oder Bronze */
  metallic: boolean;
  pattern: string;
  logo: 'none' | 'small' | 'large';
  /** sicher zu erkennen … */
  fabrics: FabricId[];
  /** … und nur wahrscheinlich: das bestätigt die Person selbst */
  maybeFabrics: FabricId[];
  details: string[];
  length: 'cropped' | 'regular' | 'long';
  styles: StyleId[];
  /** Stil in eigenen Worten der KI („Dark Academia“), oft leer */
  look: string;
  /** 1 = sportlich … 5 = festlich */
  formality: number;
  occasions: OccasionId[];
  seasons: ('spring' | 'summer' | 'autumn' | 'winter')[];
  nameDe: string;
  nameEn: string;
}

/** Diese Muster und Einzelheiten kann der Scan erkennen; sie zählen beim Kombinieren wie bei einem Shop-Teil */
export const SCAN_PATTERNS = ['striped', 'checked', 'floral', 'animal', 'camo', 'print', 'graphic'] as const satisfies TraitId[];
export const SCAN_DETAILS = [
  ...(['quilted', 'ruffled', 'corset', 'cable', 'studded', 'biker', 'western', 'embroidered', 'buckled', 'fringe'] as const),
  ...(['ripped', 'washed', 'flared', 'cargo', 'drawstring', 'sporty', 'pleated', 'tailored', 'platform', 'chunky'] as const),
] satisfies TraitId[];

/** Muster, großes Logo und Einzelheiten als Merkmale, wie sie auch die Shop-Teile haben (data/traits.ts) */
export function scanTraits(scan: GarmentScan): TraitId[] {
  return [
    ...SCAN_PATTERNS.filter((p) => p === scan.pattern),
    ...(scan.logo === 'large' ? (['logo'] as const) : []),
    ...(scan.metallic ? (['shiny'] as const) : []),
    ...SCAN_DETAILS.filter((d) => scan.details.includes(d)),
  ];
}

/** Farbe in der Farbleiste und der genaue Ton vom Foto */
export interface PieceColor {
  key: string;
  hex: string;
}

/**
 * Dunkelblau hält die KI auf Fotos leicht für Schwarz (Test mit 15 Fotos, 26.12.). An 20 schwarzen und dunkelgrauen Teilen
 * war die gemessene Buntheit höchstens 0,018, an dunkelblauen mindestens 0,024.
 */
function isNavy(seen: Shade[]): boolean {
  const main = seen[0]?.share >= 0.5 ? oklch(seen[0].hex) : null;
  return !!main && main.l < 0.4 && main.c >= 0.022 && main.h >= 245 && main.h <= 290;
}

/**
 * Hauptfarbe: Wie sie heißt, sagt die KI (sie sieht auch, dass eine Lampe Weiß gelblich macht), den genauen Ton die
 * Messung am Teil. Ohne KI entscheidet die Messung allein. Passt der gemessene Ton nicht zum Namen, gilt der Ton der Leiste.
 */
export function scanColor(seen: Shade[], scan?: Pick<GarmentScan, 'color' | 'metallic'> | null): PieceColor | null {
  const named = scan && COLORS[scan.color] ? scan.color : pieceColors(seen, []).ids[0];
  const id = named === 'black' && isNavy(seen) ? 'navy' : named;
  if (!id) return null;
  const bar = (scan?.metallic && metalOf(id)) || barColor(id)!;
  return { key: bar.key, hex: seen.find((s) => nearestColorId(s.hex) === bar.id)?.hex ?? bar.hex };
}

/** weitere Farben, die deutlich zu sehen sind (Streifen, Ärmel, großer Aufdruck) */
export function moreColors(seen: Shade[], main: BarColor | undefined, scan?: Pick<GarmentScan, 'moreColors'> | null): string[] {
  const ids = scan ? scan.moreColors.filter((id) => COLORS[id]) : pieceColors(seen, []).ids.slice(1);
  return [...new Set(ids)].filter((id) => id !== main?.id).slice(0, 3);
}

const KIND_OF_PIECE =
  /jacket|coat|parka|blazer|shirt|\btee\b|\btops?\b|blouse|sweater|knit|hoodie|jogger|trouser|pants|jeans|denim|shorts|skirt|dress|shoe|sneaker|boot|loafer|heels|\bbag|\bbasic|\bcasual$|everyday/i;
/** Stil in Worten; „casual biker jacket“ nennt nur die Art des Teils und ist keiner */
export const styleWords = (look: string): string => (KIND_OF_PIECE.test(look) ? '' : look.trim());

/** Passform gibt es nur bei Kleidung, nicht bei Schuhen, Mützen und Taschen */
export const hasFit = (type: GarmentType): boolean => ['top', 'bottom', 'outer'].includes(GARMENTS[type].slot);

/** „Wofür trägst du es?“ fragt niemand mehr: es folgt daraus, wie schick das Teil ist, wenn die KI nichts dazu sagt */
export function usualOccasions(formality: number): OccasionId[] {
  if (formality <= 1) return ['everyday', 'sport', 'travel'];
  if (formality === 2) return ['everyday', 'travel'];
  if (formality === 3) return ['everyday', 'office', 'date', 'travel'];
  return ['office', 'date', 'party', 'wedding', 'interview'];
}

/** nur Sommer → leichter, nur Winter → wärmer als üblich für diese Art (für Outfits passend zum Wetter) */
export function scanWarmth(type: GarmentType, seasons: GarmentScan['seasons'] = []): Product['warmth'] {
  const summer = seasons.includes('summer');
  const winter = seasons.includes('winter');
  const shift = summer === winter ? 0 : summer ? -1 : 1;
  return Math.min(5, Math.max(1, GARMENTS[type].warmth + shift)) as Product['warmth'];
}

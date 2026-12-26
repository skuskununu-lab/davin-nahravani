/**
 * Gruppen für „Welche Teile möchtest du ausschließen?“ (Davin 26.12.): so grob, wie man über seine Kleidung spricht,
 * passend zu Damen und Herren. Kleider fehlen, bis die App welche vorschlagen kann.
 */
import type { Audience, GarmentType, Slot } from '@/services/types';

import { GARMENTS, GARMENT_TYPES } from './garments';

export type PieceGroupId =
  'jackets' | 'sweaters' | 'tshirts' | 'shirts' | 'trousers' | 'shorts' | 'skirts' | 'shoes' | 'hats' | 'accessories';

const typesOf = (slot: Slot) => GARMENT_TYPES.filter((t) => GARMENTS[t].slot === slot);

/** types: was damit ausgeschlossen ist; art: die Zeichnung auf der Kachel */
const GROUPS: { id: PieceGroupId; types: GarmentType[]; art: GarmentType }[] = [
  { id: 'jackets', types: typesOf('outer'), art: 'jacket' },
  { id: 'sweaters', types: ['sweater', 'hoodie'], art: 'sweater' },
  { id: 'tshirts', types: ['tshirt'], art: 'tshirt' },
  { id: 'shirts', types: ['shirt'], art: 'shirt' },
  { id: 'trousers', types: ['trousers', 'jeans'], art: 'trousers' },
  { id: 'shorts', types: ['shorts'], art: 'shorts' },
  { id: 'skirts', types: ['skirt'], art: 'skirt' },
  { id: 'shoes', types: typesOf('shoes'), art: 'sneakers' },
  { id: 'hats', types: typesOf('head'), art: 'cap' },
  { id: 'accessories', types: typesOf('accessory'), art: 'bag' },
];

/** die Gruppen, die es für Damen oder Herren gibt */
export const pieceGroups = (gender: Audience) =>
  GROUPS.filter((g) => g.types.some((t) => GARMENTS[t].audiences.includes(gender))).map((g) => ({
    ...g,
    label: `exclude.${g.id === 'shirts' && gender === 'women' ? 'blouses' : g.id}`,
  }));

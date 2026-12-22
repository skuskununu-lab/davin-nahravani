/** Alle Kleidungs-Arten mit Körperbereich und Namen (für Schrank, Suche und Beschreibungen). */
import type { Audience, GarmentType, Localized, Slot } from '@/services/types';

export interface GarmentInfo {
  slot: Slot;
  name: Localized;
  /** für wen es diese Art gibt */
  audiences: Audience[];
  /** 1 = sehr leicht, 5 = sehr warm */
  warmth: 1 | 2 | 3 | 4 | 5;
  /** 1 = sehr lässig, 5 = sehr formell */
  formality: 1 | 2 | 3 | 4 | 5;
}

export const GARMENTS: Record<GarmentType, GarmentInfo> = {
  cap: {
    slot: 'head',
    name: { de: 'Cap', en: 'Cap' },
    audiences: ['women', 'men'],
    warmth: 1,
    formality: 1,
  },
  beanie: {
    slot: 'head',
    name: { de: 'Mütze', en: 'Beanie' },
    audiences: ['women', 'men'],
    warmth: 4,
    formality: 2,
  },
  bucket: {
    slot: 'head',
    name: { de: 'Bucket Hat', en: 'Bucket hat' },
    audiences: ['women', 'men'],
    warmth: 1,
    formality: 1,
  },
  coat: {
    slot: 'outer',
    name: { de: 'Mantel', en: 'Coat' },
    audiences: ['women', 'men'],
    warmth: 5,
    formality: 4,
  },
  jacket: {
    slot: 'outer',
    name: { de: 'Jacke', en: 'Jacket' },
    audiences: ['women', 'men'],
    warmth: 3,
    formality: 2,
  },
  blazer: {
    slot: 'outer',
    name: { de: 'Blazer', en: 'Blazer' },
    audiences: ['women', 'men'],
    warmth: 2,
    formality: 4,
  },
  tshirt: {
    slot: 'top',
    name: { de: 'T-Shirt', en: 'T-shirt' },
    audiences: ['women', 'men'],
    warmth: 1,
    formality: 2,
  },
  shirt: {
    slot: 'top',
    name: { de: 'Hemd / Bluse', en: 'Shirt / blouse' },
    audiences: ['women', 'men'],
    warmth: 2,
    formality: 4,
  },
  sweater: {
    slot: 'top',
    name: { de: 'Pullover', en: 'Sweater' },
    audiences: ['women', 'men'],
    warmth: 3,
    formality: 3,
  },
  hoodie: {
    slot: 'top',
    name: { de: 'Hoodie', en: 'Hoodie' },
    audiences: ['women', 'men'],
    warmth: 3,
    formality: 1,
  },
  trousers: {
    slot: 'bottom',
    name: { de: 'Hose', en: 'Trousers' },
    audiences: ['women', 'men'],
    warmth: 2,
    formality: 4,
  },
  jeans: {
    slot: 'bottom',
    name: { de: 'Jeans', en: 'Jeans' },
    audiences: ['women', 'men'],
    warmth: 3,
    formality: 2,
  },
  shorts: {
    slot: 'bottom',
    name: { de: 'Shorts', en: 'Shorts' },
    audiences: ['women', 'men'],
    warmth: 1,
    formality: 1,
  },
  skirt: {
    slot: 'bottom',
    name: { de: 'Rock', en: 'Skirt' },
    audiences: ['women'],
    warmth: 2,
    formality: 3,
  },
  sneakers: {
    slot: 'shoes',
    name: { de: 'Sneaker', en: 'Sneakers' },
    audiences: ['women', 'men'],
    warmth: 2,
    formality: 2,
  },
  boots: {
    slot: 'shoes',
    name: { de: 'Stiefel', en: 'Boots' },
    audiences: ['women', 'men'],
    warmth: 4,
    formality: 3,
  },
  loafers: {
    slot: 'shoes',
    name: { de: 'Loafer', en: 'Loafers' },
    audiences: ['women', 'men'],
    warmth: 2,
    formality: 4,
  },
  heels: {
    slot: 'shoes',
    name: { de: 'Pumps', en: 'Heels' },
    audiences: ['women'],
    warmth: 1,
    formality: 5,
  },
  bag: {
    slot: 'accessory',
    name: { de: 'Tasche', en: 'Bag' },
    audiences: ['women', 'men'],
    warmth: 1,
    formality: 3,
  },
  scarf: {
    slot: 'accessory',
    name: { de: 'Schal', en: 'Scarf' },
    audiences: ['women', 'men'],
    warmth: 4,
    formality: 3,
  },
  watch: {
    slot: 'accessory',
    name: { de: 'Uhr', en: 'Watch' },
    audiences: ['women', 'men'],
    warmth: 1,
    formality: 4,
  },
  belt: {
    slot: 'accessory',
    name: { de: 'Gürtel', en: 'Belt' },
    audiences: ['women', 'men'],
    warmth: 1,
    formality: 3,
  },
  sunglasses: {
    slot: 'accessory',
    name: { de: 'Sonnenbrille', en: 'Sunglasses' },
    audiences: ['women', 'men'],
    warmth: 1,
    formality: 3,
  },
  jewelry: {
    slot: 'accessory',
    name: { de: 'Schmuck', en: 'Jewellery' },
    audiences: ['women', 'men'],
    warmth: 1,
    formality: 3,
  },
};

export const GARMENT_TYPES = Object.keys(GARMENTS) as GarmentType[];

export function garmentsFor(audience: Audience): GarmentType[] {
  return GARMENT_TYPES.filter((t) => GARMENTS[t].audiences.includes(audience));
}

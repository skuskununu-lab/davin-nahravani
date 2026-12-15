/**
 * Ideen-Feed auf der Startseite.
 * Jede Idee kann man an die KI schicken ("So etwas will ich").
 * `sponsored` zeigt, wie später bezahlte Platzierungen von Marken aussehen
 * (immer klar als "Anzeige" markiert).
 */
import type { Gender, GarmentType, Localized, OccasionId, StyleId } from '@/services/types';

import { MOOD_PHOTOS } from './photos';

export interface Inspiration {
  id: string;
  title: Localized;
  subtitle: Localized;
  gender: Gender;
  styles: StyleId[];
  occasion: OccasionId;
  /** Mini-Flat-Lay: Teile von oben nach unten */
  pieces: { type: GarmentType; color: string }[];
  background: string;
  /** Stimmungsfoto (frei nutzbar, Unsplash) */
  photo: string;
  sponsored?: { brand: string };
}

export const INSPIRATIONS: Inspiration[] = [
  {
    id: 'insp-quiet-luxury',
    photo: MOOD_PHOTOS.quietLuxury,
    title: { de: 'Quiet Luxury', en: 'Quiet luxury' },
    subtitle: { de: 'Kaschmir, Camel, Loafer', en: 'Cashmere, camel, loafers' },
    gender: 'women',
    styles: ['oldmoney', 'minimal'],
    occasion: 'everyday',
    pieces: [
      { type: 'sweater', color: '#C29B6C' },
      { type: 'trousers', color: '#EAE0CC' },
      { type: 'loafers', color: '#6E4B36' },
    ],
    background: '#F1E8D8',
  },
  {
    id: 'insp-city-street',
    photo: MOOD_PHOTOS.cityStreet,
    title: { de: 'City Streetwear', en: 'City streetwear' },
    subtitle: {
      de: 'Hoodie, Cap, weiße Sneaker',
      en: 'Hoodie, cap, white sneakers',
    },
    gender: 'men',
    styles: ['streetwear'],
    occasion: 'everyday',
    pieces: [
      { type: 'cap', color: '#1F1E22' },
      { type: 'hoodie', color: '#9A9893' },
      { type: 'jeans', color: '#4C6C92' },
      { type: 'sneakers', color: '#F7F5F0' },
    ],
    background: '#E4E7EC',
  },
  {
    id: 'insp-sponsored',
    photo: MOOD_PHOTOS.autumn,
    title: { de: 'Herbst-Kollektion', en: 'Autumn collection' },
    subtitle: {
      de: 'Beispiel für eine Marken-Platzierung',
      en: 'Example of a brand placement',
    },
    gender: 'unisex',
    styles: ['classic'],
    occasion: 'everyday',
    pieces: [
      { type: 'coat', color: '#C29B6C' },
      { type: 'trousers', color: '#3C3C40' },
      { type: 'boots', color: '#6E4B36' },
    ],
    background: '#EFE3D3',
    sponsored: { brand: 'Haus Ellery' },
  },
  {
    id: 'insp-date-night',
    photo: MOOD_PHOTOS.dateNight,
    title: { de: 'Date Night', en: 'Date night' },
    subtitle: {
      de: 'Seidenbluse, Midirock, Pumps',
      en: 'Silk blouse, midi skirt, heels',
    },
    gender: 'women',
    styles: ['classic', 'avantgarde'],
    occasion: 'date',
    pieces: [
      { type: 'shirt', color: '#F7F5F0' },
      { type: 'skirt', color: '#6E2233' },
      { type: 'heels', color: '#1F1E22' },
    ],
    background: '#F4DCDD',
  },
  {
    id: 'insp-office-sharp',
    photo: MOOD_PHOTOS.officeSharp,
    title: { de: 'Büro, aber entspannt', en: 'Relaxed office' },
    subtitle: { de: 'Blazer, Hemd, Stoffhose', en: 'Blazer, shirt, trousers' },
    gender: 'men',
    styles: ['smartcasual', 'classic'],
    occasion: 'office',
    pieces: [
      { type: 'blazer', color: '#24324D' },
      { type: 'shirt', color: '#A8C4E0' },
      { type: 'trousers', color: '#9A9893' },
      { type: 'loafers', color: '#6E4B36' },
    ],
    background: '#DDE4EE',
  },
  {
    id: 'insp-summer-linen',
    photo: MOOD_PHOTOS.summerLinen,
    title: { de: 'Sommer in Leinen', en: 'Summer linen' },
    subtitle: { de: 'Hell, luftig, Bucket Hat', en: 'Light, airy, bucket hat' },
    gender: 'unisex',
    styles: ['boho', 'minimal'],
    occasion: 'travel',
    pieces: [
      { type: 'bucket', color: '#EAE0CC' },
      { type: 'tshirt', color: '#F7F5F0' },
      { type: 'trousers', color: '#A9B79C' },
      { type: 'sneakers', color: '#EAE0CC' },
    ],
    background: '#E7EDE1',
  },
  {
    id: 'insp-winter-cozy',
    photo: MOOD_PHOTOS.winterCozy,
    title: { de: 'Winter, warm & schick', en: 'Cozy winter' },
    subtitle: {
      de: 'Wollmantel, Mütze, Boots',
      en: 'Wool coat, beanie, boots',
    },
    gender: 'unisex',
    styles: ['minimal', 'oldmoney'],
    occasion: 'everyday',
    pieces: [
      { type: 'beanie', color: '#6E2233' },
      { type: 'coat', color: '#3C3C40' },
      { type: 'jeans', color: '#1F1E22' },
      { type: 'boots', color: '#1F1E22' },
    ],
    background: '#E5E1DD',
  },
];

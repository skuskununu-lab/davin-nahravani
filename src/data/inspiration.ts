/**
 * Ideen-Feed auf der Startseite.
 * Jede Idee kann man an die KI schicken ("So etwas will ich").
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
  /** echtes Foto (frei nutzbar, Unsplash) */
  photo: string;
  /** welcher Teil der Höhe im breiten Bild oben auf der Startseite zu sehen ist (0 % = ganz oben) */
  focus?: `${number}%`;
}

export const INSPIRATIONS: Inspiration[] = [
  {
    id: 'insp-camel-coat',
    photo: MOOD_PHOTOS.camelCoat,
    focus: '5%',
    title: { de: 'Camel und Weiß', en: 'Camel and white' },
    subtitle: { de: 'Langer Camel-Mantel, Rollkragen, weiße Jeans', en: 'Long camel coat, roll neck, white jeans' },
    gender: 'women',
    styles: ['oldmoney', 'minimal'],
    occasion: 'everyday',
    pieces: [
      { type: 'coat', color: '#C29B6C' },
      { type: 'sweater', color: '#EAE0CC' },
      { type: 'jeans', color: '#F7F5F0' },
      { type: 'heels', color: '#C29B6C' },
    ],
    background: '#E9E2D8',
  },
  {
    id: 'insp-paris-suit',
    photo: MOOD_PHOTOS.parisSuit,
    focus: '5%',
    title: { de: 'Paris im Anzug', en: 'Paris in a suit' },
    subtitle: { de: 'Taillierter schwarzer Blazer, gerade Hose, Pumps', en: 'Fitted black blazer, straight trousers, pumps' },
    gender: 'women',
    styles: ['classic', 'minimal'],
    occasion: 'office',
    pieces: [
      { type: 'blazer', color: '#1F1E22' },
      { type: 'trousers', color: '#1F1E22' },
      { type: 'heels', color: '#1F1E22' },
    ],
    background: '#C9CBCC',
  },
  {
    id: 'insp-tweed-mini',
    photo: MOOD_PHOTOS.tweedMini,
    focus: '0%',
    title: { de: 'Tweed am Abend', en: 'Tweed after dark' },
    subtitle: { de: 'Lederblazer, Rollkragen-Top, Tweed-Minirock', en: 'Leather blazer, roll-neck top, tweed mini skirt' },
    gender: 'women',
    styles: ['classic', 'avantgarde'],
    occasion: 'date',
    pieces: [
      { type: 'blazer', color: '#1F1E22' },
      { type: 'tshirt', color: '#1F1E22' },
      { type: 'skirt', color: '#9A9893' },
      { type: 'heels', color: '#1F1E22' },
    ],
    background: '#5A5450',
  },
  {
    id: 'insp-new-york',
    photo: MOOD_PHOTOS.newYork,
    focus: '22%',
    title: { de: 'New York, Downtown', en: 'New York, downtown' },
    subtitle: {
      de: 'Grüne Jacke, weite Karohose, Beanie, weiße Sneaker',
      en: 'Green jacket, wide checked trousers, beanie, white sneakers',
    },
    gender: 'women',
    styles: ['streetwear'],
    occasion: 'everyday',
    pieces: [
      { type: 'beanie', color: '#C9933B' },
      { type: 'jacket', color: '#1F5A55' },
      { type: 'trousers', color: '#9A9893' },
      { type: 'sneakers', color: '#F7F5F0' },
    ],
    background: '#6C625C',
  },
  {
    id: 'insp-trench',
    photo: MOOD_PHOTOS.trench,
    focus: '17%',
    title: { de: 'Trench und Boots', en: 'Trench and boots' },
    subtitle: { de: 'Trenchcoat, weißes Top, dunkler Midirock, Boots', en: 'Trench coat, white top, dark midi skirt, boots' },
    gender: 'women',
    styles: ['smartcasual', 'classic'],
    occasion: 'travel',
    pieces: [
      { type: 'coat', color: '#D8C29A' },
      { type: 'tshirt', color: '#F7F5F0' },
      { type: 'skirt', color: '#24324D' },
      { type: 'boots', color: '#B0763A' },
    ],
    background: '#C87B52',
  },
  {
    id: 'insp-snow',
    photo: MOOD_PHOTOS.snow,
    focus: '35%',
    title: { de: 'Ganz in Schwarz', en: 'All in black' },
    subtitle: { de: 'Langer schwarzer Mantel, Mütze, hohe Stiefel', en: 'Long black coat, hat, tall boots' },
    gender: 'women',
    styles: ['minimal', 'avantgarde'],
    occasion: 'everyday',
    pieces: [
      { type: 'beanie', color: '#7A736C' },
      { type: 'coat', color: '#1F1E22' },
      { type: 'trousers', color: '#1F1E22' },
      { type: 'boots', color: '#3C3C40' },
    ],
    background: '#DADADC',
  },
  {
    id: 'insp-gentleman',
    photo: MOOD_PHOTOS.gentleman,
    focus: '17%',
    title: { de: 'Old Money im Winter', en: 'Old money winter' },
    subtitle: { de: 'Dunkler Wollmantel, Weste, Krawatte, langer Schal', en: 'Dark wool coat, waistcoat, tie, long scarf' },
    gender: 'men',
    styles: ['oldmoney', 'classic'],
    occasion: 'wedding',
    pieces: [
      { type: 'coat', color: '#1F1E22' },
      { type: 'shirt', color: '#F7F5F0' },
      { type: 'trousers', color: '#9A9893' },
      { type: 'scarf', color: '#6E4B36' },
    ],
    background: '#8A7462',
  },
  {
    id: 'insp-shearling',
    photo: MOOD_PHOTOS.shearling,
    focus: '8%',
    title: { de: 'Lammfell und Beanie', en: 'Shearling and beanie' },
    subtitle: { de: 'Schwarze Lederjacke mit Fell, helle Jeans, Beanie', en: 'Black shearling jacket, light jeans, beanie' },
    gender: 'men',
    styles: ['streetwear'],
    occasion: 'party',
    pieces: [
      { type: 'beanie', color: '#1F1E22' },
      { type: 'jacket', color: '#1F1E22' },
      { type: 'tshirt', color: '#F7F5F0' },
      { type: 'jeans', color: '#EAE0CC' },
    ],
    background: '#BFC0C0',
  },
  {
    id: 'insp-office-easy',
    photo: MOOD_PHOTOS.officeEasy,
    focus: '72%',
    title: { de: 'Büro, aber entspannt', en: 'Relaxed office' },
    subtitle: { de: 'Graues Sakko, schwarzes Shirt, weiße Sneaker', en: 'Grey blazer, black tee, white sneakers' },
    gender: 'men',
    styles: ['smartcasual', 'minimal'],
    occasion: 'office',
    pieces: [
      { type: 'blazer', color: '#9A9893' },
      { type: 'tshirt', color: '#1F1E22' },
      { type: 'trousers', color: '#1F1E22' },
      { type: 'sneakers', color: '#F7F5F0' },
    ],
    background: '#B9B79C',
  },
  {
    id: 'insp-black-leather',
    photo: MOOD_PHOTOS.blackLeather,
    focus: '55%',
    title: { de: 'Leder und Schwarz', en: 'Leather and black' },
    subtitle: { de: 'Schwarze Lederjacke, Shirt, weite Bundfaltenhose', en: 'Black leather jacket, tee, wide pleated trousers' },
    gender: 'men',
    styles: ['minimal', 'streetwear'],
    occasion: 'date',
    pieces: [
      { type: 'sunglasses', color: '#1F1E22' },
      { type: 'jacket', color: '#1F1E22' },
      { type: 'tshirt', color: '#1F1E22' },
      { type: 'trousers', color: '#3C3C40' },
    ],
    background: '#A9968A',
  },
  {
    id: 'insp-corduroy',
    photo: MOOD_PHOTOS.corduroy,
    focus: '0%',
    title: { de: 'Cord wie in den Siebzigern', en: 'Seventies corduroy' },
    subtitle: { de: 'Braunes Cordsakko, Hemd, gemusterte Krawatte', en: 'Brown corduroy blazer, shirt, patterned tie' },
    gender: 'men',
    styles: ['classic', 'boho'],
    occasion: 'party',
    pieces: [
      { type: 'blazer', color: '#7A4E2B' },
      { type: 'shirt', color: '#F7F5F0' },
      { type: 'trousers', color: '#C9CBA8' },
      { type: 'loafers', color: '#6E4B36' },
    ],
    background: '#8F5B33',
  },
  {
    id: 'insp-houndstooth',
    photo: MOOD_PHOTOS.houndstooth,
    focus: '35%',
    title: { de: 'Muster von oben bis unten', en: 'Head to toe pattern' },
    subtitle: { de: 'Hahnentritt-Jacke und Hose, schwarzer Strick', en: 'Houndstooth jacket and trousers, black knit' },
    gender: 'men',
    styles: ['avantgarde', 'streetwear'],
    occasion: 'everyday',
    pieces: [
      { type: 'beanie', color: '#F7F5F0' },
      { type: 'jacket', color: '#9A9893' },
      { type: 'sweater', color: '#1F1E22' },
      { type: 'trousers', color: '#9A9893' },
      { type: 'sneakers', color: '#F7F5F0' },
    ],
    background: '#3F6FA8',
  },
];

/**
 * Ideen für Damen oder Herren (Davin 20.12.: Herren dürfen nie Seidenbluse, Midirock oder Pumps sehen).
 * Zuordnung über das Feld `gender` der Idee, nicht über Titel oder Texte.
 */
export function inspirationsFor(gender: Gender): Inspiration[] {
  return INSPIRATIONS.filter((i) => i.gender === 'unisex' || i.gender === gender);
}

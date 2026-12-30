/**
 * ALTER → STIL
 *
 * Grobe Regeln, wie sich Altersgruppen typischerweise anziehen. Sie sind ein
 * Hinweis für die KI, keine Schublade: Wer "Streetwear" auswählt, bekommt
 * Streetwear – egal wie alt.
 *
 * Grundlage (Recherche Dez. 2026):
 *  - Gen Z (bis ~29): Design und Trends sind wichtiger als bei Älteren
 *    (YouGov 2025/26: 41 % vs. 33 % achten auf Farbe/Style, 26 % vs. 19 % auf "modisch"),
 *    Y2K/90er-Revival, kräftige Farben, Sneaker/Plateau, Caps, lässige Schnitte.
 *  - Millennials (~30–44): Capsule-Wardrobe, "Quiet Luxury", Kaschmir-Pullover,
 *    hochwertige Jeans, Lederjacke, gedeckte Farben (reviewed.com).
 *  - Ab ~45: Qualität und zeitlose Klassiker, weniger Trendteile.
 *  - Ältere Männer behalten ihren Stil, lehnen aber z. B. Gummizug-Hosen ab;
 *    Frauen werden mit dem Alter etwas bedeckter (Twigg 2018, Ageing & Society).
 */
import type { ClothingSize, GarmentType, Localized, StyleId } from '@/services/types';

export interface AgeProfile {
  id: 'teen' | 'twenties' | 'thirties' | 'forties' | 'fifties' | 'sixtyplus';
  label: Localized;
  /** Stile, die in dieser Altersgruppe gut ankommen */
  styles: StyleId[];
  /** Wie viel formeller (+) oder lässiger (−) als sonst */
  formalityShift: number;
  /** Teile, die meist nicht passen (starker Abzug) */
  avoid: GarmentType[];
  /** Teile, die eher selten passen (leichter Abzug) */
  rarely: GarmentType[];
  /** Hinweis für die echte KI (Englisch) */
  hint: string;
}

const PROFILES: AgeProfile[] = [
  {
    id: 'teen',
    label: { de: 'Teenager', en: 'Teens' },
    styles: ['streetwear', 'sporty', 'avantgarde'],
    formalityShift: -0.7,
    avoid: [],
    rarely: ['loafers', 'coat'],
    hint: 'Gen Z teen: trend-led, streetwear and sporty, relaxed or baggy fits, sneakers, caps, bold accent colours, affordable pieces.',
  },
  {
    id: 'twenties',
    label: { de: '20er', en: '20s' },
    styles: ['streetwear', 'minimal', 'smartcasual', 'sporty'],
    formalityShift: -0.4,
    avoid: [],
    rarely: [],
    hint: 'In their 20s: current trends, relaxed fits, sneakers, mix of streetwear and clean minimal pieces, one bold accent.',
  },
  {
    id: 'thirties',
    label: { de: '30er', en: '30s' },
    styles: ['minimal', 'smartcasual', 'oldmoney'],
    formalityShift: 0,
    avoid: ['bucket'],
    rarely: [],
    hint: 'In their 30s: capsule wardrobe, quiet luxury, cashmere knits, good jeans, leather jacket, muted colours, clean sneakers or loafers.',
  },
  {
    id: 'forties',
    label: { de: '40er', en: '40s' },
    styles: ['smartcasual', 'classic', 'oldmoney', 'minimal'],
    formalityShift: 0.3,
    avoid: ['bucket'],
    rarely: ['cap', 'hoodie', 'shorts'],
    hint: 'In their 40s: quality basics and timeless pieces, tailored but relaxed, few trend items, leather shoes or clean sneakers.',
  },
  {
    id: 'fifties',
    label: { de: '50er', en: '50s' },
    styles: ['classic', 'oldmoney', 'smartcasual'],
    formalityShift: 0.5,
    avoid: ['bucket', 'cap', 'hoodie'],
    rarely: ['shorts'],
    hint: 'In their 50s: timeless classics, high-quality fabrics, comfortable but polished (no elastic-waist joggers), coats, knits, loafers or boots.',
  },
  {
    id: 'sixtyplus',
    label: { de: '60+', en: '60+' },
    styles: ['classic', 'oldmoney'],
    formalityShift: 0.6,
    avoid: ['bucket', 'cap', 'hoodie'],
    rarely: ['shorts', 'heels'],
    hint: '60 and older: elegant, timeless and comfortable; quality fabrics, good coats and knits, low or flat comfortable shoes, no trend pieces.',
  },
];

export function ageProfile(age: number | null | undefined): AgeProfile | null {
  if (typeof age !== 'number' || !(age > 0)) return null;
  if (age < 20) return PROFILES[0];
  if (age < 30) return PROFILES[1];
  if (age < 40) return PROFILES[2];
  if (age < 50) return PROFILES[3];
  if (age < 60) return PROFILES[4];
  return PROFILES[5];
}

export const CLOTHING_SIZES: ClothingSize[] = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'];

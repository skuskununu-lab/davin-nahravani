/**
 * Suchtexte für die Shops, auf Englisch (Davin 25.12.: Teile „in leicht anderem Stil … das geht nicht“). Der Katalog ist
 * überwiegend englisch beschrieben. Gemessen an echten Treffern, deutsch gesucht → englisch gesucht: Wildlederjacken
 * 3 von 19 → 24 von 24, Spitzenoberteile 4 von 15 → 16 von 16. Gleich viele Suchen, gleiche Kosten.
 */
import { GARMENTS } from '@/data/garments';
import type { Audience, GarmentType } from '@/services/types';

import { colorsInText } from './userRules';

export const shopText = (gender: Audience, words: string): string => `${gender === 'men' ? "men's" : "women's"} ${words}`;

/** nur die Art, z. B. „men's coat“ */
export function plainText(gender: Audience, type: GarmentType): string {
  const [name, forWomen = name] = GARMENTS[type].name.en.toLowerCase().split(' / ');
  return shopText(gender, gender === 'women' ? forWomen : name);
}

/** Stilwörter, die groß geschrieben werden; alle anderen großen Wörter sind Marken */
const STYLE_NAME = /^(?:Chelsea|Oxford|Derby|Harrington|Breton|Cuban|Western)\b/;

/**
 * Suchtext für den zweiten Versuch: ohne Farbe, Marke und Beiwerk, aber noch derselbe Stil („men's Fendi brown suede
 * jacket with fringes“ → „men's suede jacket“). Bis 25.12. war es nur die Art, dann kam irgendeine Jacke.
 */
export function shorterText(query: string, gender: Audience, type: GarmentType): string {
  const plain = plainText(gender, type);
  if (!/^(?:wo)?men's /i.test(query)) return plain;
  const words = query
    .split(/ with /i)[0]
    .split(/\s+/)
    .slice(1)
    .filter(
      (w) => (/^[a-z]/.test(w) || STYLE_NAME.test(w)) && !colorsInText(w).length && !/^(?:dark|light|bright|pale)$/.test(w),
    );
  const short = shopText(gender, words.join(' '));
  return words.length && short.toLowerCase() !== query.trim().toLowerCase() ? short : plain;
}

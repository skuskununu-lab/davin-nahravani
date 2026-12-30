/**
 * „Ähnlich auf Vinted“ (Davin 17.12.): Vinted hat keine offene Such-Schnittstelle und verbietet automatisches
 * Auslesen. Darum öffnet die App nur Vinteds eigene Suche mit passenden Suchwörtern – erlaubt und kostenlos.
 */
import { GARMENTS } from '@/data/garments';
import type { Locale, Product } from '@/services/types';

const SITE: Record<Locale, string> = { de: 'https://www.vinted.de', en: 'https://www.vinted.co.uk' };
const GENDER_WORD: Record<Locale, Record<'women' | 'men', string>> = {
  de: { women: 'Damen', men: 'Herren' },
  en: { women: 'women', men: 'men' },
};

/** Suchwörter: Damen/Herren, Marke, Art des Teils (z. B. „Herren Ralph Lauren Pullover“) */
export function vintedQuery(p: Product, locale: Locale): string {
  const audience = p.forGender ?? (p.gender === 'women' || p.gender === 'men' ? p.gender : null);
  const kind = GARMENTS[p.type].name[locale].split(' / ')[0];
  return [audience ? GENDER_WORD[locale][audience] : '', p.brand.trim(), kind].filter(Boolean).join(' ');
}

export function vintedSearchUrl(p: Product, locale: Locale): string {
  return `${SITE[locale]}/catalog?search_text=${encodeURIComponent(vintedQuery(p, locale))}`;
}

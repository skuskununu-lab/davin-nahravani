/** „Ähnlich auf Vinted“: nur ein Link zu Vinteds eigener Suche (kein Auslesen von Vinted). */
import { CATALOG } from '@/data/catalog';
import type { Product } from '@/services/types';
import { vintedQuery, vintedSearchUrl } from '@/utils/vinted';

const base = CATALOG.find((p) => p.type === 'sweater')!;
const item: Product = { ...base, brand: 'Ralph Lauren', forGender: 'men', source: 'channel3' };

it('sucht mit Geschlecht, Marke und Art des Teils', () => {
  expect(vintedQuery(item, 'de')).toMatch(/^Herren Ralph Lauren \S+/);
  expect(vintedQuery({ ...item, brand: ' ' }, 'de')).not.toContain('  ');
});

it('öffnet die Vinted-Suche des Landes, Suchwörter sauber verpackt', () => {
  const url = vintedSearchUrl(item, 'de');
  expect(url.startsWith('https://www.vinted.de/catalog?search_text=Herren%20Ralph%20Lauren%20')).toBe(true);
  expect(vintedSearchUrl(item, 'en').startsWith('https://www.vinted.co.uk/catalog?search_text=men%20Ralph')).toBe(true);
});

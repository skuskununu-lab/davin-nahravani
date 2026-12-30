/**
 * Davin 20.12.: „ähnlich, aber günstiger“ für mehr Teile und Größe pro Marke.
 */
import { CATALOG } from '@/data/catalog';
import { similarCheaper } from '@/services/cheaper';
import type { Outfit, Product } from '@/services/types';
import { defaultRequest, sizeForBrand } from '@/services/types';

const base = CATALOG.find((p) => p.slot === 'top')!;
const top = (id: string, price: number): Product => ({ ...base, id, price, source: 'channel3', photoOk: true });
const outfit = (current: Product, options: Product[]): Outfit => ({
  id: 'o',
  title: 't',
  description: '',
  items: [current],
  createdAt: 0,
  request: { ...defaultRequest(), maxBudget: null },
  generatedBy: 'gemini',
  options: { top: options },
});

it('starker Spar-Tipp geht vor', () => {
  const now = top('now', 100);
  expect(similarCheaper(now, outfit(now, [top('mild', 84), top('strong', 60)]))?.id).toBe('strong');
});

it('ohne starken Spar-Tipp: auch 15 % / 10 € günstiger zählt', () => {
  const now = top('now', 100);
  expect(similarCheaper(now, outfit(now, [top('mild', 84)]))?.id).toBe('mild');
  // zu wenig gespart
  expect(similarCheaper(now, outfit(now, [top('almost', 92)]))).toBeNull();
  // andere Art zählt nicht
  const other = { ...top('pants', 40), type: CATALOG.find((p) => p.slot === 'bottom')!.type };
  expect(similarCheaper(now, outfit(now, [other]))).toBeNull();
});

it('eigene Teile bekommen keinen Spar-Tipp', () => {
  const own = { ...top('own', 100), source: 'own' as const };
  expect(similarCheaper(own, outfit(own, [top('cheap', 50)]))).toBeNull();
});

it('Größe pro Marke geht vor der allgemeinen Größe', () => {
  const prefs = { brandSizes: { zara: 'M' as const } };
  expect(sizeForBrand('Zara', prefs, 'S')).toBe('M');
  expect(sizeForBrand(' ZARA ', prefs, null)).toBe('M');
  expect(sizeForBrand('COS', prefs, 'S')).toBe('S');
  expect(sizeForBrand(undefined, {}, null)).toBeNull();
});

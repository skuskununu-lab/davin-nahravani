/**
 * Daumen hoch/runter (Davin 21.12.): die KI lernt daraus, zurücknehmen hebt es wieder auf.
 */
import { learnFromRating, learnFromSave, tasteFit } from '@/services/taste';
import { defaultRequest, emptyTaste, type Outfit, type Product } from '@/services/types';

const piece = (id: string, over: Partial<Product> = {}): Product =>
  ({
    id,
    slot: 'top',
    type: 'sweater',
    name: { de: 'Zopfpullover', en: 'Cable knit' },
    brand: 'Arket',
    price: 80,
    currency: 'EUR',
    gender: 'men',
    source: 'channel3',
    colorHex: '#6E4B36',
    styles: ['oldmoney'],
    tier: 'mid',
    formality: 3,
    warmth: 3,
    ...over,
  }) as unknown as Product;

const items = [piece('a'), piece('b', { slot: 'bottom', type: 'trousers', name: { de: 'Hose', en: 'Trousers' } })];
const outfit = { id: 'o', items, request: defaultRequest() } as unknown as Outfit;

it('Daumen hoch zieht den Geschmack hin, runter weg, Speichern zählt mehr als Daumen hoch', () => {
  const up = learnFromRating(emptyTaste(), items, 0, 1);
  const down = learnFromRating(emptyTaste(), items, 0, -1);
  expect(up.styles.oldmoney).toBeGreaterThan(0);
  expect(down.styles.oldmoney).toBeLessThan(0);
  // ab 3 Aktionen fließt der Geschmack ins Outfit des Tages ein
  const used = { ...emptyTaste(), events: 3 };
  expect(tasteFit(outfit, learnFromRating(used, items, 0, 1))).toBeGreaterThan(tasteFit(outfit, learnFromRating(used, items, 0, -1)));
  expect(learnFromSave(emptyTaste(), items).styles.oldmoney!).toBeGreaterThan(up.styles.oldmoney!);
});

it('zurücknehmen oder umentscheiden hebt das Alte genau auf', () => {
  const up = learnFromRating(emptyTaste(), items, 0, 1);
  const undone = learnFromRating(up, items, 1, 0);
  expect(undone.styles.oldmoney).toBeCloseTo(0);
  expect(undone.brands.Arket).toBeCloseTo(0);
  const switched = learnFromRating(up, items, 1, -1);
  expect(switched.styles).toEqual(learnFromRating(emptyTaste(), items, 0, -1).styles);
  // keine Änderung → gleicher Geschmack
  expect(learnFromRating(up, items, 1, 1)).toBe(up);
  // eigene Teile zählen nicht
  expect(learnFromRating(emptyTaste(), [piece('x', { source: 'own' })], 0, 1)).toEqual(emptyTaste());
});

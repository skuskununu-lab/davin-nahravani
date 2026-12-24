/**
 * KI lernt den Geschmack (Davin 21.12.): Nischen erkennen, Signale sammeln, gewählte Dinge gehen immer vor.
 */
import { buildUserText } from '@/services/ai/claude-stylist.server';
import { styleFit } from '@/services/daily';
import { nichesInText, nichesOfProduct } from '@/services/niches';
import {
  learnFromChoices,
  learnFromProducts,
  learnFromSave,
  learnFromText,
  tasteFit,
  topPreferences,
} from '@/services/taste';
import { defaultRequest, emptyTaste, type Outfit, type Product } from '@/services/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
// Freistellen braucht die Bild-Bibliothek des Handys: hier klappt es immer
jest.mock('@/utils/keyedImage', () => ({ keyedImageUri: async () => 'data:image/png;base64,AA', isUncuttable: () => false, isCropped: () => false }));

const piece = (over: Partial<Product>): Product =>
  ({
    id: Math.random().toString(36),
    slot: 'top',
    type: 'sweater',
    name: { de: 'Pullover', en: 'Sweater' },
    brand: 'Marke',
    colorHex: '#1F2A44',
    colorName: { de: 'Navy', en: 'Navy' },
    styles: [],
    tier: 'mid',
    price: 50,
    ...over,
  }) as Product;
const outfit = (items: Product[], styles: string[] = []): Outfit =>
  ({ id: 'o', items, request: { ...defaultRequest(), styles } }) as unknown as Outfit;

test('Nischen werden an Wörtern erkannt – auch auf Deutsch, ohne Fehlalarm bei „Rock“ (Kleidungsstück)', () => {
  expect(nichesInText('Mach mir was im Gorpcore-Stil')).toContain('gorpcore');
  expect(nichesInText('so ein 90er Vintage Look')).toEqual(expect.arrayContaining(['vintage']));
  expect(nichesInText('quiet luxury wie Loro Piana')).toContain('quietluxury');
  expect(nichesInText('Damen Rock midi')).toEqual([]);
  expect(nichesOfProduct(piece({ name: { de: 'Carhartt Chore Jacket', en: 'Chore Jacket' }, brand: 'Carhartt WIP' }))).toContain(
    'workwear',
  );
  expect(nichesOfProduct(piece({ tier: 'luxury' }))).toContain('designer');
});

test('Nische aus dem Chat zählt sofort, ein einzelnes gespeichertes Teil noch nicht', () => {
  let t = learnFromText(emptyTaste(), 'gorpcore bitte');
  expect(topPreferences(t).niches).toEqual(['gorpcore']);
  t = learnFromText(emptyTaste(), 'egal');
  expect(t.events).toBe(0);
  // ein einzelnes gespeichertes Teil reicht noch nicht für eine Nische
  t = learnFromSave(emptyTaste(), [piece({ name: { de: 'Fleece Jacke', en: 'Fleece jacket' } })]);
  expect(topPreferences(t).niches).toEqual([]);
});

test('Formular-Entscheidungen zählen weniger als Speichern', () => {
  const chosen = learnFromChoices(emptyTaste(), { styles: ['streetwear'], colors: [] });
  const saved = learnFromProducts(emptyTaste(), [piece({ styles: ['oldmoney'] })], 1);
  expect(chosen.styles.streetwear!).toBeLessThan(saved.styles.oldmoney! + 0.01);
  expect(learnFromChoices(emptyTaste(), { styles: [], colors: [] }).events).toBe(0);
});

test('Outfit des Tages: gewählter Stil (0,3) schlägt gelernten Geschmack (max. 0,2)', () => {
  let t = emptyTaste();
  for (let i = 0; i < 4; i++)
    t = learnFromSave(t, [piece({ name: { de: 'Fleece Outdoor Jacke', en: 'Fleece outdoor jacket' }, brand: 'Salomon' })]);
  const gorp = outfit([piece({ name: { de: 'Fleece Outdoor Jacke', en: 'Fleece outdoor jacket' }, brand: 'Salomon' })]);
  const chosen = outfit([piece({ styles: ['oldmoney'] })], ['oldmoney']);
  expect(tasteFit(gorp, t)).toBeGreaterThan(0);
  expect(tasteFit(gorp, t)).toBeLessThanOrEqual(0.2);
  expect(styleFit(chosen, ['oldmoney']) + tasteFit(chosen, t)).toBeGreaterThan(styleFit(gorp, ['oldmoney']) + tasteFit(gorp, t));
  // ohne genug Signale: kein Einfluss
  expect(tasteFit(gorp, emptyTaste())).toBe(0);
});

test('KI-Hinweis: Nischen und Marken drin, und klar: was der Nutzer wählt, geht vor', () => {
  let t = learnFromText(emptyTaste(), 'vintage 90er');
  t = learnFromSave(t, [piece({ brand: 'Levi’s', styles: ['streetwear'] })]);
  const text = buildUserText({ locale: 'de', request: defaultRequest(), taste: t } as never, defaultRequest());
  expect(text).toMatch(/niche styles: Vintage \/ Retro/);
  expect(text).toMatch(/brands: Levi’s/);
  expect(text).toMatch(/What the user chose now always wins/);
  // mit Style-Fotos zählt nur der Stil der Fotos
  const withPhoto = buildUserText(
    { locale: 'de', request: defaultRequest(), taste: t, images: [{ base64: 'x', mimeType: 'image/jpeg' }] } as never,
    defaultRequest(),
  );
  expect(withPhoto).toMatch(/niche styles: \(ignored\)/);
});

/**
 * Davin 23.12.: zwei Paar Schuhe in einem Outfit und ausverkaufte Teile – dieselben Regeln im App-Zustand:
 * beim Laden (alte „letzte Outfits“, Gespeichertes bleibt immer) und beim Tauschen.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, useEffect } from 'react';
import { createRoot } from 'test-renderer';

import { forgetFresh } from '@/services/products/fresh';
import { defaultRequest, type Outfit, type Product } from '@/services/types';
import { AppProvider, useApp } from '@/state/AppState';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/services/ai', () => ({
  ...jest.requireActual('@/services/ai'),
  fetchServerStatus: async () => ({ ai: 'gemini', products: 'channel3', tryon: true }),
}));
jest.mock('@/utils/keyedImage', () => ({
  keyedImageUri: async () => null,
  isUncuttable: (url: string) => url.includes('c3-blass'),
  isCropped: () => false,
}));
jest.mock('@/services/stats', () => ({ track: jest.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const piece = (id: string, slot: Product['slot'], name: string, patch: Partial<Product> = {}) =>
  ({
    id,
    slot,
    type: { top: 'sweater', bottom: 'trousers', shoes: 'boots' }[slot as string],
    name: { de: name, en: name },
    brand: 'B',
    gender: 'men',
    colorName: { de: 'x', en: 'x' },
    colorHex: '#6E6A66',
    fabrics: [],
    warmth: 3,
    formality: 3,
    styles: [],
    occasions: [],
    price: 40,
    currency: 'EUR',
    tier: 'budget',
    shop: 'shop',
    url: 'https://shop.example/x',
    source: 'channel3',
    imageUrl: `https://img.example/${id}.jpg`,
    photoOk: true,
    ...patch,
  }) as Product;
const look = (id: string, items: Product[], patch: Partial<Outfit> = {}): Outfit => ({
  id,
  title: id,
  description: '',
  items,
  createdAt: 1,
  generatedBy: 'gemini',
  request: { ...defaultRequest(), gender: 'men' },
  ...patch,
});
const TOP = piece('c3-top', 'top', 'Merino Pullover');
const REST = [piece('c3-hose', 'bottom', 'Bundfaltenhose'), piece('c3-boots', 'shoes', 'Chelsea Boots')];
const SLIP_ON = piece('c3-slip', 'top', 'Canal Suede Slip-On Shoes');
const GONE = piece('c3-weg', 'top', 'Kaschmir Pullover');
const THERE = piece('c3-da', 'top', 'Zopfstrickpullover');

let app: ReturnType<typeof useApp>;
function Probe() {
  const state = useApp();
  useEffect(() => {
    app = state;
  });
  return null;
}
let root: ReturnType<typeof createRoot>;
let photoChecks = 0;

beforeEach(async () => {
  forgetFresh();
  photoChecks = 0;
  global.fetch = (async (url: string, init?: { body?: string }) => {
    if (String(url).includes('/api/photo-check')) photoChecks++;
    if (!String(url).includes('/api/fresh')) return new Response('', { status: 404 });
    const items = (JSON.parse(init!.body!).ids as string[]).map((id) =>
      id === GONE.id
        ? { id, status: 'soldout', checkedAt: Date.now() }
        : {
            id,
            status: 'ok',
            price: 45,
            currency: 'EUR',
            url: 'https://shop.example/neu',
            shop: 'shop',
            shopCount: 1,
            checkedAt: Date.now(),
          },
    );
    return new Response(JSON.stringify({ items }));
  }) as never;
  await AsyncStorage.clear();
  await AsyncStorage.setItem('ob.user', JSON.stringify({ id: 'demo', name: 'Gast', provider: 'demo' }));
  const broken = look('kaputt', [SLIP_ON, ...REST]);
  const own = look('schrank', [{ ...TOP, id: 'own-1', source: 'own' }]);
  const good = look('gut', [TOP, ...REST], { options: { top: [GONE, THERE] } });
  await AsyncStorage.setItem('ob.looks.demo', JSON.stringify([broken, own, good]));
  await AsyncStorage.setItem('ob.saved.demo', JSON.stringify([{ ...broken, id: 'favorit' }, good]));
  root = createRoot();
  await act(async () => {
    root.render(
      <AppProvider>
        <Probe />
      </AppProvider>,
    );
  });
  await act(async () => void (await new Promise((r) => setTimeout(r, 50))));
});
afterEach(() => act(async () => root.unmount()));

test('beim Laden: das Outfit mit zwei Paar Schuhen ist aus den letzten Outfits weg, Gespeichertes und der Schrank bleiben', () => {
  expect(app.outfits.map((o) => o.id)).toEqual(['schrank', 'gut']);
  expect(app.saved.map((o) => o.id)).toEqual(['favorit', 'gut']);
});

test('Tauschen: ein inzwischen ausverkauftes Teil kommt nicht ins Outfit und verschwindet aus der Liste', async () => {
  let message: string | null = null;
  await act(async () => {
    message = await app.swapItem({ id: 'gut', request: defaultRequest() }, TOP, GONE);
  });
  expect(message).toMatch(/ausverkauft|sold out/);
  const good = app.saved.find((o) => o.id === 'gut')!;
  expect(good.items.map((p) => p.id)).toEqual([TOP.id, ...REST.map((p) => p.id)]);
  expect(good.options!.top!.map((p) => p.id)).toEqual([THERE.id]);
  expect(photoChecks).toBe(0);
});

test('Tauschen: ein Teil, das im Bild fehlen würde, kommt nicht ins Outfit und verschwindet aus der Liste', async () => {
  const pale = piece('c3-blass', 'top', 'Weißer Pullover');
  await act(async () => app.addSwapOptions('gut', 'top', [pale]));
  let message: string | null = null;
  await act(async () => void (message = await app.swapItem({ id: 'gut', request: defaultRequest() }, TOP, pale)));
  expect(message).toMatch(/freistellen|cut out/);
  const good = app.saved.find((o) => o.id === 'gut')!;
  expect(good.items[0].id).toBe(TOP.id);
  expect(good.options!.top!.map((p) => p.id)).toEqual([GONE.id, THERE.id]);
});

test('Tauschen: ein inzwischen teurer gewordenes Teil sprengt das Budget nicht', async () => {
  const cheap = { ...THERE, price: 20 };
  const outfit = { ...app.saved.find((o) => o.id === 'gut')! };
  const rest = REST.reduce((sum, p) => sum + p.price, 0);
  const request = { ...outfit.request, maxBudget: rest + 30 };
  let message: string | null = null;
  await act(async () => void (message = await app.swapItem({ ...outfit, request }, TOP, cheap)));
  expect(message).toMatch(/45.*Budget|45.*budget/);
  expect(app.saved.find((o) => o.id === 'gut')!.items[0].id).toBe(TOP.id);
});

test('Tauschen: ein lieferbares Teil kommt mit aktuellem Preis und Link ins Outfit', async () => {
  let message: string | null = 'x';
  await act(async () => {
    message = await app.swapItem({ id: 'gut', request: defaultRequest() }, TOP, THERE);
  });
  expect(message).toBeNull();
  const top = app.saved.find((o) => o.id === 'gut')!.items.find((p) => p.slot === 'top')!;
  expect([top.id, top.price, top.url]).toEqual([THERE.id, 45, 'https://shop.example/neu']);
});

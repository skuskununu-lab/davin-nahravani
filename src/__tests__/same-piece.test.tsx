/**
 * Davin 24.12.: „bei den unterschiedlichen Outfits zu Auswahl darf auf gar keinen Fall der selbe Schuh sein“.
 * Gilt für neue Outfits, den automatischen Ersatz und Outfits, die später dazukommen. Selbst tauschen darf man alles.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, useEffect } from 'react';
import { createRoot } from 'test-renderer';

import { useSubstitute } from '@/components/useSubstitute';
import { emptyDiag, fulfillPlans } from '@/services/products/fulfill';
import { otherShoes, sameShoe } from '@/services/products/sameShoe';
import { pairsApart, substituteFor } from '@/services/products/substitute';
import type { ProductProvider } from '@/services/products/types';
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
  keyedImageUri: async (url: string) => (url.includes('rahmen') ? null : 'data:image/png;base64,AA'),
  isUncuttable: (url: string) => url.includes('rahmen'),
  isCropped: () => false,
}));
jest.mock('@/services/stats', () => ({ track: jest.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const piece = (id: string, slot: Product['slot'], name: string, brand = 'B', patch: Partial<Product> = {}) =>
  ({
    id: `c3-${id}`,
    slot,
    type: { top: 'sweater', bottom: 'trousers', shoes: 'sneakers' }[slot as string],
    name: { de: name, en: name },
    brand,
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
    url: `https://shop.example/${id}`,
    source: 'channel3',
    imageUrl: `https://img.example/${id}.jpg`,
    photoOk: true,
    ...patch,
  }) as Product;
const shoe = (id: string, name: string, brand: string, patch: Partial<Product> = {}) => piece(id, 'shoes', name, brand, patch);
const SAMBA = shoe('samba', 'Samba OG Schuh', 'adidas Originals');
const SAMBA_2 = shoe('samba2', 'Herren Sneaker Samba weiß', 'adidas', { colorHex: '#FFFFFF' });
const DESERT = shoe('desert', 'Desert Boot Suede', 'Clarks');
const TREE = shoe('tree', 'Tree Runner', 'Allbirds');
const request = { ...defaultRequest(), gender: 'men' as const };
const look = (id: string, pair: Product, spare: Product[] = [], patch: Partial<Outfit> = {}): Outfit => ({
  id,
  title: id,
  description: '',
  items: [piece(`${id}-top`, 'top', 'Pullover'), piece(`${id}-hose`, 'bottom', 'Hose'), pair],
  options: { shoes: spare },
  createdAt: 1,
  generatedBy: 'gemini',
  request,
  ...patch,
});
const pairOf = (o: Outfit | undefined) => o?.items.find((p) => p.slot === 'shoes')?.id;

beforeEach(() => {
  global.fetch = (async () => new Response('', { status: 404 })) as never;
});

describe('derselbe Schuh?', () => {
  it('ja: anderer Shop, andere Farbe, gleiches Foto', () => {
    expect(sameShoe(SAMBA, SAMBA_2)).toBe(true);
    expect(sameShoe(DESERT, shoe('x', 'Clarks Desert Boots für Herren braun', 'Zalando Shop'))).toBe(true);
    const photo = (aid: number) => ({ imageUrl: `https://cdn.trychannel3.com/tree.jpg?aid=${aid}` });
    expect(sameShoe({ ...TREE, ...photo(1) }, { ...DESERT, ...photo(2) })).toBe(true);
    // ohne Modellnamen: gleiche Marke, Art und Farbe
    expect(sameShoe(shoe('a', 'Leather Loafers', 'Mango'), shoe('b', 'Loafer aus Leder', 'Mango'))).toBe(true);
  });
  it('nein: anderes Modell, andere Marke, ohne Modellnamen andere Farbe', () => {
    expect(sameShoe(SAMBA, shoe('g', 'Gazelle Schuh', 'adidas Originals'))).toBe(false);
    expect(sameShoe(SAMBA, DESERT)).toBe(false);
    const loafer = (id: string, brand: string, colorHex: string) => shoe(id, 'Leather Loafers', brand, { colorHex });
    expect(sameShoe(loafer('a', 'Mango', '#111111'), loafer('b', 'Zara', '#111111'))).toBe(false);
    expect(sameShoe(loafer('a', 'Mango', '#111111'), loafer('b', 'Mango', '#C19A6B'))).toBe(false);
  });
  it('ein Paar je Modell', () => {
    expect(otherShoes([SAMBA, SAMBA_2, DESERT, TREE], [TREE])).toEqual([SAMBA, DESERT]);
  });
});

describe('neue Outfits', () => {
  const plans = ['a', 'b', 'c'].map((q) => ({
    title: q,
    description: '',
    pieces: (['sweater', 'trousers', 'sneakers'] as const).map((type, i) => ({
      slot: (['top', 'bottom', 'shoes'] as const)[i],
      type,
      query: `${type} ${q}`,
      maxPrice: null,
    })),
  }));
  /** turned = Paare, deren Foto die KI für stark gedreht hält (gelten sonst als „kein Foto passt“) */
  const run = async (shoes: Product[], earlierShoes: Product[] = [], known: Product[] = [], turned: Product[] = []) => {
    const checked: string[] = [];
    const isTurned = (p: Product) => turned.some((q) => q.id === p.id);
    const provider: ProductProvider = {
      id: 'channel3',
      search: async (q) => (q.slot === 'shoes' ? shoes : [1, 2, 3].map((i) => piece(`${q.text}-${i}`, q.slot, 'Teil'))),
      pickPhotos: async (list) => {
        checked.push(...list.filter((p) => p.slot === 'shoes').map((p) => p.id));
        return new Map(list.map((p) => [p.id, isTurned(p) ? null : p.imageUrl!]));
      },
      photoKnown: (p) => known.some((q) => q.id === p.id),
      // vor der Prüfung weiß das Handy davon nur, wenn es den Schuh schon kennt
      turnedPhoto: (p) =>
        isTurned(p) && [...checked, ...known.map((q) => q.id)].includes(p.id) ? `${p.id}.jpg#schraeg-158` : null,
      stock: async (list) => new Map(list.filter((p) => p.soldOut).map((p) => [p.id, null])),
    };
    const diag = emptyDiag();
    const outfits = await fulfillPlans(plans, { request, provider, locale: 'de', generatedBy: 'demo', diag, earlierShoes });
    return { outfits, pairs: outfits.map((o) => pairOf(o)), checked, diag };
  };

  it('drei Outfits, drei verschiedene Schuhe, auch wenn die Suche dasselbe Modell mehrmals bringt', async () => {
    const { pairs, diag } = await run([SAMBA, SAMBA_2, DESERT, TREE]);
    expect(pairs).toHaveLength(3);
    expect(pairs).toEqual(expect.arrayContaining([DESERT.id, TREE.id]));
    expect(diag.fewPairs).toBeFalsy();
  });
  it('gibt es nur ein Modell, kommt ein Outfit und der Grund ist bekannt', async () => {
    const { pairs, diag } = await run([SAMBA, SAMBA_2]);
    expect(pairs).toHaveLength(1);
    expect(diag.fewPairs).toBe(true);
  });
  it('dann springen geprüfte Paare der letzten Runde ein, ungeprüfte nicht', async () => {
    const { pairs } = await run([SAMBA], [SAMBA_2, DESERT, TREE], [SAMBA_2, DESERT]);
    expect(pairs.sort()).toEqual([DESERT.id, SAMBA.id].sort());
  });
  it('reichen die neuen Schuhe, bleiben die der letzten Runde draußen', async () => {
    const { pairs, checked } = await run([SAMBA, DESERT, TREE], [shoe('alt', 'Suede Classic', 'Puma')]);
    expect(pairs).toHaveLength(3);
    expect(checked).not.toContain('c3-alt');
  });

  describe('stark gedrehte Paare (Davin 24.12.: „Ja, nur als Notlösung“)', () => {
    const GAZELLE = shoe('gazelle', 'Gazelle Schuh', 'adidas Originals');
    it('fehlt sonst ein Outfit, kommen sie hinein, jedes Modell nur einmal', async () => {
      const turned = [SAMBA_2, DESERT, TREE, GAZELLE];
      const { outfits, pairs, diag } = await run([SAMBA, ...turned], [], [], turned);
      expect(pairs).toHaveLength(3);
      expect(pairs).toContain(SAMBA.id);
      expect(pairs).not.toContain(SAMBA_2.id);
      expect(diag.fewPairs).toBeFalsy();
      const shown = outfits.flatMap((o) => o.items).filter((p) => p.slot === 'shoes' && p.id !== SAMBA.id);
      shown.forEach((p) => expect(p).toMatchObject({ imageUrl: `${p.id}.jpg`, photoOk: true }));
      // in der Tausch-Liste gelten sie weiter als ungeprüft
      const swap = outfits[0].options!.shoes!.filter((p) => turned.some((q) => q.id === p.id));
      expect(swap.length).toBeGreaterThan(0);
    });
    it('gibt es genug andere Paare, bleiben sie draußen und werden nicht noch einmal geprüft', async () => {
      const { pairs, checked } = await run([DESERT, SAMBA, TREE, GAZELLE], [], [DESERT], [DESERT]);
      expect(pairs.sort()).toEqual([SAMBA.id, TREE.id, GAZELLE.id].sort());
      expect(checked).not.toContain(DESERT.id);
    });
    it('vom letzten Mal bekannt, aber ausverkauft: lieber ein Outfit weniger', async () => {
      const gone = { ...DESERT, soldOut: true };
      const { pairs, diag } = await run([SAMBA, TREE, gone], [], [gone], [gone]);
      expect(pairs.sort()).toEqual([SAMBA.id, TREE.id].sort());
      expect(diag.fewPairs).toBe(true);
    });
  });
});

describe('Ersatz und späte Outfits', () => {
  it('der Ersatz ist nie der Schuh eines anderen Outfits', async () => {
    const broken = look('1', shoe('rahmen', 'Court', 'Nike'), [SAMBA_2, DESERT]);
    expect((await substituteFor(broken.items[2], broken))?.id).toBe(SAMBA_2.id);
    expect((await substituteFor(broken.items[2], broken, null, () => [SAMBA]))?.id).toBe(DESERT.id);
    expect(await substituteFor(broken.items[2], broken, null, () => [SAMBA, DESERT])).toBeNull();
  });
  it('steckt der Schuh schon in einem gezeigten Outfit, bekommt das neue ein anderes geprüftes Paar', () => {
    const first = look('1', SAMBA);
    const list = [first, look('2', SAMBA_2, [SAMBA, DESERT]), look('3', DESERT, [TREE])];
    expect(pairsApart(list, ['1']).map(pairOf)).toEqual([SAMBA.id, DESERT.id, TREE.id]);
    // was schon zu sehen ist, ändert sich nie von selbst
    expect(pairsApart(list, ['1', '2', '3'])).toEqual(list);
    // kein anderes geprüftes Paar da: lieber ein Outfit weniger
    expect(pairsApart([first, look('2', SAMBA_2, [{ ...DESERT, photoOk: false }])], ['1'])).toEqual([first]);
  });
  it('eigene und selbst gewählte Schuhe dürfen in allen Outfits sein', () => {
    const wished = { request: { ...request, ownItemIds: [SAMBA.id] } };
    const own = { ...SAMBA, source: 'own' as const };
    expect(pairsApart([look('1', SAMBA, [], wished), look('2', SAMBA, [], wished)], ['1'])).toHaveLength(2);
    expect(pairsApart([look('1', own), look('2', own)], ['1'])).toHaveLength(2);
  });

  it('werden zwei Outfits gleichzeitig repariert, nehmen sie verschiedene Paare', async () => {
    const looks = ['1', '2'].map((n) => look(n, shoe(`rahmen${n}`, `Court${n}`, 'Nike'), [SAMBA, SAMBA_2, DESERT]));
    await AsyncStorage.clear();
    await AsyncStorage.setItem('ob.user', JSON.stringify({ id: 'demo', name: 'Gast', provider: 'demo' }));
    await AsyncStorage.setItem('ob.looks.demo', JSON.stringify(looks));
    let app!: ReturnType<typeof useApp>;
    let substitute!: ReturnType<typeof useSubstitute>;
    function Probe() {
      const state = useApp();
      const replace = useSubstitute();
      useEffect(() => {
        app = state;
        substitute = replace;
      });
      return null;
    }
    const root = createRoot();
    const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 10))));
    await act(async () =>
      root.render(
        <AppProvider>
          <Probe />
        </AppProvider>,
      ),
    );
    await settle();
    expect(app.outfits).toHaveLength(2);
    await act(async () => {
      await Promise.all(app.outfits.map((o) => substitute(o, o.items[2])));
    });
    expect(app.outfits.map(pairOf)).toContain(DESERT.id);
    expect(sameShoe(app.outfits[0].items[2], app.outfits[1].items[2])).toBe(false);
    await act(async () => root.unmount());
  });
});

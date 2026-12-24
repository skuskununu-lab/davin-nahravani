/**
 * Davin 17.12.: „Outfits aus deinem Schrank, die Sinn ergeben“ + Kaufempfehlungen passend zum Budget.
 * Keine echten KI- oder Shop-Aufrufe: Server und Shops sind hier nachgebaut.
 * @jest-environment node
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { COLORS } from '@/data/catalog';
import { GARMENTS } from '@/data/garments';
import { closetPrompt } from '@/services/ai/closet.server';
import { buildClosetOutfits, closetMissing, localBuyIdeas, localClosetOutfits, toggleOwn, validAiIdeas } from '@/services/closet';
import { findBuys, resetClosetBuys } from '@/services/closetBuys';
import type { ProductProvider } from '@/services/products/types';
import { colorsClash } from '@/utils/colorHarmony';
import {
  defaultRequest,
  type GarmentType,
  type Outfit,
  type OutfitRequest,
  type Product,
  type WardrobeItem,
} from '@/services/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const own = (id: string, type: GarmentType, color: string, extra: Partial<WardrobeItem> = {}): WardrobeItem => ({
  id,
  name: { de: id, en: id },
  brand: '',
  slot: GARMENTS[type].slot,
  type,
  gender: 'men',
  colorName: COLORS[color].name,
  colorHex: COLORS[color].hex,
  fabrics: [],
  warmth: GARMENTS[type].warmth,
  formality: GARMENTS[type].formality,
  styles: [],
  occasions: [],
  price: 0,
  currency: 'EUR',
  tier: 'mid',
  shop: '',
  url: '',
  source: 'own',
  imageUrl: 'data:image/jpeg;base64,AAAA',
  addedAt: 1,
  fit: 'regular',
  ...extra,
});

const wardrobe: WardrobeItem[] = [
  own('tee-white', 'tshirt', 'white'),
  own('shirt-sky', 'shirt', 'sky'),
  own('sweater-coral', 'sweater', 'coral'),
  own('hoodie-black', 'hoodie', 'black'),
  own('jeans', 'jeans', 'denim'),
  own('trousers-olive', 'trousers', 'olive'),
  own('chinos-khaki', 'trousers', 'khaki'),
  own('sneakers-white', 'sneakers', 'white'),
  own('loafers-brown', 'loafers', 'brown'),
  own('coat-camel', 'coat', 'camel'),
];

const req = (patch: Partial<OutfitRequest> = {}): OutfitRequest => ({ ...defaultRequest(), gender: 'men', ...patch });
const slotsOf = (items: Product[]) => items.map((p) => p.slot);

const realFetch = global.fetch;
afterEach(() => {
  global.fetch = realFetch;
});

it('Eigene Teile wählen: nie zwei Paar Schuhe oder zwei Hosen in einem Outfit, höchstens 3 Teile', () => {
  const item = (id: string, slot: string) => ({ id, slot }) as unknown as WardrobeItem;
  const all = [item('s1', 'shoes'), item('s2', 'shoes'), item('h1', 'bottom'), item('h2', 'bottom'), item('t1', 'top'), item('j1', 'outer')];
  const pick = (...ids: string[]) =>
    ids.reduce((list, id) => toggleOwn(list, all.find((w) => w.id === id)!, all), [] as string[]);
  expect(pick('s1', 's2')).toEqual(['s2']);
  expect(pick('s1', 'h1', 'h2')).toEqual(['s1', 'h2']);
  expect(pick('s1', 's1')).toEqual([]);
  expect(pick('s1', 'h1', 't1', 'j1')).toEqual(['h1', 't1', 'j1']);
});

describe('Outfits nur aus dem Schrank (ohne KI)', () => {
  it('ohne Hose/Rock gibt es kein Outfit und die App sagt, was fehlt', () => {
    expect(closetMissing(wardrobe.filter((p) => p.slot !== 'bottom'))).toEqual(['bottom']);
    expect(
      localClosetOutfits(
        wardrobe.filter((p) => p.slot !== 'bottom'),
        req(),
      ),
    ).toEqual([]);
  });

  it('3 verschiedene Outfits, je Bereich ein Teil, Oberteil + Hose immer, Schuhe wenn vorhanden', () => {
    const looks = localClosetOutfits(wardrobe, req({ temperature: 20 }), { seed: 3 });
    expect(looks).toHaveLength(3);
    looks.forEach((items) => {
      const slots = slotsOf(items);
      expect(new Set(slots).size).toBe(slots.length);
      expect(slots).toEqual(expect.arrayContaining(['top', 'bottom', 'shoes']));
      items.forEach((p) => expect(p.source).toBe('own'));
    });
    const keys = looks.map((items) =>
      items
        .map((p) => p.id)
        .sort()
        .join('|'),
    );
    expect(new Set(keys).size).toBe(3);
    // nicht dreimal dieselbe Oberteil-Hose-Kombi
    const pairs = looks.map((items) =>
      items
        .filter((p) => p.slot === 'top' || p.slot === 'bottom')
        .map((p) => p.id)
        .join('+'),
    );
    expect(new Set(pairs).size).toBe(3);
  });

  it('bei Kälte kommt der Mantel immer dazu', () => {
    localClosetOutfits(wardrobe, req({ temperature: 4 }), { seed: 1 }).forEach((items) =>
      expect(items.some((p) => p.id === 'coat-camel')).toBe(true),
    );
  });

  it('keine Farben, die sich beißen (Koralle-Pullover nie zur Oliv-Hose)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      localClosetOutfits(wardrobe, req({ temperature: 15 }), { seed }).forEach((items) => {
        const accents = items.filter((p) => !['white', 'denim', 'khaki', 'camel', 'brown', 'black'].includes(p.id.split('-')[1]));
        for (let i = 0; i < accents.length; i++)
          for (let j = i + 1; j < accents.length; j++) expect(colorsClash(accents[i].colorHex, accents[j].colorHex)).toBe(false);
      });
    }
  });

  it('Büro: eher Hemd + Stoffhose + Loafer als Hoodie + Sneaker', () => {
    const [best] = localClosetOutfits(wardrobe, req({ occasion: 'office', temperature: 20 }), { seed: 2 });
    expect(best.some((p) => p.id === 'hoodie-black')).toBe(false);
    expect(best.some((p) => p.id === 'loafers-brown')).toBe(true);
  });

  it('„Neu mischen“ bringt andere Kombis als vorher', () => {
    const first = localClosetOutfits(wardrobe, req({ temperature: 20 }), { seed: 4 });
    const again = localClosetOutfits(wardrobe, req({ temperature: 20 }), {
      seed: 4,
      avoid: first.map((items) => items.map((p) => p.id)),
    });
    const key = (items: Product[]) =>
      items
        .map((p) => p.id)
        .sort()
        .join('|');
    again.forEach((items) => expect(first.map(key)).not.toContain(key(items)));
  });
});

describe('Kaufideen', () => {
  it('fehlende Schuhe zuerst, bei Kälte eine Jacke, nie ein Bereich, den das Outfit schon hat', () => {
    const items = [wardrobe[0], wardrobe[4]];
    const ideas = localBuyIdeas(items, req({ temperature: 5 }));
    expect(ideas[0].slot).toBe('shoes');
    expect(ideas.map((i) => i.slot)).toContain('outer');
    ideas.forEach((i) => {
      expect(['top', 'bottom']).not.toContain(i.slot);
      expect(GARMENTS[i.type].slot).toBe(i.slot);
      expect(i.query).toMatch(/^Herren /);
    });
    expect(ideas.length).toBeLessThanOrEqual(3);
  });

  it('komplettes Outfit: trotzdem mind. 2 Ideen, dann ein zweites Paar einer anderen Art', () => {
    const items = [wardrobe[0], wardrobe[4], wardrobe[7], wardrobe[9]]; // Shirt, Jeans, Sneaker, Mantel
    const ideas = localBuyIdeas(items, req({ temperature: 15 }));
    expect(ideas.length).toBeGreaterThanOrEqual(2);
    const shoes = ideas.find((i) => i.slot === 'shoes');
    expect(shoes?.type).not.toBe('sneakers');
  });

  it('KI-Ideen werden geprüft: falscher Bereich, doppelte Bereiche und gleiche Art fliegen raus', () => {
    const items = [wardrobe[0], wardrobe[4], wardrobe[7]];
    const ideas = validAiIdeas(
      [
        { slot: 'shoes', type: 'sneakers', color: 'white', search: 'gleiche Art', why: 'x' },
        { slot: 'outer', type: 'sneakers', color: 'black', search: 'falsch', why: 'x' },
        { slot: 'accessory', type: 'bag', color: 'black', search: 'Herren Umhängetasche schwarz', why: 'Rundet ab.' },
        { slot: 'accessory', type: 'scarf', color: 'grey', search: 'Schal', why: 'x' },
        { slot: 'outer', type: 'jacket', color: 'nope', search: '', why: 'Wärmer.' },
      ],
      items,
      req(),
    );
    expect(ideas.map((i) => i.slot)).toEqual(['accessory', 'outer']);
    expect(ideas[0].query).toBe('Herren Umhängetasche schwarz');
    expect(COLORS[ideas[1].color]).toBeDefined();
    expect(ideas[1].query).toMatch(/^Herren Jacke/);
  });
});

describe('mit KI (Server nachgebaut)', () => {
  it('nimmt gültige KI-Outfits, ersetzt unbrauchbare durch eigene', async () => {
    let sent: { items: { id: string }[] } | null = null;
    global.fetch = (async (url: string, init?: RequestInit) => {
      expect(url).toBe('/api/closet');
      sent = JSON.parse(String(init?.body));
      return new Response(
        JSON.stringify({
          available: true,
          outfits: [
            {
              itemIds: ['i2', 'i6', 'i9'],
              title: 'Smart im Büro',
              why: 'Hellblau und Oliv sind ruhig.',
              buy: [
                {
                  slot: 'accessory',
                  type: 'bag',
                  color: 'brown',
                  search: 'Herren Aktentasche braun Leder',
                  why: 'Passt zu den Loafern.',
                },
              ],
            },
            { itemIds: ['i1', 'i99'], title: 'kaputt', why: '', buy: [] },
            { itemIds: ['i1', 'i2', 'i5'], title: 'zwei Oberteile', why: '', buy: [] },
            { itemIds: ['i4', 'i7'], title: 'ohne Schuhe', why: 'x', buy: [] },
          ],
        }),
      );
    }) as typeof fetch;
    const res = await buildClosetOutfits(wardrobe, req({ temperature: 20 }), { locale: 'de', seed: 1 });
    expect(sent!.items).toHaveLength(wardrobe.length);
    expect(JSON.stringify(sent)).not.toContain('data:image'); // keine Fotos an die KI
    expect(res.ai).toBe(true);
    expect(res.outfits).toHaveLength(3);
    expect(res.outfits[0].title).toBe('Smart im Büro');
    expect(res.outfits[0].items.map((p) => p.id).sort()).toEqual(['loafers-brown', 'shirt-sky', 'trousers-olive']);
    expect(res.outfits[0].closet?.ideas[0].query).toBe('Herren Aktentasche braun Leder');
    // KI hat die Schuhe vergessen → eigene Schuhe kommen dazu
    expect(res.outfits[1].title).toBe('ohne Schuhe');
    expect(res.outfits[1].items.some((p) => p.slot === 'shoes')).toBe(true);
    res.outfits.forEach((o) => expect(o.items.some((p) => p.slot === 'shoes')).toBe(true));
    res.outfits.forEach((o) => {
      expect(o.closet?.ideas.length).toBeGreaterThan(0);
      expect(new Set(slotsOf(o.items)).size).toBe(o.items.length);
    });
  });

  it('Server nicht erreichbar: trotzdem 3 Outfits aus dem Schrank', async () => {
    global.fetch = (async () => {
      throw new Error('offline');
    }) as typeof fetch;
    const res = await buildClosetOutfits(wardrobe, req({ temperature: 20 }), { locale: 'de', seed: 1 });
    expect(res.ai).toBe(false);
    expect(res.outfits).toHaveLength(3);
    res.outfits.forEach((o) => expect(o.items.every((p) => p.source === 'own')).toBe(true));
  });

  it('Prompt: Teile, Wetter, Budget, keine Fotos', () => {
    const text = closetPrompt({
      items: [
        {
          id: 'i1',
          name: 'Weißes Shirt',
          type: 'tshirt',
          color: 'white',
          fabrics: ['cotton'],
          warmth: 1,
          formality: 1,
          occasions: [],
        },
      ],
      request: {
        gender: 'men',
        occasion: 'date',
        styles: ['oldmoney'],
        temperature: 9,
        rain: true,
        maxBudget: 200,
        maxItemPrice: null,
      },
      locale: 'de',
      avoid: [['i1', 'i2']],
    });
    expect(text).toContain('i1: Weißes Shirt | tshirt | white');
    expect(text).toContain('9 °C, rain');
    expect(text).toContain('at most 200 € for all suggested pieces together');
    expect(text).toContain('[i1, i2]');
    expect(text).toContain('in stock right now');
  });
});

describe('Kaufempfehlungen als Shop-Teile', () => {
  beforeEach(async () => {
    resetClosetBuys();
    await AsyncStorage.clear();
  });

  const shopItem = (id: string, slot: Product['slot'], type: GarmentType, price: number, color = 'brown'): Product => ({
    ...own(id, type, color),
    slot,
    source: 'channel3',
    price,
    name: { de: `Herren ${id}`, en: `Men ${id}` },
    url: `https://shop.example/${id}`,
    imageUrl: `https://cdn.example/${id}.jpg`,
  });

  const outfit = (ideas: NonNullable<Outfit['closet']>['ideas'], patch: Partial<OutfitRequest> = {}): Outfit => ({
    id: `o-${Math.random()}`,
    title: 't',
    description: 'd',
    items: [wardrobe[0], wardrobe[4]],
    createdAt: 1,
    request: req(patch),
    generatedBy: 'demo',
    closet: { ideas },
  });

  const ideas = [
    {
      slot: 'shoes' as const,
      type: 'loafers' as GarmentType,
      color: 'brown',
      query: 'Herren Loafer braun',
      why: { de: 'a', en: 'a' },
    },
    {
      slot: 'accessory' as const,
      type: 'bag' as GarmentType,
      color: 'black',
      query: 'Herren Tasche schwarz',
      why: { de: 'b', en: 'b' },
    },
  ];

  it('nur Teile mit geprüftem Foto, im Budget, zusammen nie drüber; zweites Mal ohne neue Suche', async () => {
    let searches = 0;
    let checks = 0;
    const provider: ProductProvider = {
      id: 'channel3',
      async search(q) {
        searches++;
        if (q.slot === 'shoes')
          return [
            shopItem('loafer-teuer', 'shoes', 'loafers', 400),
            shopItem('loafer-ohne-foto', 'shoes', 'loafers', 90),
            shopItem('loafer-gut', 'shoes', 'loafers', 100),
          ];
        return [shopItem('tasche', 'accessory', 'bag', 90, 'black')];
      },
      async pickPhotos(list) {
        checks++;
        return new Map(list.map((p) => [p.id, p.id === 'loafer-ohne-foto' ? null : `${p.imageUrl}#turn-5`]));
      },
    };
    const o = outfit(ideas, { maxBudget: 180 });
    const res = await findBuys(o, provider);
    expect(res.error).toBeUndefined();
    // Loafer für 400 € liegt über dem Budget, der ohne Foto fliegt raus; Tasche (90) + Loafer (100) > 180 → Tasche fällt weg
    expect(res.picks.map((p) => p.product.id)).toEqual(['loafer-gut']);
    expect(res.picks[0].product.imageUrl).toBe('https://cdn.example/loafer-gut.jpg');
    expect(res.picks[0].product.photoOk).toBe(true);
    expect(searches).toBe(2);
    expect(checks).toBe(1);

    // anderes Outfit mit denselben Ideen (z. B. nach „Neu mischen“): kostet nichts mehr
    const again = await findBuys(outfit(ideas, { maxBudget: 180 }), provider);
    expect(again.picks.map((p) => p.product.id)).toEqual(['loafer-gut']);
    expect(searches).toBe(2);
    expect(checks).toBe(1);
  });

  it('gemerkte Kaufidee inzwischen ausverkauft: der nächste geprüfte Treffer, ohne neue Suche und ohne KI (Davin 23.12.)', async () => {
    const paid: string[] = [];
    let gone: string[] = [];
    const provider: ProductProvider = {
      id: 'channel3',
      async search() {
        paid.push('Suche');
        return ['a', 'b'].map((id) => ({ ...shopItem(`c3-${id}`, 'shoes', 'loafers', 90), source: 'channel3' as const }));
      },
      async pickPhotos(list) {
        paid.push('Foto-Prüfung');
        return new Map(list.map((p) => [p.id, p.imageUrl!]));
      },
      async stock(list) {
        return new Map(list.map((p) => [p.id, gone.includes(p.id) ? null : p]));
      },
    };
    const picked = async () => (await findBuys(outfit([ideas[0]]), provider)).picks.map((p) => p.product.id);
    const [first] = await picked();
    gone = [first];
    const [second] = await picked();
    expect([first, second].sort()).toEqual(['c3-a', 'c3-b']);
    gone = ['c3-a', 'c3-b'];
    expect(await picked()).toEqual([]);
    expect(paid).toEqual(['Suche', 'Foto-Prüfung']);
  });

  it('die ersten Treffer gibt es nicht in der eigenen Größe: die nächsten rücken nach, geprüft werden nicht mehr Fotos', async () => {
    const checked: string[] = [];
    const provider: ProductProvider = {
      id: 'channel3',
      async search() {
        return Array.from({ length: 12 }, (_, i) => ({ ...shopItem(`c3-${i}`, 'shoes', 'loafers', 90), source: 'channel3' as const }));
      },
      async pickPhotos(list) {
        checked.push(...list.map((p) => p.id));
        return new Map(list.map((p) => [p.id, p.imageUrl!]));
      },
      async stock(list) {
        return new Map(list.map((p) => [p.id, Number(p.id.slice(3)) < 6 ? null : p]));
      },
    };
    const res = await findBuys(outfit([ideas[0]]), provider);
    expect(res.picks.map((p) => p.product.id)).toEqual(['c3-6']);
    expect(checked).toEqual(['c3-6', 'c3-7', 'c3-8', 'c3-9']);
  });

  it('Produktsuche leer (402): klare Meldung, nichts gemerkt', async () => {
    const { ProductSourceError } = jest.requireActual('@/services/products/types');
    const provider: ProductProvider = {
      id: 'channel3',
      async search() {
        throw new ProductSourceError('credits', 'HTTP 402');
      },
      async pickPhotos() {
        return new Map();
      },
    };
    const res = await findBuys(outfit(ideas), provider);
    expect(res.error).toBe('credits');
    expect(res.picks).toEqual([]);
  });
});

/**
 * Davin 17.12.: „Outfits aus deinem Schrank, die Sinn ergeben“; seit 25.12. nur eigene Teile, nichts zum Kaufen.
 * Keine echten KI-Aufrufe: der Server ist hier nachgebaut.
 * @jest-environment node
 */
import { COLORS } from '@/data/catalog';
import { GARMENTS } from '@/data/garments';
import { closetPrompt } from '@/services/ai/closet.server';
import { buildClosetOutfits, closetMissing, localClosetOutfits, toggleOwn } from '@/services/closet';
import { colorsClash } from '@/utils/colorHarmony';
import {
  defaultRequest,
  emptyPreferences,
  type GarmentType,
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
  const all = [
    item('s1', 'shoes'),
    item('s2', 'shoes'),
    item('h1', 'bottom'),
    item('h2', 'bottom'),
    item('t1', 'top'),
    item('j1', 'outer'),
  ];
  const pick = (...ids: string[]) =>
    ids.reduce(
      (list, id) =>
        toggleOwn(
          list,
          all.find((w) => w.id === id)!,
          all,
        ),
      [] as string[],
    );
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
            },
            { itemIds: ['i1', 'i99'], title: 'kaputt', why: '' },
            { itemIds: ['i1', 'i2', 'i5'], title: 'zwei Oberteile', why: '' },
            { itemIds: ['i4', 'i7'], title: 'ohne Schuhe', why: 'x' },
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
    // KI hat die Schuhe vergessen → eigene Schuhe kommen dazu
    expect(res.outfits[1].title).toBe('ohne Schuhe');
    expect(res.outfits[1].items.some((p) => p.slot === 'shoes')).toBe(true);
    res.outfits.forEach((o) => expect(o.items.some((p) => p.slot === 'shoes')).toBe(true));
    res.outfits.forEach((o) => {
      expect(o.closet).toBeDefined();
      expect(o.items.every((p) => p.source === 'own')).toBe(true);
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

  it('Prompt: Teile, Wetter, Stil-Profil, nichts zum Kaufen', () => {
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
      },
      taste: { looks: ['Dark Academia'], traits: ['tweed'], colors: ['brown'], avoidColors: ['pink'] },
      locale: 'de',
      avoid: [['i1', 'i2']],
    });
    expect(text).toContain('i1: Weißes Shirt | tshirt | white');
    expect(text).toContain('9 °C, rain');
    expect(text).toContain('Never suggest anything to buy');
    expect(text).toMatch(
      /LEARNED TASTE .* styles: Dark Academia; cuts, materials and patterns: tweed; colours: \w+; dislikes colours: \w+\./,
    );
    expect(text).toContain('[i1, i2]');
  });

  it('unstimmige KI-Outfits (Trainingsjacke zu Bundfalten) weichen einer stimmigen Kombination', async () => {
    const mixed = [
      ...wardrobe,
      own('track', 'jacket', 'black', { name: { de: 'Trainingsjacke', en: 'Track jacket' } }),
      own('pleats', 'trousers', 'grey', { name: { de: 'Bundfaltenhose', en: 'Pleated trousers' } }),
    ];
    global.fetch = (async () =>
      new Response(
        JSON.stringify({ outfits: [{ itemIds: ['i1', 'i12', 'i9', 'i11'], title: 'Zufall', why: 'x' }] }),
      )) as unknown as typeof fetch;
    const res = await buildClosetOutfits(mixed, req({ temperature: 15 }), { locale: 'de', seed: 1 });
    expect(res.outfits).toHaveLength(3);
    expect(res.outfits.map((o) => o.title)).not.toContain('Zufall');
    // den Stil selbst beschrieben: dann darf die Mischung gewollt sein
    const wild = await buildClosetOutfits(mixed, req({ temperature: 15, styleText: 'Sport trifft Anzug' }), {
      locale: 'de',
      seed: 1,
    });
    expect(wild.outfits[0].title).toBe('Zufall');
  });

  it('No-Go-Farben gelten auch im Schrank immer, „trage ich nie“ nur, solange noch ein Outfit bleibt', async () => {
    const preferences = { ...emptyPreferences(), avoidColors: ['black', 'olive'] };
    const res = await buildClosetOutfits(wardrobe, req({ temperature: 20, preferences }), {
      locale: 'de',
      seed: 1,
      useAi: false,
    });
    const ids = res.outfits.flatMap((o) => o.items.map((p) => p.id));
    expect(ids).not.toContain('hoodie-black');
    expect(ids).not.toContain('trousers-olive');
    // alle Hosen verboten: lieber ein Outfit damit als gar keins
    const all = await buildClosetOutfits(
      wardrobe,
      req({ temperature: 20, preferences: { ...preferences, avoidTypes: ['jeans', 'trousers'] } }),
      { locale: 'de', seed: 1, useAi: false },
    );
    expect(all.outfits).toHaveLength(3);

    // No-Go-Farben gelten auch dann, wenn deshalb kein Outfit mehr geht (Davin 26.12.)
    const only = wardrobe
      .filter((p) => p.slot !== 'bottom')
      .concat({ ...wardrobe.find((p) => p.slot === 'bottom')!, colorHex: '#111111' });
    const none = await buildClosetOutfits(only, req({ temperature: 20, preferences }), { locale: 'de', useAi: false });
    expect(none).toMatchObject({ outfits: [], missing: ['bottom'] });
  });

  it('zuletzt gezeigte Kombinationen kommen nicht gleich wieder', async () => {
    const shown: string[] = [];
    let avoid: string[][] = [];
    for (let seed = 1; seed <= 4; seed++) {
      const { outfits } = await buildClosetOutfits(wardrobe, req({ temperature: 20 }), {
        locale: 'de',
        seed,
        useAi: false,
        avoid,
      });
      const ids = outfits.map((o) => o.items.map((p) => p.id));
      shown.push(...ids.map((list) => [...list].sort().join('|')));
      avoid = [...ids, ...avoid];
    }
    expect(new Set(shown).size).toBe(12);
  });
});

/**
 * Fehlende Produktbilder (Davin 24.12.): Schuh-Paare, die der Shop hat, werden auch geprüft; geprüfte Fotos werden in der
 * nächsten Suche wiedererkannt; schon gefundene Teile kommen dran, bevor neu gesucht wird. Bildtexte aus echten Antworten.
 * @jest-environment node
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { channel3Provider, toProduct, type C3Product } from '@/services/products/channel3.server';
import { emptyDiag, emptyReason, fulfillPlans } from '@/services/products/fulfill';
import {
  checkedVersion,
  deviceVerdicts,
  forgetVerdicts,
  knownVerdict,
  rememberVerdicts,
  resetDeviceVerdicts,
} from '@/services/products/photoVerdicts';
import { photoVerdictKey, type ProductProvider } from '@/services/products/types';
import { resetSubrequests } from '@/services/subrequests.server';
import { defaultRequest, type Product } from '@/services/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

type Shot = [type: string, text: string, main?: boolean];
/** Teil vom Shop; jede Suche hängt eine andere Nummer an die Foto-Adressen */
const raw = (id: string, shots: Shot[], search = 'A'): C3Product => ({
  id,
  title: `Teil ${id}`,
  gender: 'male',
  colors: [{ hex: '#1F2A44', percentage: 90 }],
  images: shots.map(([shot_type, alt_text, main], n) => ({
    url: `https://cdn.trychannel3.com/${id}-${n}?aid=${search}&mid=x`,
    is_main_image: !!main,
    shot_type,
    alt_text,
  })),
  offers: [
    {
      url: `https://shop.example/p/${id}`,
      domain: 'shop.example',
      price: { price: 60, currency: 'EUR' },
      availability: 'InStock',
    },
  ],
});
const shoe = (id: string, shots: Shot[], search?: string) =>
  toProduct(raw(id, shots, search), { gender: 'men', slot: 'shoes', type: 'sneakers' })!;
const top = (id: string, shots: Shot[], search?: string) =>
  toProduct(raw(id, shots, search), { gender: 'men', slot: 'top', type: 'hoodie' })!;
/** Nummern der Fotos, die geprüft werden, in dieser Reihenfolge */
const order = (p: Product) => (p.gallery ?? []).map((u) => Number(/-(\d+)\?/.exec(u)![1]));

beforeEach(async () => {
  resetSubrequests();
  resetDeviceVerdicts();
  await AsyncStorage.clear();
});

describe('welche Shop-Fotos geprüft werden', () => {
  it('Schuhe: das Paar-Foto kommt zuerst, auch wenn Channel3 es „lifestyle“ nennt', () => {
    const p = shoe('leo', [
      ['hero', 'White leather sneaker viewed from the side in isolation.', true],
      ['detail', 'Close-up of the outsole tread pattern of a white sneaker.'],
      ['lifestyle', 'A pair of white leather sneakers displayed together.'],
    ]);
    expect(order(p)).toEqual([2, 0]);
    expect(p.pairShot).toBe(true);
    // das Teil selbst bleibt unverändert: gleicher Shop, gleicher Link
    expect(p.url).toBe('https://shop.example/p/leo');
  });

  it('Schuhe: „side by side“ vor schrägen Paaren, von oben und von hinten zuletzt', () => {
    const p = shoe('cowboy', [
      ['lifestyle', 'Two white leather sneakers viewed from above.'],
      ['hero', 'Single brown leather cowboy boot on a white background.', true],
      ['lifestyle', 'Pair of brown leather cowboy boots.'],
      ['lifestyle', 'A pair of brown leather cowboy boots standing side by side.'],
    ]);
    expect(order(p).slice(0, 2)).toEqual([3, 2]);
  });

  it('nie Fotos mit Person: nicht am Fuß, nicht als „hero“ getarnt', async () => {
    const worn = shoe('worn', [
      ['hero', 'White sneaker.', true],
      ['on_model', 'A pair of white sneakers on a man.'],
      ['lifestyle', 'Man wearing a pair of white sneakers.'],
    ]);
    expect(order(worn)).toEqual([0]);
    expect(worn.pairShot).toBeUndefined();
    const shirts = [
      raw('mann', [
        ['hero', 'Man wearing a blue linen shirt by the ocean.', true],
        ['on_model', 'Back view of a man.'],
      ]),
      raw('flach', [
        ['hero', 'Man wearing a blue linen shirt.', true],
        ['hero', 'Blue linen shirt laid flat.'],
      ]),
    ];
    const fetchImpl = (async () => Response.json({ products: shirts })) as unknown as typeof fetch;
    const found = await channel3Provider({ apiKey: 'k', sharedCache: false, fetchImpl }).search({
      gender: 'men',
      slot: 'top',
      type: 'shirt',
    });
    expect(found.map((p) => [p.id, order(p)])).toEqual([['c3-flach', [1]]]);
    expect(found[0].imageUrl).toContain('flach-1');
  });

  it('der Text „from the back“ ist nur ein Hinweis: das Hauptbild wird trotzdem angesehen', () => {
    // echter Fall 24.12.: der Hoodie ist auf dem Foto von vorne zu sehen
    const p = top('hoodie', [
      ['hero', 'Black hoodie shown from the back, displayed on a hanger.', true],
      ['hero', 'Rear view of the black hoodie.'],
      ['detail', 'Close-up of the logo on the chest.'],
    ]);
    expect(order(p)).toEqual([0]);
  });

  it('Nahaufnahmen nur, wenn es sonst nichts gibt', () => {
    const hero: Shot = ['hero', 'Full view of a dark navy linen shirt on white.'];
    expect(order(top('hemd', [['hero', 'Close-up of the front collar of a navy linen shirt.', true], hero]))).toEqual([1]);
    expect(order(top('nah', [['hero', 'Close-up of a black T-shirt with a gold graphic.', true]]))).toEqual([0]);
  });
});

describe('geprüfte Fotos wiedererkennen', () => {
  const shots: Shot[] = [
    ['lifestyle', 'A pair of sneakers.'],
    ['hero', 'One sneaker.', true],
  ];

  it('gleiches Foto mit neuer Such-Nummer: bekannt, mit der heutigen Adresse und dem gemerkten Winkel', async () => {
    const before = shoe('leo', shots, 'SUCHE1');
    const after = shoe('leo', shots, 'SUCHE2');
    expect(after.gallery).not.toEqual(before.gallery);
    expect(photoVerdictKey(after)).toBe(photoVerdictKey(before));
    await rememberVerdicts([[before, `${before.gallery![0]}#turn-12`]]);
    forgetVerdicts(); // App neu gestartet
    await deviceVerdicts();
    expect(knownVerdict(after)).toBe(`${after.gallery![0]}#turn-12`);
    expect(checkedVersion(after)).toMatchObject({ imageUrl: after.gallery![0], photoOk: true });
  });

  it('ein anderes Foto oder ein anderes Teil ist nie „schon geprüft“', async () => {
    const before = shoe('leo', shots);
    await rememberVerdicts([[before, before.gallery![0]]]);
    expect(knownVerdict(shoe('leo', [['lifestyle', 'A pair of new sneakers.'], ...shots]))).toBeUndefined();
    expect(knownVerdict(shoe('mia', shots))).toBeUndefined();
  });

  it('nach 30 Tagen wird neu geprüft', async () => {
    const p = shoe('leo', shots);
    await rememberVerdicts([[p, null]]);
    const now = Date.now();
    const clock = jest.spyOn(Date, 'now');
    clock.mockReturnValue(now + 29 * 864e5);
    forgetVerdicts();
    await deviceVerdicts();
    expect(knownVerdict(p)).toBeNull();
    clock.mockReturnValue(now + 31 * 864e5);
    forgetVerdicts();
    await deviceVerdicts();
    expect(knownVerdict(p)).toBeUndefined();
    clock.mockRestore();
  });
});

describe('Outfit bauen', () => {
  const plan = {
    title: 'Look',
    description: '',
    pieces: [
      { slot: 'top' as const, type: 'hoodie' as const, query: 'Herren Hoodie schwarz', maxPrice: null },
      { slot: 'bottom' as const, type: 'jeans' as const, query: 'Herren Jeans blau', maxPrice: null },
      { slot: 'shoes' as const, type: 'sneakers' as const, query: 'Herren Sneaker weiß', maxPrice: null },
    ],
  };
  /** Shop mit 12 Teilen je Suche; good entscheidet, welches Foto die Prüfung durchlässt */
  const run = async (good: (p: Product) => boolean) => {
    const searched: string[] = [];
    const checked: string[] = [];
    const provider: ProductProvider = {
      id: 'channel3',
      search: async (q) => {
        searched.push(q.text!);
        return Array.from({ length: 12 }, (_, n) => {
          const single: Shot[] = [['hero', 'One white sneaker from the side.', true]];
          const both: Shot[] = [['lifestyle', 'A pair of white sneakers.'], ...single];
          const id = `${q.slot}${n}`;
          const p = toProduct(raw(id, q.slot === 'shoes' ? (n > 9 ? both : single) : [['hero', 'Front view.', true]]), q)!;
          return { ...p, name: { de: q.text!, en: q.text! } };
        });
      },
      pickPhotos: async (list) => {
        checked.push(...list.map((p) => p.id));
        return new Map(list.map((p) => [p.id, good(p) ? p.gallery![0] : null]));
      },
    };
    const diag = emptyDiag();
    const request = { ...defaultRequest(), gender: 'men' as const };
    const outfits = await fulfillPlans([plan], { request, provider, locale: 'de', generatedBy: 'gemini', diag });
    return { outfits, searched, checked, reason: emptyReason(diag), diag };
  };

  it('sieht erst die schon gefundenen Teile an, bevor noch einmal kostenpflichtig gesucht wird', async () => {
    const { outfits, searched } = await run((p) => !p.id.startsWith('c3-top') || p.id === 'c3-top9');
    expect(outfits[0].items.map((p) => p.id)).toContain('c3-top9');
    expect(searched).toHaveLength(3);
  });

  it('prüft Schuhe mit Paar-Foto zuerst', async () => {
    const { checked } = await run(() => true);
    expect(checked.filter((id) => id.startsWith('c3-shoes')).slice(0, 2)).toEqual(['c3-shoes10', 'c3-shoes11']);
  });

  it('sagt ehrlich, welches Teil gefehlt hat', async () => {
    const { outfits, reason, diag } = await run((p) => p.slot !== 'shoes');
    expect(outfits).toHaveLength(0);
    expect(reason).toBe('missing');
    expect(diag.missing).toEqual(['shoes']);
  });
});

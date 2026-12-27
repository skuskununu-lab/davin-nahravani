/**
 * Davin 27.12., „Schuhe tauschen“: unter den ersten vier Vorschlägen höchstens einer je Marke, sichtbar verschieden, nie der
 * jetzige oder ein doppelter, beim nächsten Öffnen andere zuerst. Zuerst zählt aber, ob ein Teil zum Outfit passt.
 */
import { GARMENTS } from '@/data/garments';
import { ratedAlternatives } from '@/services/ai/engine';
import { ADD_ITEM_ID } from '@/services/products/types';
import { rememberVerdicts, resetDeviceVerdicts } from '@/services/products/photoVerdicts';
import { lookAlike, mixBrands } from '@/services/products/variety';
import { noteShown, shownSoFar, swapChoices, swapList } from '@/services/swapOptions';
import { defaultRequest, type GarmentType, type Outfit, type OutfitRequest, type Product } from '@/services/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const HEX: Record<string, string> = { black: '#111111', white: '#F5F5F5', brown: '#6E4B36', grey: '#8A8A8A', red: '#C62828' };
let n = 0;
const piece = (type: GarmentType, brand: string, name: string, color: string, more: Partial<Product> = {}): Product =>
  ({
    id: `p${n++}`,
    slot: GARMENTS[type].slot,
    type,
    name: { de: name, en: name },
    brand,
    price: 200,
    currency: 'EUR',
    gender: 'men',
    source: 'channel3',
    photoOk: true,
    imageUrl: `https://cdn.shopify.com/${n}.jpg`,
    colorHex: HEX[color],
    colorIds: [color],
    fabrics: [],
    styles: [],
    tier: 'mid',
    formality: 3,
    warmth: 3,
    ...more,
  }) as Product;

const top = piece('sweater', 'Boden', 'Wool Sweater', 'grey');
const jeans = piece('jeans', 'Nudie', 'Straight Jeans', 'black');
const now = piece('sneakers', 'AMIRI', 'METALLIC MA-1 - Brown', 'brown', { price: 230 });
const look = (options: Product[], request: Partial<OutfitRequest> = {}, current = now): Outfit =>
  ({
    id: 'o',
    items: [top, jeans, current].filter((p, i, all) => all.findIndex((q) => q.slot === p.slot) === i || p === current),
    options: { [current.slot]: options },
    request: { ...defaultRequest(), gender: 'men', ...request },
  }) as Outfit;
const list = (options: Product[], view: Parameters<typeof swapList>[2] = {}, request: Partial<OutfitRequest> = {}) => {
  const o = look(options, request);
  return swapList(now, swapChoices(now, o), view);
};
const names = (l: Product[]) => l.map((p) => `${p.brand} ${p.name.de}`);
const brandsOf = (l: Product[]) => l.map((p) => p.brand);

// so sah Davins Liste aus: vier von AMIRI, zwei davon dasselbe Modell mit anderem Preis
const amiri = () => [
  piece('sneakers', 'AMIRI', 'MA-1 - Black', 'black', { price: 230 }),
  piece('sneakers', 'AMIRI', 'MA-1 - Black', 'black', { price: 215 }),
  piece('sneakers', 'AMIRI', 'SKYLINE - Black', 'black'),
  piece('sneakers', 'AMIRI', 'SKEL TOP LOW - White', 'white'),
];
const others = () => [
  piece('sneakers', 'KOIO', 'Capri Triple White', 'white'),
  piece('boots', 'Diemme', 'Cornaro Suede Chelsea Boot', 'brown'),
  piece('sneakers', 'Philippe Model', 'Retro Runner Suede', 'grey'),
  piece('loafers', 'Drakes', 'Penny Loafer', 'brown'),
];

beforeEach(() => resetDeviceVerdicts());

it('Davins Beispiel: vorher viermal dieselbe Marke, jetzt vier Marken und jedes Modell nur einmal', () => {
  const options = [...amiri(), ...others()];
  const before = ratedAlternatives(now, look(options)).map(({ p }) => p);
  expect(brandsOf(before.slice(0, 3))).toEqual(['AMIRI', 'AMIRI', 'AMIRI']);
  const { ready } = list(options);
  expect(new Set(brandsOf(ready.slice(0, 4))).size).toBe(4);
  expect(names(ready).filter((name) => name === 'AMIRI MA-1 - Black')).toHaveLength(1);
  // nichts geht verloren: nur das doppelte Teil fehlt
  expect(ready).toHaveLength(options.length - 1);
});

it('das jetzige Teil kommt nie vor, auch nicht mit anderem Link; es in einer anderen Farbe steht hinten', () => {
  const again = piece('sneakers', 'Amiri', 'Metallic MA-1 Sneaker Brown', 'brown', { price: 199 });
  const { ready } = list([again, amiri()[0], ...others()]);
  expect(ready.map((p) => p.id)).not.toContain(again.id);
  expect(ready.at(-1)!.brand).toBe('AMIRI');
});

it('vier fast gleiche weiße Sneaker stehen nicht nebeneinander, wenn es andere gute gibt', () => {
  const white = ['Common Projects', 'KOIO', 'Oliver Cabell', 'Axel Arigato', 'ETQ'].map((b) =>
    piece('sneakers', b, 'Leather Sneaker White', 'white'),
  );
  const { ready } = list([...white, ...others()]);
  const first = ready.slice(0, 4);
  const pairs = first.flatMap((p, i) => first.slice(0, i).map((q) => lookAlike(p, q)));
  expect(first.filter((p) => p.name.de === 'Leather Sneaker White').length).toBeLessThanOrEqual(1);
  expect(Math.max(...pairs)).toBeLessThan(1.5);
});

it('Passung geht vor Vielfalt: ein unpassender Schuh rückt nicht nach vorn, Ausgeschlossenes bleibt weg', () => {
  const suit = {
    top: { type: 'shirt', query: "men's white dress shirt" },
    shoes: { type: 'loafers', query: "men's brown leather loafers" },
  };
  const loafer = (brand: string, name: string) => piece('loafers', brand, name, 'brown');
  const current = loafer('Meermin', 'Tassel Loafer');
  const options = [
    loafer('Tricker’s', 'Penny Loafer'),
    loafer('Tricker’s', 'Horsebit Loafer'),
    piece('sneakers', 'Trailco', 'Trail Running Shoe neon', 'red'),
    piece('loafers', 'Rotmarke', 'Suede Loafer', 'red'),
  ];
  const o = {
    ...look(options, { preferences: { avoidColors: ['red'] } as OutfitRequest['preferences'] }, current),
    plan: suit,
  } as unknown as Outfit;
  const { ready } = swapList(current, swapChoices(current, o));
  expect(names(ready)).toEqual(['Tricker’s Penny Loafer', 'Tricker’s Horsebit Loafer']);
  // ohne die No-Go-Farbe: der Laufschuh ist der einzige einer anderen Marke und kommt trotzdem erst nach den passenden
  const all = {
    ...o,
    request: { ...o.request, preferences: undefined },
    options: { shoes: options.slice(0, 3) },
  } as unknown as Outfit;
  expect(names(swapList(current, swapChoices(current, all)).ready).at(-1)).toContain('Trailco');
});

it('beim nächsten Öffnen kommen zuerst andere, nach einem Tausch auch', () => {
  const options = [
    ...others(),
    ...['Santoni', 'Doucals', 'Premiata', 'Eytys'].map((b, i) =>
      piece('sneakers', b, ['Court', 'Runner', 'Slip-On', 'High Top'][i], ['white', 'grey', 'black', 'brown'][i]),
    ),
  ];
  const first = list(options, { shown: shownSoFar() }).ready;
  noteShown(now, first);
  const second = list(options, { shown: shownSoFar() }).ready;
  // der Loafer passt schlechter zur Jeans als ein schon gezeigter Sneaker, darum bleibt höchstens einer stehen
  expect(second.slice(0, 4).filter((p) => first.slice(0, 4).includes(p)).length).toBeLessThanOrEqual(1);
  expect(second).toHaveLength(first.length);
  // solange das Fenster offen ist, bleibt die Reihenfolge gleich
  expect(names(list(options, { shown: new Map() }).ready)).toEqual(names(first));
});

it('mehrere Tausche hintereinander: nie zweimal derselbe Schuh, jedes Mal vier Marken', () => {
  const options = [
    ...amiri(),
    ...others(),
    piece('sneakers', 'Santoni', 'Duo', 'black'),
    piece('boots', 'Belstaff', 'Trialmaster', 'black'),
  ];
  let current = now;
  const worn = [now.id];
  for (let i = 0; i < 4; i++) {
    const pool = [now, ...options].filter((p) => p.id !== current.id);
    const o = look(pool, {}, current);
    const { ready } = swapList(current, swapChoices(current, o), { shown: shownSoFar() });
    expect(new Set(brandsOf(ready.slice(0, 4))).size).toBe(4);
    expect(worn).not.toContain(ready[0].id);
    noteShown(current, ready);
    current = ready[0];
    worn.push(current.id);
  }
});

it('neu geprüfte Teile stehen oben; ungeprüfte: zuerst Marken, die noch nicht zu sehen sind; aus anderen Outfits zuletzt', async () => {
  const unchecked = [
    ...amiri(),
    piece('sneakers', 'Veja', 'Campo', 'white'),
    piece('boots', 'Belstaff', 'Trialmaster', 'black'),
  ].map((p) => ({ ...p, photoOk: false }));
  const checked = others();
  const { ready, open } = list([...checked, ...unchecked], { fresh: [checked[3].id], elsewhere: [checked[0]] });
  expect(ready[0]).toBe(checked[3]);
  expect(ready.at(-1)).toBe(checked[0]);
  expect(new Set(brandsOf(open.slice(0, 3)))).toEqual(new Set(['AMIRI', 'Veja', 'Belstaff']));
  expect(open).toHaveLength(unchecked.length - 1);
});

it.each([
  ['Herren', ['Timberland', 'Allbirds', 'Timberland', 'Nike'], ['G.H. Bass']],
  ['Damen', ['Allbirds', 'Nike', 'Allbirds', 'Teveo'], ['Odaje', 'G.H. Bass']],
])('nach „Weitere Schuhe prüfen“ (%s, Mac 27.12.): die neuen vorn, aber keine Marke doppelt', (_, newOnes, before) => {
  const models = ['Euro Hiker Boot', 'Tree Runner', 'Premium Boot', 'Court Vision'];
  const fresh = newOnes.map((b, i) => piece('sneakers', b, models[i], ['brown', 'grey', 'black', 'white'][i]));
  const old = before.map((b) => piece('loafers', b, 'Penny Loafer', 'brown'));
  const { ready } = list([...old, ...fresh], { fresh: fresh.map((p) => p.id) });
  expect(new Set(brandsOf(ready.slice(0, 4)))).toEqual(new Set([...newOnes, ...before.slice(0, 1)]));
  expect(ready.slice(0, 3).every((p) => fresh.includes(p))).toBe(true);
  expect(ready).toHaveLength(fresh.length + old.length);
});

it('eine andere Marke geht vor einem zweiten Paar, das kaum besser passt (Mac 27.12.: zweimal Khaite, dahinter Fendi)', () => {
  const rated = (['Khaite', 'Miu Miu', 'Biffi', 'Khaite', 'Fendi'] as const).map((b, i) => ({
    p: piece(
      'heels',
      b,
      ['Pump', 'Slingback', 'Kitten Heel', 'Stiletto', 'Block Heel'][i],
      ['black', 'brown', 'red', 'grey', 'white'][i],
    ),
    points: [5, 4.5, 3, 2.6, 1.8][i],
  }));
  const current = piece('heels', 'Heute', 'Pump', 'black');
  expect(brandsOf(swapList(current, rated).ready)).toEqual(['Khaite', 'Miu Miu', 'Biffi', 'Fendi', 'Khaite']);
  // passt die andere Marke klar schlechter als das zweite Paar, bleibt es dabei: Passung zuerst
  const far = rated.map((r, i) => ({ ...r, points: i === 4 ? -1 : r.points }));
  expect(brandsOf(swapList(current, far).ready)).toEqual(['Khaite', 'Miu Miu', 'Biffi', 'Khaite', 'Fendi']);
});

it('die Marke des jetzigen Schuhs steht einmal da, bevor eine andere zweimal kommt', () => {
  const rated = ['KOIO', 'KOIO', 'Veja', 'Santoni', 'AMIRI'].map((b, i) => ({
    p: piece('sneakers', b, ['Capri', 'Primo', 'Campo', 'Duo', 'Skyline'][i], ['white', 'black', 'grey', 'brown', 'red'][i]),
    points: 3 - i * 0.2,
  }));
  const { ready } = swapList(now, rated);
  expect(new Set(brandsOf(ready.slice(0, 4))).size).toBe(4);
});

it('schräg fotografierte Paare verdrängen keine andere Marke mehr, stark gedrehte bleiben zuletzt', async () => {
  const [a, b, c, d] = others();
  const more = [piece('sneakers', 'KOIO', 'Primo Black', 'black'), piece('sneakers', 'KOIO', 'Retro Gum', 'grey')];
  const all = [a, ...more, b, c, d];
  await rememberVerdicts([
    ...[a, ...more].map((p): [Product, string] => [p, `${p.imageUrl}#turn-10`]),
    ...[b, c].map((p): [Product, string] => [p, `${p.imageUrl}#angled`]),
  ]);
  expect(new Set(brandsOf(list(all).ready.slice(0, 3))).size).toBe(3);
});

it.each([
  ['sweater', ['Merino Roll Neck', 'Cable Knit Cardigan', 'Crew Neck', 'Polo Knit']],
  ['trousers', ['Pleated Wool Trousers', 'Slim Chino', 'Corduroy Trousers', 'Drawstring Trousers']],
  ['coat', ['Wool Overcoat', 'Trench Coat', 'Duffle Coat', 'Parka']],
  ['watch', ['Diver Watch', 'Chronograph', 'Dress Watch', 'Field Watch']],
] as [GarmentType, string[]][])('gilt für jede Kategorie: %s', (type, models) => {
  const current = piece(type, 'Heute', models[0], 'black');
  const same = models.map((m, i) => piece(type, 'Immerdieselbe', `${m} ${i}`, 'black'));
  const mixed = models.map((m, i) => piece(type, `Marke${'abcd'[i]}xx`, m, ['grey', 'brown', 'white', 'black'][i]));
  const o = { ...look([...same, ...mixed], {}, current), items: [current] } as Outfit;
  const { ready } = swapList(current, swapChoices(current, o));
  expect(new Set(brandsOf(ready.slice(0, 4))).size).toBe(4);
});

it('eigene Teile: nichts verschwindet, auch zwei gleiche T-Shirts aus dem Schrank nicht', () => {
  const own = [1, 2].map(() => piece('tshirt', '', 'T-Shirt weiß', 'white', { source: 'own' }));
  const current = piece('tshirt', '', 'T-Shirt schwarz', 'black', { source: 'own' });
  expect(
    swapList(
      current,
      own.map((p) => ({ p, points: 0 })),
    ).ready,
  ).toEqual(own);
});

it('Schuhe hinzufügen: auch das erste Teil der Liste steht zur Wahl', () => {
  const options = others();
  const adding = { ...options[0], id: ADD_ITEM_ID };
  expect(
    swapList(
      adding,
      options.map((p) => ({ p, points: 0 })),
    ).ready,
  ).toHaveLength(4);
});

it('Foto-Prüfung: höchstens zwei je Marke zuerst, die schon geprüften zählen mit', () => {
  const list = [...amiri(), ...others()];
  expect(brandsOf(mixBrands(list, 2)).slice(0, 6)).toEqual(['AMIRI', 'AMIRI', 'KOIO', 'Diemme', 'Philippe Model', 'Drakes']);
  expect(brandsOf(mixBrands(list, 2, amiri().slice(0, 2))).slice(0, 4)).toEqual(['KOIO', 'Diemme', 'Philippe Model', 'Drakes']);
  expect(mixBrands(list, 2)).toHaveLength(list.length);
});

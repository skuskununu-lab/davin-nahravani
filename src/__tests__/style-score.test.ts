import { emptyDiag, emptyReason } from '@/services/products/fulfill';
import { bestCombo, byStyle, formalityOf, pieceScore, styleBreaks, type ComboSlot, type Planned, type Wanted } from '@/services/products/styleScore';
import type { GarmentType, Product, Slot } from '@/services/types';

let n = 0;
function item(slot: Slot, type: GarmentType, name: string, colorHex: string, more: Partial<Product> = {}): Product {
  return {
    id: `p${n++}`,
    slot,
    type,
    name: { de: name, en: name },
    brand: 'Marke',
    colorHex,
    colorName: { de: '', en: '' },
    fabrics: [],
    price: 100,
    formality: 3,
    warmth: 3,
    source: 'channel3',
    ...more,
  } as unknown as Product;
}
const slot = (s: Slot, products: Product[], optional = false): ComboSlot => ({
  slot: s,
  list: products.map((p) => ({ p, points: 0 })),
  optional,
});
const NAVY = '#1F2A44';
const WHITE = '#FFFFFF';
const BLACK = '#111111';
const BROWN = '#6B4226';

describe('Stil-Regeln für echte Teile', () => {
  it('liest ab, wie schick ein Shop-Teil ist (der Shop liefert dafür keinen Wert)', () => {
    const suit = item('bottom', 'trousers', 'Anzughose aus Wolle', NAVY);
    const cargo = item('bottom', 'trousers', 'Cargo Joggers', NAVY);
    expect(formalityOf(suit)).toBeGreaterThan(formalityOf(cargo) + 1);
    // eigene Teile behalten ihren gespeicherten Wert
    expect(formalityOf({ ...cargo, source: 'own', formality: 4 } as Product)).toBe(4);
  });

  it('mischt kein schwarzes mit braunem Leder', () => {
    const top = item('top', 'shirt', 'Oxford Hemd', WHITE);
    const bag = item('accessory', 'bag', 'Ledertasche', BROWN);
    const black = item('shoes', 'loafers', 'Loafer', BLACK);
    const brown = item('shoes', 'loafers', 'Loafer', BROWN);
    const { items } = bestCombo([slot('top', [top]), slot('shoes', [black, brown]), slot('accessory', [bag])], []);
    expect(items).toContain(brown);
    expect(styleBreaks([top, bag, black])).toContain('leder');
    expect(styleBreaks(items)).toEqual([]);
  });

  it('kombiniert nicht zwei Muster, wenn es ein ruhiges Teil gibt', () => {
    const jacket = item('outer', 'jacket', 'Jacke kariert', NAVY);
    const striped = item('top', 'shirt', 'Hemd gestreift', WHITE);
    const plain = item('top', 'shirt', 'Hemd', WHITE);
    const { items } = bestCombo([slot('outer', [jacket]), slot('top', [striped, plain])], []);
    expect(items).toContain(plain);
  });

  it('bleibt im Budget, wenn eine Kombination hineinpasst', () => {
    const cheap = item('top', 'shirt', 'Hemd', WHITE, { price: 60 });
    const dear = item('top', 'shirt', 'Hemd', WHITE, { price: 300 });
    const bottom = item('bottom', 'trousers', 'Hose', NAVY, { price: 100 });
    const { items } = bestCombo(
      [{ ...slot('top', [dear, cheap]), list: [{ p: dear, points: 2 }, { p: cheap, points: 0 }] }, slot('bottom', [bottom])],
      [],
      { max: 200 },
    );
    expect(items).toContain(cheap);
  });

  it('lässt ein Pflicht-Teil nie weg, ein Accessoire nur bei echtem Stilbruch', () => {
    const top = item('top', 'shirt', 'Hemd', WHITE);
    const shoes = item('shoes', 'loafers', 'Loafer', BLACK);
    const good = item('accessory', 'bag', 'Ledertasche', BLACK);
    const bad = item('accessory', 'bag', 'Ledertasche', BROWN);
    const base = [slot('top', [top]), slot('shoes', [shoes])];
    expect(bestCombo([...base, slot('accessory', [good], true)], []).items).toHaveLength(3);
    expect(bestCombo([...base, slot('accessory', [bad], true)], []).items).toEqual([top, shoes]);
    expect(bestCombo([...base, slot('accessory', [bad])], []).items).toHaveLength(3);
  });

  it('Stil aus Fotos oder Worten: geplanter Muster-Mix und Farbblock sind kein Stilbruch (Davin 24.12.)', () => {
    const jacket = item('outer', 'jacket', 'Jacke Leopard Print', '#C1121F');
    const zebra = item('top', 'shirt', 'Hemd Zebra Muster', '#FF3EA5');
    const plain = item('top', 'shirt', 'Hemd', WHITE);
    const slots = [slot('outer', [jacket]), slot('top', [zebra, plain])];
    const planned = {
      outer: { type: 'jacket' as const, query: 'Damen Jacke Leopard rot' },
      top: { type: 'shirt' as const, query: 'Damen Hemd Zebra pink' },
    };
    // nur Knöpfe getippt: wie bisher das ruhige Teil
    expect(bestCombo(slots, []).items).toContain(plain);
    expect(styleBreaks([jacket, zebra])).toEqual(expect.arrayContaining(['muster']));
    // so geplant: das Muster gehört dazu, die Punkte zum Plan entscheiden
    expect(styleBreaks([jacket, zebra], planned)).toEqual([]);
    const byPlan = slots.map((s) => ({ ...s, list: s.list.map(({ p }) => ({ p, points: pieceScore(p, planned[p.slot as 'top'], { temperature: 15 }) })) }));
    expect(bestCombo(byPlan, [], {}, planned).items).toContain(zebra);
    // ein ungeplantes zweites Muster stört weiter
    expect(styleBreaks([jacket, zebra], { ...planned, outer: { type: 'jacket', query: 'Damen Jacke rot' }, top: { type: 'shirt', query: 'Damen Hemd pink' } })).toContain('muster');
  });

  it('kurze Stoffnamen zählen, „Lack“ steckt aber nicht in „Black“', () => {
    const wanted = { type: 'trousers' as const, query: 'Damen Hose Lack schwarz' };
    const shiny = item('bottom', 'trousers', 'Lackhose', BLACK);
    const other = item('bottom', 'trousers', 'Pants Black', BLACK);
    expect(pieceScore(shiny, wanted, { temperature: 15 })).toBeGreaterThan(pieceScore(other, wanted, { temperature: 15 }));
    const plain = item('bottom', 'trousers', 'Pants', BLACK);
    expect(pieceScore(other, wanted, { temperature: 15 })).toBe(pieceScore(plain, wanted, { temperature: 15 }));
  });

  it('nimmt nie zweimal dasselbe Teil und rechnet auch bei vielen Treffern schnell', () => {
    const many = (s: Slot, t: GarmentType) => Array.from({ length: 12 }, () => item(s, t, 'Teil', NAVY));
    const start = Date.now();
    const { items } = bestCombo(
      [slot('outer', many('outer', 'jacket')), slot('top', many('top', 'shirt')), slot('bottom', many('bottom', 'trousers')), slot('shoes', many('shoes', 'loafers')), slot('accessory', many('accessory', 'bag'), true)],
      [],
    );
    expect(new Set(items.map((p) => p.id)).size).toBe(items.length);
    expect(Date.now() - start).toBeLessThan(500);
  });

  it('ordnet Treffer nach dem Plan: Farbe und Art zuerst, keine kurze Hose für „Hose“', () => {
    const wanted = { type: 'trousers' as const, query: 'Herren Wollhose dunkelblau' };
    const shorts = item('bottom', 'trousers', 'Cargo Shorts', NAVY, { colorIds: ['navy'] } as Partial<Product>);
    const red = item('bottom', 'trousers', 'Hose', '#B3261E', { colorIds: ['red'] } as Partial<Product>);
    const right = item('bottom', 'trousers', 'Wollhose', NAVY, { colorIds: ['navy'] } as Partial<Product>);
    expect(byStyle([shorts, red, right], wanted, { temperature: 10 })[0]).toBe(right);
    // „Short Sleeve“ ist keine kurze Hose
    const shirt = item('top', 'tshirt', 'Short Sleeve Shirt', WHITE);
    expect(pieceScore(shirt, { type: 'tshirt', query: 'T-Shirt' }, { temperature: 25 })).toBeGreaterThan(-1);
  });

  it('der gelernte Geschmack entscheidet nur mit, wenn genug gelernt wurde', () => {
    const p = item('top', 'shirt', 'Hemd', NAVY, { brand: 'COS' });
    const wanted = { type: 'shirt' as const, query: 'Hemd' };
    const taste = (events: number) => ({ styles: {}, colors: {}, brands: { COS: 5 }, events }) as never;
    const plain = pieceScore(p, wanted, { temperature: null });
    expect(pieceScore(p, wanted, { temperature: null }, taste(2))).toBe(plain);
    const liked = pieceScore(p, wanted, { temperature: null }, taste(10));
    expect(liked).toBeGreaterThan(plain);
    expect(liked - plain).toBeLessThan(0.8);
  });
});

describe('das ganze Outfit zählt (Davin 26.12., Phase 8)', () => {
  const style = { typical: ['studded', 'leather'], brands: [], avoid: [] } as unknown as NonNullable<Wanted['style']>;
  const planned: Planned = {
    top: { type: 'tshirt', query: "men's t-shirt black", style },
    bottom: { type: 'trousers', query: "men's leather trousers black", style },
    shoes: { type: 'boots', query: "men's studded boots black", style },
  };
  const tee = item('top', 'tshirt', 'T-Shirt', BLACK);
  const plainPants = item('bottom', 'trousers', 'Trousers', BLACK);
  const leatherPants = item('bottom', 'trousers', 'Leather Trousers', BLACK);
  const plainBoots = item('shoes', 'boots', 'Boots', BLACK);
  const studded = item('shoes', 'boots', 'Studded Boots', BLACK);
  /** das schlichte Teil liegt für sich allein etwas vorne */
  const ahead = (s: Slot, first: Product, second: Product, by = 1): ComboSlot => ({
    ...slot(s, []),
    list: [
      { p: first, points: by },
      { p: second, points: 0 },
    ],
  });

  it('zwei Teile zeigen den gewünschten Stil, auch wenn schlichte Teile einzeln knapp vorne liegen', () => {
    const slots = [slot('top', [tee]), ahead('bottom', plainPants, leatherPants), ahead('shoes', plainBoots, studded)];
    expect(bestCombo(slots, []).items).toEqual([tee, plainPants, plainBoots]);
    expect(bestCombo(slots, [], {}, planned).items).toEqual([tee, leatherPants, studded]);
  });

  it('dafür wird aber nie ein deutlich schlechteres Teil genommen', () => {
    const slots = [slot('top', [tee]), ahead('bottom', plainPants, leatherPants, 4), slot('shoes', [studded])];
    expect(bestCombo(slots, [], {}, planned).items).toEqual([tee, plainPants, studded]);
  });
});

describe('ehrlicher Grund, wenn kein Outfit herauskommt', () => {
  it.each([
    ['search', { searches: 9, searchesFailed: 9 }],
    ['nothing', { searches: 9 }],
    ['photos', { searches: 9, found: 80, photoAsked: 4 }],
    ['photos', { searches: 9, found: 80, photoAsked: 4, photoAnswered: 1 }],
    ['few', { searches: 9, found: 80, photoAsked: 4, photoAnswered: 4 }],
    ['missing', { searches: 9, found: 80, photoAsked: 4, photoAnswered: 4, missing: ['shoes' as const] }],
    ['tooDear', { searches: 9, found: 80, photoAsked: 4, photoAnswered: 4, tooDear: true }],
  ])('%s', (reason, diag) => {
    expect(emptyReason({ ...emptyDiag(), ...diag })).toBe(reason);
  });
});

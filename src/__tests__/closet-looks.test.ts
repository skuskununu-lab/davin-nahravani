import { COLORS } from '@/data/catalog';
import { GARMENTS } from '@/data/garments';
import { closetFor, closetLooks, closetMatch, countCloset, looksWith, missingFor, withAccessory } from '@/services/closetLooks';
import { usualOccasions } from '@/services/scan';
import { emptyPreferences, type GarmentType, type Product } from '@/services/types';

function own(type: GarmentType, color: string, name: string, more: Partial<Product> = {}): Product {
  const g = GARMENTS[type];
  const formality = more.formality ?? g.formality;
  return {
    id: `own-${name}`,
    name: { de: name, en: name },
    brand: '',
    slot: g.slot,
    type,
    gender: 'unisex',
    colorName: COLORS[color].name,
    colorHex: COLORS[color].hex,
    colorIds: [color],
    fabrics: [],
    seen: [],
    warmth: g.warmth,
    formality,
    styles: [],
    occasions: usualOccasions(formality),
    price: 0,
    source: 'own',
    currency: 'EUR',
    tier: 'mid',
    shop: '',
    url: '',
    ...more,
  } as Product;
}
/** Shop-Teil: Wärme und Schick stehen dort fest auf 3, Stil und Merkmale kommen aus Name und Foto */
const shop = (type: GarmentType, color: string, name: string, more: Partial<Product> = {}): Product =>
  own(type, color, name, { id: `shop-${name}`, source: 'channel3', formality: 3, warmth: 3, occasions: [], ...more });

const tee = own('tshirt', 'white', 'Weißes T-Shirt', { styles: ['minimal', 'streetwear'] });
const hoodie = own('hoodie', 'grey', 'Grauer Hoodie', { styles: ['streetwear', 'sporty'] });
const shirt = own('shirt', 'white', 'Weißes Hemd', { styles: ['classic', 'smartcasual'] });
const jeans = own('jeans', 'denim', 'Blaue Jeans', { styles: ['classic', 'streetwear'], fabrics: ['denim'] });
const suit = own('trousers', 'charcoal', 'Anzughose', { formality: 5, seen: ['tailored'], styles: ['classic'] });
const joggers = own('trousers', 'grey', 'Jogginghose', { formality: 1, seen: ['sporty', 'drawstring'], styles: ['sporty'] });
const sneakers = own('sneakers', 'white', 'Weiße Sneaker', { styles: ['minimal', 'streetwear'] });
const loafers = own('loafers', 'black', 'Loafer', { styles: ['classic', 'smartcasual'], fabrics: ['leather'] });
const all = [tee, hoodie, shirt, jeans, suit, joggers, sneakers, loafers];
const names = (looks: Product[][]) => looks.map((l) => l.map((p) => p.name.de).join(' + '));

describe('neue Outfits mit dem eigenen Schrank (Davin 26.12., Phase 5)', () => {
  it('zählt nur Outfits, die wirklich zusammenpassen', () => {
    const elegant = looksWith(shop('sweater', 'navy', 'Fine Merino Wool Sweater', { styles: ['oldmoney'] }), all);
    // ein eleganter Pullover gehört nicht zur Jogginghose
    expect(elegant.length).toBeGreaterThan(0);
    expect(names(elegant).join()).not.toContain('Jogginghose');
    const track = looksWith(shop('trousers', 'navy', 'Track Pants', { styles: ['sporty'] }), all);
    expect(names(track).sort()).toEqual([
      'Grauer Hoodie + Track Pants + Weiße Sneaker',
      'Weißes T-Shirt + Track Pants + Weiße Sneaker',
    ]);
  });

  it('jedes Outfit ist vollständig und hat genau ein Paar Schuhe', () => {
    for (const p of [
      shop('jeans', 'black', 'Black Jeans'),
      shop('loafers', 'brown', 'Suede Loafers'),
      shop('shirt', 'sky', 'Oxford Shirt'),
    ]) {
      for (const look of looksWith(p, all)) {
        expect(look.map((x) => x.slot).sort()).toEqual(['bottom', 'shoes', 'top']);
        expect(look).toContain(p);
      }
    }
  });

  it('viele, wenige und keine passenden Teile', () => {
    const many = looksWith(shop('sneakers', 'white', 'White Leather Sneakers', { styles: ['minimal'] }), all).length;
    const few = looksWith(shop('trousers', 'black', 'Tailored Wool Dress Trousers', { styles: ['classic'] }), all).length;
    expect(many).toBeGreaterThan(few);
    expect(few).toBeGreaterThan(0);
    // nur Sportsachen im Schrank: zum Sakko passt nichts, also keine erfundene Zahl
    const sport = [
      hoodie,
      joggers,
      own('sneakers', 'black', 'Laufschuhe', { formality: 1, seen: ['sporty'], styles: ['sporty'] }),
    ];
    expect(closetMatch(shop('blazer', 'navy', 'Tailored Wool Blazer', { styles: ['classic'] }), sport)).toEqual([]);
  });

  it('keine Zahl, solange im Schrank etwas Grundlegendes fehlt', () => {
    const top = shop('tshirt', 'black', 'Black T-Shirt');
    expect(closetMatch(top, [tee, jeans])).toBeNull();
    expect(closetMatch(top, [sneakers])).toBeNull();
    expect(closetMatch(top, [])).toBeNull();
    expect(closetMatch(top, [jeans, sneakers])).toHaveLength(1);
    expect(countCloset([tee, jeans])).toBe(0);
  });

  it('zwei gleiche Teile ergeben kein zweites Outfit', () => {
    const twin = { ...jeans, id: 'own-zweite' };
    expect(looksWith(tee, [jeans, twin, sneakers])).toHaveLength(1);
    expect(countCloset([tee, jeans, twin, sneakers])).toBe(1);
  });

  it('mehr Schuhe erhöhen die Zahl des Schranks nicht', () => {
    expect(countCloset([tee, jeans, sneakers])).toBe(1);
    expect(countCloset([tee, jeans, sneakers, own('sneakers', 'black', 'Schwarze Sneaker')])).toBe(1);
    expect(countCloset([tee, hoodie, jeans, sneakers])).toBe(2);
  });

  it('zeigt genau die Outfits, die es zählt, und sagt sonst, was fehlt', () => {
    const looks = closetLooks(all);
    expect(looks).toHaveLength(countCloset(all));
    expect(new Set(names(looks)).size).toBe(looks.length);
    expect(missingFor([tee])).toEqual(['bottom', 'shoes']);
    expect(missingFor(all)).toEqual([]);
  });

  it('passt zum Wetter: Wintermantel nicht zu Shorts, Beanie nicht zu Shorts', () => {
    const summer = [tee, own('shorts', 'khaki', 'Shorts', { styles: ['streetwear'] }), sneakers];
    expect(looksWith(shop('coat', 'camel', 'Heavy Wool Winter Coat'), summer)).toEqual([]);
    expect(looksWith(shop('beanie', 'grey', 'Wool Beanie'), summer)).toEqual([]);
  });

  it('No-Go-Farben und „trage ich nie“ zählen nicht mit, und die Liste bleibt gleich, bis sich etwas ändert', () => {
    const none = emptyPreferences();
    expect(closetFor(all, none)).toEqual(all);
    expect(closetFor(all, none)).toBe(closetFor(all, { ...none }));
    const closet = closetFor(all, { ...none, avoidColors: ['white'], avoidTypes: ['jeans'] });
    expect(closet.map((p) => p.name.de)).toEqual(['Grauer Hoodie', 'Anzughose', 'Jogginghose', 'Loafer']);
  });

  it('ein Accessoire kommt nur dazu, wenn es passt', () => {
    const watch = own('watch', 'black', 'Uhr', { formality: 4 });
    expect(withAccessory([shirt, suit, loafers], [...all, watch])).toContain(watch);
    expect(withAccessory([hoodie, joggers, sneakers], [...all, watch])).not.toContain(watch);
  });

  it('auch ein großer Schrank ist schnell gerechnet', () => {
    const colors = Object.keys(COLORS);
    const big = Array.from({ length: 25 }, (_, i) =>
      all.map((p) => ({ ...p, id: `${p.id}-${i}`, colorIds: [colors[i % colors.length]] })),
    ).flat();
    const start = Date.now();
    expect(countCloset(big)).toBeGreaterThan(20);
    looksWith(shop('jeans', 'black', 'Black Jeans'), big);
    expect(Date.now() - start).toBeLessThan(3000);
  });
});

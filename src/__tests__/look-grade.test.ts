/**
 * Das ganze Outfit benoten (Davin 25.12., Phase 5 und 6): Schnitte, Sportliches zu Feinem, ein auffälliges Teil,
 * schlechte Kombinationen kommen nicht in die Anzeige, drei verschiedene Looks.
 */
import { buildSystemPrompt, guideFor } from '@/services/ai/claude-stylist.server';
import { fulfillPlans } from '@/services/products/fulfill';
import { bestCombo, lookGrade, pieceScore, styleBreaks, type Planned } from '@/services/products/styleScore';
import { defaultRequest, type GarmentType, type Product, type Slot } from '@/services/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const NAVY = '#1F2A44';
const WHITE = '#FFFFFF';
const BLACK = '#111111';
let n = 0;
const item = (slot: Slot, type: GarmentType, name: string, colorHex = NAVY, more: Partial<Product> = {}): Product => {
  // jedes Teil hat eine eigene Marke, sonst gilt es als dasselbe Teil (samePiece.ts)
  const id = `x${String.fromCharCode(97 + (n % 26))}${String.fromCharCode(97 + Math.floor(n++ / 26))}`;
  return {
    id,
    slot,
    type,
    gender: 'men',
    name: { de: name, en: name },
    brand: `M${id}`,
    colorHex,
    colorName: { de: '', en: '' },
    fabrics: [],
    styles: [],
    occasions: [],
    price: 60,
    formality: 3,
    warmth: 3,
    source: 'channel3',
    imageUrl: `https://img/${id}`,
    ...more,
  } as unknown as Product;
};
const weather = { temperature: 15 };

describe('Schnitte und Proportionen', () => {
  const wide = item('bottom', 'trousers', 'Wide Trousers');
  const slim = item('bottom', 'trousers', 'Slim Trousers');
  const open = item('bottom', 'trousers', 'Trousers');

  it('nimmt den Schnitt, den die KI geplant hat', () => {
    const score = (p: Product, query: string) => pieceScore(p, { type: 'trousers', query }, weather);
    expect(score(wide, "men's navy wide trousers")).toBeGreaterThan(score(open, "men's navy wide trousers"));
    expect(score(open, "men's navy wide trousers")).toBeGreaterThan(score(slim, "men's navy wide trousers"));
    expect(score(open, "men's navy straight trousers")).toBeGreaterThan(score(wide, "men's navy straight trousers"));
    // kein Schnitt geplant: beide sind gleich gut
    expect(score(wide, "men's navy trousers")).toBe(score(slim, "men's navy trousers"));
  });

  it('weit zu weit nur, wenn es so geplant ist', () => {
    const top = item('top', 'tshirt', 'Oversized T-Shirt', WHITE);
    const slots = [top].map((p) => ({ slot: p.slot, list: [{ p, points: 0 }], optional: false }));
    const bottoms = {
      slot: 'bottom' as const,
      list: [wide, open].map((p) => ({ p, points: p === wide ? 0.3 : 0 })),
      optional: false,
    };
    expect(bestCombo([...slots, bottoms], []).items).toContain(open);
    const street: Planned = {
      top: { type: 'tshirt', query: "men's white oversized t-shirt", calm: true },
      bottom: { type: 'trousers', query: "men's navy baggy trousers", calm: true },
    };
    expect(bestCombo([...slots, bottoms], [], {}, street).items).toContain(wide);
  });
});

it('Sportliches passt nicht zu Feinem, außer die KI plant es so', () => {
  const blazer = item('outer', 'blazer', 'Wool Blazer');
  const track = item('bottom', 'trousers', 'Track Pants', BLACK);
  expect(styleBreaks([blazer, track])).not.toEqual([]);
  const planned: Planned = {
    outer: { type: 'blazer', query: "men's navy wool blazer" },
    bottom: { type: 'trousers', query: "men's black track pants" },
  };
  expect(styleBreaks([blazer, track], planned)).toEqual([]);
  // geplant war eine normale Hose: die Trainingshose verliert schon einzeln
  const wanted = { type: 'trousers' as const, query: "men's black trousers" };
  expect(pieceScore(item('bottom', 'trousers', 'Trousers', BLACK), wanted, weather)).toBeGreaterThan(
    pieceScore(track, wanted, weather) + 1.5,
  );
});

it('zwei eigene Teile sind nie ein Stilbruch, ein gekauftes dazu schon', () => {
  const own = { source: 'own' } as Partial<Product>;
  const shirt = item('top', 'shirt', 'Hemd kariert', WHITE, own);
  const trousers = item('bottom', 'trousers', 'Hose gestreift', NAVY, own);
  expect(styleBreaks([shirt, trousers])).toEqual([]);
  expect(styleBreaks([shirt, item('outer', 'jacket', 'Jacke kariert')])).toContain('muster');
});

it('Note: wie geplant ist besser als eine zufällige Mischung', () => {
  const plan: Planned = {
    outer: { type: 'blazer', query: "men's navy wool blazer" },
    top: { type: 'shirt', query: "men's white shirt" },
    bottom: { type: 'trousers', query: "men's navy straight trousers" },
    shoes: { type: 'loafers', query: "men's black leather loafers" },
  };
  const good = [
    item('outer', 'blazer', 'Wool Blazer'),
    item('top', 'shirt', 'Shirt', WHITE),
    item('bottom', 'trousers', 'Straight Trousers'),
    item('shoes', 'loafers', 'Leather Loafers', BLACK),
  ];
  const random = [
    item('outer', 'jacket', 'Fleece Jacket', '#B3261E'),
    item('top', 'hoodie', 'Graphic Hoodie', '#2E7D32'),
    item('bottom', 'jeans', 'Baggy Jeans', '#5B7DA6'),
    item('shoes', 'boots', 'Boots', '#6B4226'),
  ];
  expect(lookGrade(good, plan, 15)).toBeGreaterThan(-0.3);
  expect(lookGrade(random, plan, 15)).toBeLessThan(-2);
});

describe('bei der Zusammenstellung', () => {
  /** Ersatz-Shop: liefert je Bereich genau diese Teile */
  const run = async (shop: Partial<Record<Slot, Product[]>>, looks: [Slot, GarmentType, string][][]) =>
    fulfillPlans(
      looks.map((l, i) => ({
        title: `Look ${i}`,
        pieces: l.map(([slot, type, query]) => ({ slot, type, query, maxPrice: null })),
      })) as never,
      {
        request: { ...defaultRequest(), gender: 'men', maxBudget: null, temperature: 15 },
        provider: {
          id: 'channel3',
          search: async (q: { slot: Slot }) => shop[q.slot] ?? [],
          pickPhotos: async (list: Product[]) => new Map(list.map((p) => [p.id, p.imageUrl!])),
        } as never,
        locale: 'de',
        generatedBy: 'gemini',
      } as never,
    );
  const look: [Slot, GarmentType, string][] = [
    ['top', 'shirt', "men's white shirt"],
    ['bottom', 'trousers', "men's navy trousers"],
    ['shoes', 'loafers', "men's black leather loafers"],
  ];
  const shoes = () => [1, 2, 3].map(() => item('shoes', 'loafers', 'Leather Loafers', BLACK));

  it('zeigt lieber zwei gute Outfits als ein drittes mit Stilbruch', async () => {
    const top = [
      item('top', 'shirt', 'Shirt', WHITE),
      item('top', 'shirt', 'Oxford Shirt', WHITE),
      item('top', 'shirt', 'Shirt kariert', '#D81B60'),
    ];
    const bottom = [
      item('bottom', 'trousers', 'Trousers'),
      item('bottom', 'trousers', 'Chinos'),
      item('bottom', 'trousers', 'Hose kariert', '#2E7D32'),
    ];
    const out = await run({ top, bottom, shoes: shoes() }, [look, look, look]);
    expect(out).toHaveLength(2);
    out.forEach((o) => expect(styleBreaks(o.items, o.plan)).toEqual([]));
    // was die KI geplant hat, steht im Outfit (zum Tauschen)
    expect(out[0].plan?.bottom).toEqual({ type: 'trousers', query: "men's navy trousers" });
  });

  it('gibt es nur ein Outfit mit Stilbruch, kommt es trotzdem: nie eine leere Seite', async () => {
    const out = await run(
      {
        top: [item('top', 'shirt', 'Shirt kariert', '#D81B60')],
        bottom: [item('bottom', 'trousers', 'Hose kariert', '#2E7D32')],
        shoes: shoes(),
      },
      [look],
    );
    expect(out).toHaveLength(1);
  });

  it('die drei Outfits wiederholen nicht dieselbe Art in derselben Farbe, wenn es etwas anderes Passendes gibt', async () => {
    const top = [1, 2, 3].map(() => item('top', 'shirt', 'Shirt', WHITE));
    const bottom = [
      item('bottom', 'trousers', 'Trousers'),
      item('bottom', 'trousers', 'Trousers'),
      item('bottom', 'trousers', 'Trousers', BLACK),
    ];
    const plain = look.map(([s, t, q]) => [s, t, s === 'bottom' ? "men's trousers" : q]) as typeof look;
    const out = await run({ top, bottom, shoes: shoes() }, [plain, plain]);
    const colors = out.map((o) => o.items.find((p) => p.slot === 'bottom')!.colorHex);
    expect(new Set(colors).size).toBe(2);
  });
});

it('die KI plant drei bewusste Richtungen im selben Aufruf und bleibt dabei im Stil', () => {
  const request = { ...defaultRequest(), styleText: 'Goth' };
  const goth = buildSystemPrompt('de', guideFor({ locale: 'de', request, message: 'Goth' } as never, request));
  for (const prompt of [buildSystemPrompt('de'), goth]) {
    expect(prompt).toContain('three deliberate readings');
    expect(prompt).toContain('another silhouette');
  }
  expect(goth).toContain('All of them stay fully in the style');
});

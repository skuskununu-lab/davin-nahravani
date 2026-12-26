/**
 * Schalter „Meinen Kleiderschrank einbeziehen“ (Davin 25.12., Phase 7). Ohne Netz und ohne KI.
 * @jest-environment node
 */
import { COLORS } from '@/data/catalog';
import { GARMENTS } from '@/data/garments';
import { buildUserText, finishPlan } from '@/services/ai/claude-stylist.server';
import { ownProducts } from '@/services/ai/demo-stylist';
import { withWardrobe, type OutfitPlan, type PlanPiece } from '@/services/ai/plan';
import type { OwnItemPayload, StylistRequestBody } from '@/services/ai/protocol';
import { wardrobeFor } from '@/services/ownPieces';
import { fulfillPlans, normalizePieces, searchesFor } from '@/services/products/fulfill';
import type { ProductProvider } from '@/services/products/types';
import {
  defaultRequest,
  emptyPreferences,
  type GarmentType,
  type OutfitRequest,
  type Product,
  type WardrobeItem,
} from '@/services/types';

const thing = (id: string, type: GarmentType, color: string, name: string, extra: Partial<WardrobeItem> = {}): WardrobeItem => ({
  id,
  name: { de: name, en: name },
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
  imageUrl: '',
  addedAt: 1,
  fit: 'regular',
  ...extra,
});

const closet = [
  thing('mein-mantel', 'coat', 'camel', 'Camel wool coat'),
  thing('meine-jeans', 'jeans', 'black', 'Black slim jeans', { fit: 'slim' }),
  thing('meine-sneaker', 'sneakers', 'white', 'White leather sneakers'),
];
const req = (patch: Partial<OutfitRequest> = {}): OutfitRequest => ({
  ...defaultRequest(),
  gender: 'men',
  temperature: 8,
  useWardrobe: true,
  ...patch,
});
const piece = (type: GarmentType, query: string): PlanPiece => ({ slot: GARMENTS[type].slot, type, query, maxPrice: 200 });
const plan = (...pieces: PlanPiece[]): OutfitPlan => ({ title: 'Look', description: '', pieces });
const body = (patch: Partial<StylistRequestBody> = {}): StylistRequestBody => ({
  locale: 'de',
  request: req(),
  wardrobe: closet as OwnItemPayload[],
  ...patch,
});

describe('was mitgeht', () => {
  it('nur mit Schalter, ohne No-Go-Farben, fest gewählte Teile und Unpassendes fürs Wetter', () => {
    expect(wardrobeFor(req({ useWardrobe: false }), closet)).toEqual([]);
    expect(wardrobeFor(req(), closet)).toHaveLength(3);
    const ids = (r: OutfitRequest) => wardrobeFor(r, closet).map((p) => p.id);
    expect(ids(req({ ownItemIds: ['meine-jeans'] }))).not.toContain('meine-jeans');
    expect(ids(req({ temperature: 26 }))).not.toContain('mein-mantel');
    expect(ids(req({ preferences: { ...emptyPreferences(), avoidColors: ['black'] } }))).not.toContain('meine-jeans');
    expect(ids(req({ exclude: ['coat', 'jeans'] }))).toEqual(['meine-sneaker']);
  });

  it('die KI bekommt die Liste nur mit Schalter, nie bei Rückfragen', () => {
    const text = buildUserText(body(), req());
    expect(text).toContain('w1: Camel wool coat | coat | Camel');
    expect(text).toContain('w2: Black slim jeans | jeans | Black | slim');
    expect(buildUserText(body({ wardrobe: undefined }), req())).not.toContain('wardrobe (optional');
    expect(buildUserText(body({ askFirst: true }), req())).not.toContain('wardrobe (optional');
  });
});

describe('Plan', () => {
  const own = ownProducts(closet as OwnItemPayload[]);
  const ids = (p: OutfitPlan) => p.pieces.map((x) => x.ownItemId ?? x.query);

  it('Nummern werden zu eigenen Teilen, höchstens zwei je Outfit, der Rest wird gekauft', () => {
    const [look] = withWardrobe(
      [plan(piece('coat', 'w1'), piece('tshirt', "men's white t-shirt"), piece('jeans', '"w2"'), piece('sneakers', 'w3'))],
      own,
      req(),
    );
    expect(ids(look)).toEqual(['mein-mantel', "men's white t-shirt", 'meine-jeans', "men's white sneakers"]);
  });

  it('eine Nummer, die es nicht gibt, wird ein normales Teil', () => {
    const [look] = withWardrobe([plan(piece('shirt', 'w99'), piece('jeans', "men's blue wide jeans"))], own, req());
    expect(ids(look)).toEqual(["men's shirt", "men's blue wide jeans"]);
  });

  it('was genau so im Schrank hängt, wird nicht noch einmal gekauft; ein anderer Schnitt schon', () => {
    const [same, other] = withWardrobe(
      [
        plan(
          piece('tshirt', "men's grey t-shirt"),
          piece('jeans', "men's black slim jeans"),
          piece('boots', "men's brown boots"),
        ),
        plan(
          piece('tshirt', "men's grey t-shirt"),
          piece('jeans', "men's black baggy jeans"),
          piece('boots', "men's brown boots"),
        ),
      ],
      own,
      req(),
    );
    expect(ids(same)).toContain('meine-jeans');
    expect(ids(other)).toContain("men's black baggy jeans");
  });

  it('ohne KI bekommt jedes Outfit möglichst ein anderes eigenes Teil', () => {
    const looks = [
      plan(piece('coat', 'Herren Mantel grau'), piece('sweater', 'Herren Pullover'), piece('jeans', 'Herren Jeans blau')),
      plan(piece('coat', 'Herren Mantel grau'), piece('sweater', 'Herren Pullover'), piece('jeans', 'Herren Jeans blau')),
    ];
    const mine = withWardrobe(looks, own, req(), true).map((l) => l.pieces.flatMap((p) => p.ownItemId ?? []));
    expect(mine.map((m) => m.length)).toEqual([1, 1]);
    expect(mine[0]).not.toEqual(mine[1]);
  });

  it('gesucht wird nur, was neu ist; nur in dem Outfit, das es nennt', async () => {
    const provider = { id: 'channel3', defer: true } as unknown as ProductProvider;
    const looks = [
      plan(
        piece('coat', 'w1'),
        piece('sweater', "men's cream sweater"),
        piece('trousers', "men's grey trousers"),
        piece('loafers', "men's brown loafers"),
      ),
      plan(
        piece('coat', "men's navy coat"),
        piece('sweater', "men's grey sweater"),
        piece('trousers', "men's navy trousers"),
        piece('boots', "men's black boots"),
      ),
    ];
    const out = { outfits: looks.map((l) => ({ title: l.title, description: '', pieces: l.pieces })) };
    const res = await finishPlan(out as never, body(), req(), provider, 'gemini');
    const [first, second] = res.deferred!.plans;
    const ctx = { request: res.request, wardrobe: own };
    expect(
      searchesFor(first, ctx)
        .map((q) => q.slot)
        .sort(),
    ).toEqual(['bottom', 'shoes', 'top']);
    expect(normalizePieces(first, ctx).find((p) => p.slot === 'outer')?.ownItemId).toBe('mein-mantel');
    expect(searchesFor(second, ctx)).toHaveLength(4);
  });
});

it('fertige Outfits: eigenes Teil neben echten Shop-Teilen, zählt nicht zum Preis, Gleiches wie im Schrank kommt nicht noch einmal', async () => {
  const own = ownProducts(closet as OwnItemPayload[]);
  const shop = (id: string, type: GarmentType, color: string, name: string, price: number): Product => ({
    ...thing(id, type, color, name, {
      occasions: ['everyday'],
      price,
      url: `https://shop.example/${id}`,
      imageUrl: `https://cdn.example/${id}.jpg`,
    }),
    source: 'channel3',
    brand: id,
  });
  const provider: ProductProvider = {
    id: 'channel3',
    async search(q) {
      if (q.slot === 'top') return [shop('pulli', 'sweater', 'cream', 'Cream knit sweater', 80)];
      if (q.slot === 'bottom') return [shop('hose', 'trousers', 'charcoal', 'Charcoal wool trousers', 90)];
      // erster Treffer: genau die weißen Sneaker aus dem Schrank
      return [
        shop('sneaker-weiss', 'sneakers', 'white', 'White leather sneakers', 90),
        shop('sneaker-braun', 'sneakers', 'brown', 'Brown suede sneakers', 90),
      ];
    },
    async pickPhotos(list) {
      return new Map(list.map((p) => [p.id, p.imageUrl!]));
    },
  };
  const plans = withWardrobe(
    [
      plan(
        piece('coat', 'w1'),
        piece('sweater', "men's cream sweater"),
        piece('trousers', "men's charcoal trousers"),
        piece('sneakers', "men's sneakers"),
      ),
    ],
    own,
    req(),
  );
  const [look] = await fulfillPlans(plans, {
    request: req(),
    provider,
    wardrobe: own,
    locale: 'de',
    generatedBy: 'gemini',
    extraShoes: false,
  });
  expect(look.items.map((p) => p.id)).toEqual(['mein-mantel', 'pulli', 'hose', 'sneaker-braun']);
  expect(look.items.filter((p) => p.source === 'own')).toHaveLength(1);
  expect(look.items.filter((p) => p.source !== 'own').every((p) => p.price > 0 && p.url)).toBe(true);
});

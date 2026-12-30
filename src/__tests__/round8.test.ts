import { CATALOG } from '@/data/catalog';
import { GARMENTS, GARMENT_TYPES } from '@/data/garments';
import { demoStylistWithProvider } from '@/services/ai/demo-stylist';
import { cheaperTwin, generateOutfits, neededSlots } from '@/services/ai/engine';
import { trendPlan } from '@/services/ai/plan';
import type { ProductProvider } from '@/services/products/types';
import { defaultRequest, emptyPreferences, type OutfitRequest, type Slot } from '@/services/types';

const req = (patch: Partial<OutfitRequest> = {}): OutfitRequest => ({ ...defaultRequest(), ...patch });

describe('Runde 8', () => {
  it('plant nur die Teile, die man braucht', () => {
    const only = (...slots: Slot[]) => GARMENT_TYPES.filter((type) => !slots.includes(GARMENTS[type].slot));
    expect(neededSlots(req({ exclude: only('shoes', 'top') }))).toEqual(['top', 'shoes']);
    const outfits = generateOutfits(req({ exclude: only('shoes') }), { seed: 2 });
    outfits.forEach((o) => expect(o.items.map((p) => p.slot)).toEqual(['shoes']));
  });

  it('Live-Plan: andere Stile pro Outfit, keine No-Gos, keine Pumps bei Herren', () => {
    const plans = trendPlan(
      req({ gender: 'men', temperature: 10, preferences: { ...emptyPreferences(), avoidTypes: ['hoodie'] } }),
      { locale: 'de', seed: 4 },
    );
    expect(plans).toHaveLength(3);
    expect(new Set(plans.map((p) => p.title)).size).toBeGreaterThan(1);
    plans.forEach((p) =>
      p.pieces.forEach((piece) => {
        expect(piece.query.startsWith('Herren ')).toBe(true);
        expect(['hoodie', 'heels', 'skirt', 'shorts']).not.toContain(piece.type);
      }),
    );
  });

  it('Live-Suche: jedes Teil wird im Internet gesucht (nicht aus einer festen Liste)', async () => {
    const queries: string[] = [];
    const fake: ProductProvider = {
      id: 'channel3',
      async search(q) {
        queries.push(q.text ?? '');
        return [0, 1, 2].map((i) => ({
          ...CATALOG.find((p) => p.slot === q.slot)!,
          id: `live-${queries.length}-${i}`,
          type: q.type!,
          source: 'channel3' as const,
          flatShot: true,
          price: 30 + i,
        }));
      },
      async pickPhotos(products) {
        return new Map(products.map((p) => [p.id, `${p.id}.jpg`]));
      },
    };
    const res = await demoStylistWithProvider({ locale: 'de', request: req({ styles: ['oldmoney'] }), seed: 1 }, fake);
    expect(res.outfits.length).toBeGreaterThan(0);
    expect(queries.some((q) => /Loafer|Chelsea/.test(q))).toBe(true);
  });

  it('Spar-Tipp ist dieselbe Art und deutlich günstiger', () => {
    const outfits = generateOutfits(req({ gender: 'men' }), { seed: 9, count: 3 });
    outfits.forEach((o) =>
      o.items.forEach((p) => {
        const twin = cheaperTwin(p, o);
        if (twin) {
          expect(twin.type).toBe(p.type);
          expect(twin.price).toBeLessThanOrEqual(p.price * 0.7);
        }
      }),
    );
  });
});

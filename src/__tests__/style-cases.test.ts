/**
 * Feste Testsammlung für Stile (Davin 25.12., Phase 9): style-cases.json, für jeden Vergleich dieselben Fälle.
 * `photo` steht so da, wie die KI ein Stilbild beschreibt. Geprüft wird also, was die App daraus macht, nicht, wie gut
 * die echte KI Bilder liest. Ohne Netz und ohne Kosten.
 * @jest-environment node
 */
import { GARMENTS } from '@/data/garments';
import { hintFor, lookOf } from '@/data/styleReading';
import { stylesNamed } from '@/data/styleLibrary';
import type { TraitId } from '@/data/traits';
import { finishPlan } from '@/services/ai/claude-stylist.server';
import { demoProvider } from '@/services/products';
import { toProduct } from '@/services/products/channel3.server';
import { fulfillPlans } from '@/services/products/fulfill';
import { samePiece } from '@/services/products/samePiece';
import { byStyle } from '@/services/products/styleScore';
import type { ProductQuery } from '@/services/products/types';
import { hitsNoGoColor } from '@/services/products/userRules';
import { learnFromLooks, topPreferences } from '@/services/taste';
import { defaultRequest, emptyPreferences, emptyTaste, normalizeRequest, type GarmentType, type Product } from '@/services/types';

import list from './style-cases.json';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

interface Case {
  id: string;
  kind: 'rare' | 'mix' | 'unknown' | 'known';
  gender: 'men' | 'women';
  /** was auf den Stilbildern zu sehen ist */
  photo?: string;
  /** Stil in eigenen Worten */
  words?: string;
  /** diese Stile muss die App erkennen, der wichtigste zuerst */
  styles: string[];
  /** diese Merkmale gehören zum Stil … */
  traits: TraitId[];
  /** … und diese nicht */
  avoid: TraitId[];
  request?: { occasion?: string; temperature?: number; maxBudget?: number; size?: string; noGo?: string[] };
  /** ein Suchtext der KI und zwei gleich teure Treffer: einer passt zum Stil, einer nicht */
  choice: { type: GarmentType; query: string; good: string; bad: string };
  /** Suchtexte der drei Outfits */
  looks: Record<string, string>[];
}
const CASES = list as unknown as Case[];

const requestOf = (c: Case) => {
  const { noGo, ...rest } = c.request ?? {};
  return normalizeRequest({
    ...defaultRequest(),
    temperature: null,
    ...rest,
    gender: c.gender,
    styleText: c.words ?? null,
    ...(noGo && { preferences: { ...emptyPreferences(), avoidColors: noGo } }),
  } as never);
};

/** wie auf dem Server: aus der Antwort der KI werden Pläne mit Stil-Angaben */
async function plansOf(c: Case) {
  const res = await finishPlan(
    {
      style: c.photo,
      outfits: c.looks.map((look, i) => ({
        title: `Look ${i + 1}`,
        description: '',
        pieces: Object.entries(look).map(([type, text]) => ({ type, query: `${c.gender}'s ${text}`, maxPrice: null })),
      })),
    } as never,
    { locale: 'de', request: requestOf(c), ...(c.photo && { images: [{ base64: 'AAAA', mimeType: 'image/jpeg' }] }) },
    requestOf(c),
    { ...demoProvider, defer: true },
    'gemini',
  );
  return res.deferred!.plans;
}

let nextId = 0;
const letters = (n: number) => String(n).replace(/\d/g, (d) => 'abcdefghij'[+d]);
function shopPiece(title: string, query: Pick<ProductQuery, 'type' | 'slot' | 'gender'>, price: number): Product {
  const id = `x${nextId++}`;
  return toProduct(
    {
      id,
      title,
      brands: [{ id, name: `Marke${letters(nextId)}` }],
      images: [{ url: `https://x/${id}.jpg`, is_main_image: true, shot_type: 'hero' }],
      offers: [{ url: `https://shop.example/${id}`, domain: 'shop', price: { price, currency: 'EUR' }, availability: 'InStock' }],
      gender: query.gender === 'women' ? 'female' : 'male',
    } as never,
    query as never,
  )!;
}

/** Laden, der zu jeder Suche auch Falsches liefert: No-Go-Farbe, falsche Größe, zu teuer, anderer Stil. Das Richtige steht hinten. */
function shop(c: Case) {
  const { noGo, maxBudget, size } = requestOf(c) as never as { noGo?: string[]; maxBudget: number | null; size?: string };
  const colors = c.request?.noGo ?? noGo ?? [];
  const other = size === 'L' ? 'S' : 'XXL';
  return {
    id: 'channel3' as const,
    async search(q: ProductQuery) {
      const text = q.text!.replace(/^(wo)?men's /, '');
      const base = (maxBudget ?? 600) * (q.slot === 'outer' ? 0.33 : q.slot === 'shoes' ? 0.25 : 0.17);
      const price = Math.min(q.maxPrice ?? Infinity, Math.max(q.minPrice ?? 0, base));
      const wrongSize = { ...shopPiece(text, q, price), sizes: { in: [other], out: [] } };
      return [
        ...colors.map((color) => shopPiece(`${text} with ${color} print`, q, price)),
        ...(size && q.slot !== 'shoes' ? [wrongSize] : []),
        shopPiece(text, q, (maxBudget ?? 600) * 2),
        shopPiece(`Neon Sequin ${q.type}`, q, price),
        shopPiece(text, q, price),
        shopPiece(text, q, price * 0.95),
        shopPiece(text, q, price * 0.9),
      ].filter((p) => p.price >= (q.minPrice ?? 0) && p.price <= (q.maxPrice ?? Infinity));
    },
    pickPhotos: async (products: Product[]) => new Map(products.map((p) => [p.id, `https://img/${p.id}`])),
  };
}

it('die Sammlung deckt seltene, gemischte, unbekannte und bekannte Stile ab', () => {
  const count = (kind: Case['kind']) => CASES.filter((c) => c.kind === kind).length;
  expect(count('rare')).toBeGreaterThanOrEqual(10);
  expect(count('mix')).toBeGreaterThanOrEqual(5);
  expect(count('unknown')).toBeGreaterThanOrEqual(3);
  expect(new Set(CASES.map((c) => c.id)).size).toBe(CASES.length);
});

describe.each(CASES)('$id', (c) => {
  const sources = { seen: c.photo, words: c.words };

  it('erkennt Stil und Merkmale', () => {
    const names = stylesNamed(
      c.photo
        ? c.photo
            .split('|')
            .map((p) => p.split(':')[0])
            .join(', ')
        : c.words!,
    ).map((s) => s.name);
    c.styles.forEach((s, i) => expect(names[i]).toContain(s));
    if (!c.styles.length) expect(names).toEqual([]);
    const hint = hintFor(sources)!;
    expect(hint.typical).toEqual(expect.arrayContaining(c.traits));
    c.avoid.forEach((t) => expect([t, hint.typical.includes(t)]).toEqual([t, false]));
  });

  it('merkt sich das Gesehene im Stil-Profil, auch einen Stil ohne bekannten Namen', () => {
    if (!c.photo) return;
    const look = lookOf(c.photo)!;
    const own = c.photo.split(':')[0];
    (c.styles.length ? c.styles : [own]).forEach((s) => expect(Object.keys(look.styles).join(' | ')).toContain(s));
    expect(Object.keys(look.colors).length).toBeGreaterThan(0);
    // zweimal gesehen: dann weiß es auch die KI in der nächsten Runde
    const known = topPreferences(learnFromLooks(learnFromLooks(emptyTaste(), look), look));
    expect(known.looks.join(' | ')).toContain(c.styles[0] ?? own);
    expect(known.traits.length).toBeGreaterThan(0);
  });

  it('nimmt das passende Teil, egal was der Shop zuerst zeigt', async () => {
    const { type, query, good, bad } = c.choice;
    const [{ style }] = await plansOf(c);
    const [right, wrong] = [good, bad].map((title) =>
      shopPiece(title, { type, slot: GARMENTS[type].slot, gender: c.gender }, 90),
    );
    const wanted = { type, query: `${c.gender}'s ${query}`, style, exactStyle: true };
    expect(byStyle([right, wrong], wanted, requestOf(c))[0].name.en).toBe(good);
    expect(byStyle([wrong, right], wanted, requestOf(c))[0].name.en).toBe(good);
  });

  it('drei ganze Outfits: im Budget, ohne No-Go-Farbe, in der Größe, nichts doppelt, nichts Stilfremdes', async () => {
    const request = requestOf(c);
    const outfits = await fulfillPlans(await plansOf(c), {
      request,
      provider: shop(c) as never,
      locale: 'de',
      generatedBy: 'gemini',
      ownStyle: true,
      exactStyle: true,
      usePlanText: true,
    });
    expect(outfits).toHaveLength(3);
    const all = outfits.flatMap((o) => o.items);
    outfits.forEach((o) => {
      expect(o.items.map((p) => p.slot)).toEqual(expect.arrayContaining(['top', 'bottom', 'shoes']));
      if (request.maxBudget) expect(o.items.reduce((sum, p) => sum + p.price, 0)).toBeLessThanOrEqual(request.maxBudget);
    });
    expect(all.filter((p) => hitsNoGoColor(p, request.preferences?.avoidColors)).map((p) => p.name.en)).toEqual([]);
    expect(
      all.filter((p) => /Sequin| print$/.test(p.name.en) && !c.looks.some((l) => Object.values(l).includes(p.name.en))),
    ).toEqual([]);
    if (request.size) expect(all.filter((p) => p.sizes && !p.sizes.in.includes(request.size!))).toEqual([]);
    all.forEach((p, i) => all.slice(i + 1).forEach((o) => expect(samePiece(p, o)).toBe(false)));
  });
});

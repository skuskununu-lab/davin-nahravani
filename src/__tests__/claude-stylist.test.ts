/**
 * Prüft die Claude-Anbindung OHNE echte Anfrage (die KI wird hier simuliert).
 * @jest-environment node
 */
import { demoProvider } from '@/services/products';
import { outfitTotal } from '@/services/products/budget';
import { defaultRequest, type OutfitRequest, type Product } from '@/services/types';

const mockParse = jest.fn();
const mockCreate = jest.fn();

jest.mock('@anthropic-ai/sdk', () => {
  class APIError extends Error {
    status = 500;
  }
  class AuthenticationError extends APIError {}
  class RateLimitError extends APIError {}
  class Anthropic {
    static APIError = APIError;
    static AuthenticationError = AuthenticationError;
    static RateLimitError = RateLimitError;
    beta = { messages: { parse: mockParse, create: mockCreate } };
  }
  return { __esModule: true, default: Anthropic };
});

// eslint-disable-next-line import/first
import { buildSystemPrompt, claudeStylist, RESEARCH_PROMPT } from '@/services/ai/claude-stylist.server';

function updated(patch: Partial<Record<string, unknown>> = {}) {
  return {
    gender: 'women',
    occasion: null,
    styles: [],
    priceLevel: null,
    maxBudget: null,
    maxItemPrice: null,
    temperature: null,
    rain: false,
    fabrics: [],
    colors: [],
    ...patch,
  };
}

const piece = (type: string, query: string, maxPrice: number | null = null) => ({ type, query, maxPrice });

function planned(outfits: { title: string; pieces: ReturnType<typeof piece>[] }[], patch = {}, extra = {}) {
  return {
    stop_reason: 'end_turn',
    parsed_output: {
      reply: 'Hier sind drei Looks!',
      suggestions: ['Wärmer', 'Günstiger'],
      updatedRequest: updated(patch),
      outfits: outfits.map((o) => ({ description: `${o.title} passt.`, ...o })),
      ...extra,
    },
  };
}

beforeEach(() => {
  mockParse.mockReset();
  mockCreate.mockReset();
});

it('plant Outfits, sucht echte Teile dazu und nutzt claude-opus-5-5 mit Fallback', async () => {
  mockParse.mockResolvedValue(
    planned(
      [
        {
          title: 'Büro klassisch',
          pieces: [
            piece('tshirt', 'Damen T-Shirt koralle Baumwolle'),
            piece('trousers', 'Damen Stoffhose schwarz'),
            piece('loafers', 'Damen Loafer braun Leder'),
          ],
        },
        {
          title: 'Büro warm',
          pieces: [
            piece('sweater', 'Damen Pullover creme Wolle'),
            piece('trousers', 'Damen Stoffhose grau'),
            piece('boots', 'Damen Stiefeletten schwarz'),
          ],
        },
        {
          title: 'Büro modern',
          pieces: [
            piece('blazer', 'Damen Blazer marine'),
            piece('tshirt', 'Damen T-Shirt weiß'),
            piece('jeans', 'Damen Jeans'),
            piece('sneakers', 'Damen Sneaker weiß'),
          ],
        },
      ],
      { occasion: 'office', styles: ['classic'] },
    ),
  );

  const res = await claudeStylist({ locale: 'de', request: defaultRequest(), message: 'fürs Büro' }, demoProvider);

  expect(res.mode).toBe('claude');
  expect(res.reply).toBe('Hier sind drei Looks!');
  expect(res.suggestions).toEqual(['Wärmer', 'Günstiger']);
  expect(res.request.occasion).toBe('office');
  expect(res.outfits).toHaveLength(3);
  expect(res.outfits[0].title).toBe('Büro klassisch');
  expect(res.outfits[0].description).toBe('Büro klassisch passt.');
  res.outfits.forEach((o) => {
    expect(o.generatedBy).toBe('claude');
    const slots = o.items.map((p) => p.slot);
    expect(slots).toEqual(expect.arrayContaining(['top', 'bottom', 'shoes']));
    expect(new Set(slots).size).toBe(slots.length); // ein Teil pro Bereich
  });
  // Die Suchtexte steuern die Auswahl: korallenes T-Shirt, Wollpullover
  expect(res.outfits[0].items.find((p) => p.slot === 'top')?.colorName.de).toBe('Koralle');
  expect(res.outfits[1].items.find((p) => p.slot === 'top')?.fabrics).toContain('wool');

  const call = mockParse.mock.calls[0][0];
  expect(call.model).toBe('claude-opus-5-5');
  expect(call.fallbacks).toBe('default');
  expect(call.betas).toContain('server-side-fallback-2026-07-01');
});

it('Herren im Chat schlägt Damen im Formular – keine Absätze, kein Rock, Budget hart', async () => {
  // Die KI macht absichtlich Fehler: bleibt bei "women", plant Pumps und viel zu teure Teile
  mockParse.mockResolvedValue(
    planned(
      [
        {
          title: 'A',
          pieces: [
            piece('coat', 'Mantel camel', 4000),
            piece('sweater', 'Pullover', 2000),
            piece('trousers', 'Hose', 1500),
            piece('heels', 'Pumps schwarz', 900),
          ],
        },
        {
          title: 'B',
          pieces: [
            piece('shirt', 'Hemd weiß'),
            piece('skirt', 'Rock'),
            piece('trousers', 'Hose grau'),
            piece('loafers', 'Loafer'),
          ],
        },
        {
          title: 'C',
          pieces: [piece('tshirt', 'T-Shirt'), piece('jeans', 'Jeans'), piece('sneakers', 'Sneaker')],
        },
      ],
      { gender: 'women', priceLevel: 'luxury' },
    ),
  );
  const form: OutfitRequest = {
    ...defaultRequest(),
    gender: 'women',
    budget: 'luxury',
    temperature: 8,
  };

  const res = await claudeStylist(
    {
      locale: 'de',
      request: form,
      message: 'Ich will ein Herren-Outfit für 300 €',
    },
    demoProvider,
  );

  expect(res.request.gender).toBe('men');
  expect(res.request.maxBudget).toBe(300);
  expect(res.outfits.length).toBeGreaterThan(0);
  const all = res.outfits.flatMap((o) => o.items);
  expect(all.every((p) => p.gender === 'men' || p.gender === 'unisex')).toBe(true);
  expect(all.some((p) => p.type === 'heels' || p.type === 'skirt')).toBe(false);
  res.outfits.forEach((o) => {
    expect(outfitTotal(o.items)).toBeLessThanOrEqual(300);
    expect(o.budget?.ok).toBe(true);
  });
});

it('Budget pro Teil aus dem Chat gilt für jedes Teil', async () => {
  mockParse.mockResolvedValue(
    planned([
      {
        title: 'A',
        pieces: [piece('sweater', 'Pullover', 900), piece('jeans', 'Jeans', 900), piece('sneakers', 'Sneaker', 900)],
      },
    ]),
  );
  const res = await claudeStylist(
    {
      locale: 'de',
      request: defaultRequest(),
      message: 'max 80 Euro pro Teil',
    },
    demoProvider,
  );
  expect(res.request.maxItemPrice).toBe(80);
  res.outfits.flatMap((o) => o.items).forEach((p) => expect(p.price).toBeLessThanOrEqual(80));
});

it('schickt Referenzfotos und Fotos eigener Teile als Bilder mit', async () => {
  mockParse.mockResolvedValue(
    planned([
      {
        title: 'X',
        pieces: [piece('sweater', 'Pullover'), piece('sneakers', 'Sneaker')],
      },
    ]),
  );
  const own: Product = {
    id: 'own-jeans',
    name: { de: 'Meine Jeans', en: 'My jeans' },
    brand: '',
    slot: 'bottom',
    type: 'jeans',
    gender: 'unisex',
    colorName: { de: 'Denim-Blau', en: 'Denim blue' },
    colorHex: '#4C6C92',
    fabrics: ['denim'],
    warmth: 3,
    formality: 2,
    styles: [],
    occasions: ['everyday'],
    price: 0,
    currency: 'EUR',
    tier: 'mid',
    shop: '',
    url: '',
    source: 'own',
  };
  const res = await claudeStylist(
    {
      locale: 'de',
      request: { ...defaultRequest(), ownItemIds: ['own-jeans'] },
      images: [{ base64: 'AAAA', mimeType: 'image/png' }],
      ownItems: [{ ...own, fit: 'slim', imageBase64: 'BBBB' }],
    },
    demoProvider,
  );
  const content = mockParse.mock.calls[0][0].messages[0].content;
  expect(content).toContainEqual({
    type: 'image',
    source: { type: 'base64', media_type: 'image/png', data: 'AAAA' },
  });
  expect(content).toContainEqual({
    type: 'image',
    source: { type: 'base64', media_type: 'image/jpeg', data: 'BBBB' },
  });
  expect(content.at(-1).text).toContain('own-jeans');
  // das eigene Teil ist im Outfit, und es wurde keine zweite Hose gesucht
  expect(res.outfits[0].items.filter((p) => p.slot === 'bottom').map((p) => p.id)).toEqual(['own-jeans']);
});

it('stellt beim eigenen Teil erst Fragen (askFirst)', async () => {
  mockParse.mockResolvedValue({
    stop_reason: 'end_turn',
    parsed_output: {
      reply: 'Wofür willst du die Jacke tragen?',
      suggestions: ['Alltag', 'Büro'],
      updatedRequest: updated(),
      outfits: [],
    },
  });
  const res = await claudeStylist({ locale: 'de', request: defaultRequest(), askFirst: true }, demoProvider);
  expect(res.outfits).toEqual([]);
  expect(res.reply).toContain('Wofür');
  expect(res.suggestions).toEqual(['Alltag', 'Büro']);
});

it('wirft bei Ablehnung, damit die Demo-KI einspringt', async () => {
  mockParse.mockResolvedValue({ stop_reason: 'refusal', parsed_output: null });
  await expect(claudeStylist({ locale: 'de', request: defaultRequest() }, demoProvider)).rejects.toThrow();
});

it('erkennt bei Referenzfotos erst den Style (mit Websuche) und plant dann damit', async () => {
  mockCreate.mockResolvedValue({
    stop_reason: 'end_turn',
    content: [{ type: 'text', text: 'German rap streetwear: Trainingsjacke, Baggy Jeans, Rahmen-Sonnenbrille.' }],
  });
  mockParse.mockResolvedValue(
    planned([
      {
        title: 'X',
        pieces: [piece('jacket', 'Herren Trainingsjacke'), piece('jeans', 'Herren Baggy Jeans'), piece('sneakers', 'Sneaker')],
      },
    ]),
  );
  await claudeStylist(
    { locale: 'de', request: { ...defaultRequest(), gender: 'men' }, images: [{ base64: 'AAAA', mimeType: 'image/png' }] },
    demoProvider,
  );
  const research = mockCreate.mock.calls[0][0];
  expect(research.tools[0]).toMatchObject({ type: 'web_search_20260318', max_uses: 2 });
  expect(research.messages[0].content).toContainEqual({
    type: 'image',
    source: { type: 'base64', media_type: 'image/png', data: 'AAAA' },
  });
  const content = mockParse.mock.calls[0][0].messages[0].content;
  expect(content.some((c: { text?: string }) => c.text?.includes('German rap streetwear'))).toBe(true);
  expect(content.at(-1).text).toContain('Plan exactly 3 outfits');
  expect(mockParse.mock.calls[0][0].tools).toBeUndefined();
});

it('ohne Fotos und ohne Nachricht keine Websuche (spart Kosten)', async () => {
  mockParse.mockResolvedValue(
    planned([{ title: 'X', pieces: [piece('sweater', 'Pullover'), piece('jeans', 'Jeans'), piece('sneakers', 'Sneaker')] }]),
  );
  await claudeStylist({ locale: 'de', request: defaultRequest() }, demoProvider);
  expect(mockCreate).not.toHaveBeenCalled();
});

describe('Stylisten-Wissen im Prompt', () => {
  it('enthält Farb-, Proportions- und Schuhregeln sowie die aktuellen Trends', () => {
    const prompt = buildSystemPrompt('de', 'channel3');
    expect(prompt).toMatch(/COLOURS/);
    expect(prompt).toMatch(/PROPORTIONS/);
    expect(prompt).toMatch(/SHOES MATCH THE OUTFIT/);
    expect(prompt).toMatch(/TRENDS AUTUMN\/WINTER 2026\/27/);
    expect(RESEARCH_PROMPT).toMatch(/palette/);
    expect(RESEARCH_PROMPT).toMatch(/proportions/);
  });
});

it('verlangt deutsche Outfit-Titel, wenn die App auf Deutsch ist (Davin 20.12.)', () => {
  expect(buildSystemPrompt('de', 'channel3')).toContain('The "title" too must be German');
  expect(buildSystemPrompt('en', 'channel3')).not.toContain('must be German');
});

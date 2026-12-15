/**
 * Prüft die Claude-Anbindung OHNE echte Anfrage (die KI wird hier simuliert).
 * @jest-environment node
 */
import { CATALOG } from '@/data/catalog';
import { defaultRequest } from '@/services/types';

const mockParse = jest.fn();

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
    beta = { messages: { parse: mockParse } };
  }
  return { __esModule: true, default: Anthropic };
});

// eslint-disable-next-line import/first
import { claudeStylist } from '@/services/ai/claude-stylist.server';

const women = CATALOG.filter((p) => p.gender !== 'men');
const pick = (slot: string, i = 0) => women.filter((p) => p.slot === slot)[i].id;

beforeEach(() => mockParse.mockReset());

it('baut Outfits nur aus echten Produkt-IDs', async () => {
  mockParse.mockResolvedValue({
    stop_reason: 'end_turn',
    parsed_output: {
      reply: 'Hier sind drei Looks!',
      updatedRequest: { ...defaultRequest(), occasion: 'office', styles: ['classic'] },
      outfits: [
        { title: 'Look A', description: 'A', productIds: [pick('top'), pick('bottom'), pick('shoes')] },
        { title: 'Look B', description: 'B', productIds: [pick('top', 1), pick('bottom', 1), pick('shoes', 1), 'gibt-es-nicht'] },
        { title: 'Look C', description: 'C', productIds: ['erfunden-1', 'erfunden-2'] },
      ],
    },
  });

  const res = await claudeStylist({ locale: 'de', request: defaultRequest(), message: 'fürs Büro' });

  expect(res.mode).toBe('claude');
  expect(res.reply).toBe('Hier sind drei Looks!');
  expect(res.request.occasion).toBe('office');
  // Look C hat keine gültigen Teile und fällt weg, die erfundene ID in Look B auch
  expect(res.outfits).toHaveLength(2);
  expect(res.outfits[1].items).toHaveLength(3);
  expect(res.outfits.every((o) => o.generatedBy === 'claude')).toBe(true);

  const call = mockParse.mock.calls[0][0];
  expect(call.model).toBe('claude-opus-5-5');
  expect(call.fallbacks).toBe('default');
  const text = call.messages[0].content.at(-1).text as string;
  expect(text).toContain(pick('top'));
});

it('schickt Referenzfotos als Bilder mit', async () => {
  mockParse.mockResolvedValue({
    stop_reason: 'end_turn',
    parsed_output: {
      reply: 'ok',
      updatedRequest: defaultRequest(),
      outfits: [{ title: 'X', description: 'Y', productIds: [pick('top'), pick('bottom'), pick('shoes')] }],
    },
  });
  await claudeStylist({
    locale: 'de',
    request: defaultRequest(),
    images: [{ base64: 'AAAA', mimeType: 'image/png' }],
  });
  const content = mockParse.mock.calls[0][0].messages[0].content;
  expect(content[0]).toEqual({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } });
});

it('wirft bei Ablehnung, damit die Demo-KI einspringt', async () => {
  mockParse.mockResolvedValue({ stop_reason: 'refusal', parsed_output: null });
  await expect(claudeStylist({ locale: 'de', request: defaultRequest() })).rejects.toThrow();
});

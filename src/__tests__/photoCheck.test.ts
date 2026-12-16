/**
 * Foto-Prüfung für „Ausgelegt“ – ohne echte Anfrage, fetch wird simuliert.
 * @jest-environment node
 */
import { PHOTO_PROMPT, pickPhotos } from '@/services/ai/photoCheck.server';
import { CATALOG } from '@/data/catalog';
import type { Product } from '@/services/types';

const fetchMock = jest.fn();
beforeEach(() => {
  process.env.GEMINI_API_KEY = 'test';
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});
afterAll(() => {
  delete process.env.GEMINI_API_KEY;
});

const product = (id: string, gallery: string[]): Product => ({ ...CATALOG[0], id, source: 'channel3', gallery });
const image = () => new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/webp' } });
const gemini = (results: unknown) =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ results }) }] } }] }));

it('verlangt nur das Teil, ausgelegt, ohne Model – und Schuhe als Paar', () => {
  expect(PHOTO_PROMPT).toMatch(/NO person/);
  expect(PHOTO_PROMPT).toMatch(/BOTH shoes/);
});

it('gibt pro Teil das passende Foto zurück oder null, wenn keins passt', async () => {
  fetchMock.mockImplementation(async (url: string) =>
    url.includes('generativelanguage')
      ? gemini([
          { product: 0, photo: 1 },
          { product: 1, photo: -1 },
        ])
      : image(),
  );
  const found = await pickPhotos([product('a', ['https://img/a1', 'https://img/a2']), product('b', ['https://img/b1'])]);
  expect(found?.get('a')).toBe('https://img/a2');
  expect(found?.get('b')).toBeNull();
  const body = JSON.parse(fetchMock.mock.calls.find(([u]) => String(u).includes('generativelanguage'))[1].body);
  expect(body.contents[0].parts.filter((p: { inline_data?: unknown }) => p.inline_data)).toHaveLength(3);
});

it('ohne Antwort von Gemini: keine Prüfung (null), damit trotzdem Outfits kommen', async () => {
  fetchMock.mockImplementation(async (url: string) =>
    url.includes('generativelanguage') ? new Response('busy', { status: 503 }) : image(),
  );
  expect(await pickPhotos([product('a', ['https://img/a1'])])).toBeNull();
});

it('kommt der Server nicht an ein Bild, holt Gemini es selbst über die Adresse', async () => {
  fetchMock.mockImplementation(async (url: string) =>
    url.includes('generativelanguage') ? gemini([{ product: 0, photo: 0 }]) : new Response('no', { status: 403 }),
  );
  const found = await pickPhotos([product('a', ['https://img/a1'])]);
  expect(found?.get('a')).toBe('https://img/a1');
  const body = JSON.parse(fetchMock.mock.calls.find(([u]) => String(u).includes('generativelanguage'))[1].body);
  expect(body.contents[0].parts).toContainEqual({ file_data: { mime_type: 'image/webp', file_uri: 'https://img/a1' } });
});

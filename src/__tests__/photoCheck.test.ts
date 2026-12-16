/**
 * Foto-Prüfung für „Ausgelegt“ – ohne echte Anfrage, fetch wird simuliert.
 * @jest-environment node
 */
import { resetSubrequests } from '@/services/subrequests.server';
import { PHOTO_PROMPT, pickPhotos } from '@/services/ai/photoCheck.server';
import { CATALOG } from '@/data/catalog';
import type { Product } from '@/services/types';

beforeEach(() => resetSubrequests());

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
  expect(PHOTO_PROMPT).toMatch(/ONLY seen from the front/);
  expect(PHOTO_PROMPT).toMatch(/NEVER from directly above/);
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
  // Gemini lädt die Fotos selbst (der Server darf nur wenige Abrufe machen)
  expect(body.contents[0].parts.filter((p: { file_data?: unknown }) => p.file_data)).toHaveLength(3);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('ohne Antwort von Gemini: keine Prüfung (null), damit trotzdem Outfits kommen', async () => {
  fetchMock.mockImplementation(async (url: string) =>
    url.includes('generativelanguage') ? new Response('busy', { status: 503 }) : image(),
  );
  expect(await pickPhotos([product('a', ['https://img/a1'])])).toBeNull();
});

it('Schuhe nur von vorne: ein Foto von oben oder von der Seite passt nicht (Regeln 6j/6k)', async () => {
  fetchMock.mockImplementation(async (url: string) =>
    url.includes('generativelanguage')
      ? gemini([
          { product: 0, photo: 0, view: 'top', toeToHeel: true },
          { product: 1, photo: 0, view: 'front', toeToHeel: true }, // „von vorne“, aber ganze Länge zu sehen → von oben
          { product: 2, photo: 1, view: 'front', toeToHeel: false },
        ])
      : image(),
  );
  const shoe = (id: string) => ({
    ...product(id, ['https://img/' + id + '1', 'https://img/' + id + '2']),
    slot: 'shoes' as const,
    type: 'loafers' as const,
  });
  const found = await pickPhotos([shoe('a'), shoe('b'), shoe('c')]);
  expect(found?.get('a')).toBeNull();
  expect(found?.get('b')).toBeNull();
  expect(found?.get('c')).toBe('https://img/c2');
});

it('Tageslimit eines Modells aufgebraucht: das nächste Gratis-Modell prüft, das volle wird übersprungen', async () => {
  fetchMock.mockImplementation(async (url: string) =>
    url.includes('gemini-3.8-flash:') ? new Response('quota', { status: 429 }) : gemini([{ product: 0, photo: 0 }]),
  );
  const first = await pickPhotos([product('a', ['https://img/a1'])]);
  expect(first?.get('a')).toBe('https://img/a1');
  const models = fetchMock.mock.calls.map(([u]) => String(u).match(/models\/([^:]+):/)?.[1]);
  expect(models).toEqual(['gemini-3.8-flash', 'gemini-3.6-flash']);
  fetchMock.mockClear();
  resetSubrequests();
  await pickPhotos([product('b', ['https://img/b1'])]);
  expect(fetchMock.mock.calls.map(([u]) => String(u).match(/models\/([^:]+):/)?.[1])).toEqual(['gemini-3.6-flash']);
});

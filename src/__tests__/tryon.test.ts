/**
 * „Am Model“ mit Googles Bild-KI: nur auf Tippen, Produktfotos gehen als Adressen mit.
 * @jest-environment node
 */
import { POST } from '@/app/api/tryon+api';
import { findImage, tryOnPrompt } from '@/services/tryon/geminiTryOn.server';
import { APP_HEADER, APP_TOKEN, DEVICE_HEADER } from '@/services/appAccess';
import { resetQuotaMemory } from '@/services/quota.server';

const realFetch = global.fetch;
afterEach(() => {
  resetQuotaMemory();
  global.fetch = realFetch;
  delete process.env.GEMINI_API_KEY;
  delete process.env.FASHN_API_KEY;
});

const APP_HEADERS = { [APP_HEADER]: APP_TOKEN, [DEVICE_HEADER]: 'test-device-1' };
const ask = (body: unknown) =>
  POST(new Request('http://x/api/tryon', { method: 'POST', headers: APP_HEADERS, body: JSON.stringify(body) }));
const items = [
  { src: 'https://cdn.trychannel3.com/top.webp', slot: 'top', label: 'Herren Zopfpullover (Cream)' },
  { src: 'https://cdn.trychannel3.com/hose.jpg', slot: 'bottom', label: 'Herren Straight Jeans (Denim)' },
  { src: 'https://cdn.trychannel3.com/schuh.webp', slot: 'shoes', label: 'Herren Loafer (Brown)' },
  { src: 'file:///handy/eigenes.jpg', slot: 'head' },
];

it('ohne Schlüssel: nicht eingerichtet, kein Abruf', async () => {
  global.fetch = jest.fn() as unknown as typeof fetch;
  const res = await ask({ items, gender: 'men' });
  expect(res.status).toBe(501);
  expect(global.fetch).not.toHaveBeenCalled();
});

it('schickt Produktfotos als Adressen an die Bild-KI und gibt das Foto zurück', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  const fetchMock = jest.fn(
    async (_url: string, _init?: RequestInit) =>
      new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: 'QUJD' } }] } }] }),
      ),
  );
  global.fetch = fetchMock as unknown as typeof fetch;
  const res = await ask({ items, gender: 'men', age: 28 });
  expect(await res.json()).toMatchObject({ image: 'data:image/png;base64,QUJD', quota: { kind: 'model' } });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toMatch(/gemini-nano-banana-3:generateContent$/);
  const body = JSON.parse(String(init?.body));
  const parts = body.contents[0].parts;
  // eigenes Foto (file://) geht nicht mit, nur die 3 Shop-Fotos
  expect(parts.filter((p: { file_data?: unknown }) => p.file_data)).toHaveLength(3);
  expect(parts[0].text).toMatch(/28-year-old man/);
  expect(body.generationConfig.responseModalities).toEqual(['IMAGE']);
});

it('nimmt die Interactions-API, wenn generateContent das Modell nicht kennt', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  const fetchMock = jest
    .fn()
    .mockResolvedValueOnce(new Response('not found', { status: 404 }))
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          steps: [{ type: 'model_output', content: [{ type: 'image', data: 'WFla', mime_type: 'image/jpeg' }] }],
        }),
      ),
    );
  global.fetch = fetchMock as unknown as typeof fetch;
  const res = await ask({ items, gender: 'women' });
  expect(await res.json()).toMatchObject({ image: 'data:image/jpeg;base64,WFla' });
  expect(fetchMock.mock.calls[1][0]).toMatch(/\/v1beta\/interactions$/);
});

it('schickt eigene Kleiderschrank-Teile als Foto-Daten mit', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  const fetchMock = jest.fn(
    async (_url: string, _init?: RequestInit) =>
      new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: 'QUJD' } }] } }] }),
      ),
  );
  global.fetch = fetchMock as unknown as typeof fetch;
  await ask({
    items: [...items.slice(0, 2), { src: 'data:image/jpeg;base64,/9j/EIGEN', slot: 'shoes', label: 'Meine Boots' }],
    gender: 'men',
  });
  const parts = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).contents[0].parts;
  expect(parts[3]).toEqual({ inline_data: { mime_type: 'image/jpeg', data: '/9j/EIGEN' } });
  expect(parts[0].text).toMatch(/3\. shoes: Meine Boots/);
});

it('bei einem Fehler (z. B. 400) kein zweiter, evtl. bezahlter Versuch', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  const fetchMock = jest.fn(async () => new Response('bad', { status: 400 }));
  global.fetch = fetchMock as unknown as typeof fetch;
  const res = await ask({ items, gender: 'men' });
  expect(res.status).toBe(502);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('meldet einen Fehler, wenn kein Bild zurückkommt', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  global.fetch = jest.fn(async () => new Response(JSON.stringify({ candidates: [] }))) as unknown as typeof fetch;
  const res = await ask({ items, gender: 'women' });
  expect(res.status).toBe(502);
});

it('Prompt: genau diese Teile, nichts dazu erfinden', () => {
  const text = tryOnPrompt(items.slice(0, 3), 'women', null);
  expect(text).toMatch(/woman/);
  expect(text).toMatch(/EXACTLY these 3 products/);
  expect(text).toMatch(/Do not add any other clothing/);
  expect(findImage({ a: [{ b: { type: 'image', data: 'x', mime_type: 'image/png' } }] })).toEqual({
    data: 'x',
    mime: 'image/png',
  });
});

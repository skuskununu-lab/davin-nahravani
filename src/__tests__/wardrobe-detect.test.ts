/**
 * Kleiderschrank: „KI erkennt dein Teil“ läuft auch mit Gemini (Davin nutzt Gemini statt Claude).
 * @jest-environment node
 */
import { POST } from '@/app/api/wardrobe-detect+api';
import { APP_HEADER, APP_TOKEN, DEVICE_HEADER } from '@/services/appAccess';

const detection = {
  type: 'coat',
  color: 'camel',
  fabrics: ['wool'],
  fit: 'regular',
  occasions: ['office', 'everyday'],
  seasons: ['autumn', 'winter'],
  nameDe: 'Camel Wollmantel',
  nameEn: 'Camel wool coat',
};

const realFetch = global.fetch;
afterEach(() => {
  global.fetch = realFetch;
  delete process.env.GEMINI_API_KEY;
});

const APP_HEADERS = { [APP_HEADER]: APP_TOKEN, [DEVICE_HEADER]: 'test-device-1' };
const ask = (body: unknown) =>
  POST(new Request('http://x/api/wardrobe-detect', { method: 'POST', headers: APP_HEADERS, body: JSON.stringify(body) }));

it('erkennt Art, Farbe und Jahreszeit mit dem günstigen Gemini-Modell (Foto in niedriger Auflösung)', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  const fetchMock = jest.fn(
    async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(detection) }] } }] })),
  );
  global.fetch = fetchMock as unknown as typeof fetch;
  const res = await (await ask({ imageBase64: 'AAAA' })).json();
  expect(res.available).toBe(true);
  expect(res.detection.type).toBe('coat');
  expect(res.detection.seasons).toEqual(['autumn', 'winter']);
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toContain('gemini-3.5-flash-lite');
  expect(JSON.parse(String(init.body)).generationConfig.mediaResolution).toBe('MEDIA_RESOLUTION_LOW');
});

it('ohne KI-Schlüssel: sofort „nicht verfügbar“, kein Abruf', async () => {
  const fetchMock = jest.fn();
  global.fetch = fetchMock as unknown as typeof fetch;
  expect(await (await ask({ imageBase64: 'AAAA' })).json()).toEqual({ available: false });
  expect(fetchMock).not.toHaveBeenCalled();
});

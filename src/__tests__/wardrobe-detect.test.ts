/**
 * Kleiderschrank: „KI erkennt dein Teil“ läuft auch mit Gemini (Davin nutzt Gemini statt Claude).
 * @jest-environment node
 */
import { POST } from '@/app/api/wardrobe-detect+api';
import { APP_HEADER, APP_TOKEN, DEVICE_HEADER } from '@/services/appAccess';

const detection = {
  photo: 'ok',
  type: 'coat',
  color: 'camel',
  moreColors: [],
  metallic: false,
  pattern: 'plain',
  logo: 'none',
  fabrics: ['wool'],
  maybeFabrics: [],
  details: ['tailored'],
  length: 'long',
  fit: 'regular',
  styles: ['oldmoney'],
  look: 'Old Money',
  formality: 4,
  occasions: ['office', 'everyday'],
  seasons: ['autumn', 'winter'],
  nameDe: 'Wollmantel',
  nameEn: 'Wool coat',
};

const realFetch = global.fetch;
afterEach(() => {
  global.fetch = realFetch;
  delete process.env.GEMINI_API_KEY;
});

const APP_HEADERS = { [APP_HEADER]: APP_TOKEN, [DEVICE_HEADER]: 'test-device-1' };
const ask = (body: unknown) =>
  POST(new Request('http://x/api/wardrobe-detect', { method: 'POST', headers: APP_HEADERS, body: JSON.stringify(body) }));

it('erkennt Art, Farbe und Jahreszeit mit dem günstigen Gemini-Modell, ein Aufruf je Teil', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  const fetchMock = jest.fn(
    async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(detection) }] } }] })),
  );
  global.fetch = fetchMock as unknown as typeof fetch;
  const res = await (await ask({ imageBase64: 'AAAA' })).json();
  expect(res.available).toBe(true);
  expect(res.detection.type).toBe('coat');
  expect(res.detection.seasons).toEqual(['autumn', 'winter']);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toContain('gemini-3.5-flash-lite');
  const { generationConfig, contents } = JSON.parse(String(init.body));
  // Stoff und Muster sieht man in niedriger Auflösung nicht sicher (Davin 26.12.: bis etwa 0,12 ct je Teil)
  expect(generationConfig.mediaResolution).toBe('MEDIA_RESOLUTION_MEDIUM');
  // zuerst entscheidet die KI, ob das Foto taugt; „Strick“ statt geratener Wolle, kein Kaschmir
  expect(Object.keys(generationConfig.responseJsonSchema.properties)[0]).toBe('photo');
  const fabrics = generationConfig.responseJsonSchema.properties.fabrics.items.enum;
  expect(fabrics).toContain('knit');
  expect(fabrics).not.toContain('cashmere');
  expect(contents[0].parts[1].text).toContain('Never guess');
});

it('ohne KI-Schlüssel: sofort „nicht verfügbar“, kein Abruf', async () => {
  const fetchMock = jest.fn();
  global.fetch = fetchMock as unknown as typeof fetch;
  expect(await (await ask({ imageBase64: 'AAAA' })).json()).toEqual({ available: false });
  expect(fetchMock).not.toHaveBeenCalled();
});

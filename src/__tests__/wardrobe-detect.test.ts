/**
 * Kleiderschrank: „KI erkennt dein Teil“ läuft auch mit Gemini (Davin nutzt Gemini statt Claude).
 * @jest-environment node
 */
import { POST } from '@/app/api/wardrobe-detect+api';
import { APP_HEADER, APP_TOKEN, DEVICE_HEADER } from '@/services/appAccess';

const detection = {
  whole: 'all',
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

const answer = (seen: unknown) => {
  const fetchMock = jest.fn(
    async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(seen) }] } }] })),
  );
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
};

it('erkennt Art, Farbe und Jahreszeit mit dem günstigen Gemini-Modell, ein Aufruf je Teil', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  const fetchMock = answer(detection);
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
  // zuerst schaut die KI, ob das Teil ganz auf dem Foto ist und ob das Foto taugt; „Strick“ statt geratener Wolle, kein Kaschmir
  expect(Object.keys(generationConfig.responseJsonSchema.properties).slice(0, 2)).toEqual(['whole', 'photo']);
  const fabrics = generationConfig.responseJsonSchema.properties.fabrics.items.enum;
  expect(fabrics).toContain('knit');
  expect(fabrics).not.toContain('cashmere');
  expect(contents[0].parts[1].text).toContain('Never guess');
});

it('nur ein Ausschnitt ist ein unbrauchbares Foto, auch wenn die KI es sonst in Ordnung findet', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  const photo = async (seen: object) => {
    answer({ ...detection, ...seen });
    return (await (await ask({ imageBase64: 'AAAA' })).json()).detection.photo;
  };
  expect(await photo({ whole: 'part' })).toBe('cut_off');
  expect(await photo({ whole: 'almost' })).toBe('ok');
  expect(await photo({ whole: 'part', photo: 'several' })).toBe('several');
});

it('nennt die KI das Teil selbst ein Kleid, landet es nicht als T-Shirt im Schrank', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  const photo = async (nameDe: string) => {
    answer({ ...detection, type: 'tshirt', nameDe });
    return (await (await ask({ imageBase64: 'AAAA' })).json()).detection.photo;
  };
  for (const name of ['Blumenmuster Kleid', 'Strickkleid mit Gürtel', 'Kurzer Jumpsuit', 'Overall']) {
    expect(await photo(name)).toBe('one_piece');
  }
  for (const name of ['T-Shirt', 'Overall-Print Shirt', 'Kleidersack', 'Oversized Hemd']) expect(await photo(name)).toBe('ok');
});

it('ohne KI-Schlüssel: sofort „nicht verfügbar“, kein Abruf', async () => {
  const fetchMock = jest.fn();
  global.fetch = fetchMock as unknown as typeof fetch;
  expect(await (await ask({ imageBase64: 'AAAA' })).json()).toEqual({ available: false });
  expect(fetchMock).not.toHaveBeenCalled();
});

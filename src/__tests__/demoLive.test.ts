/**
 * Ersatz-Weg ohne KI, so wie die App ihn jetzt fährt: der Server plant nur (/api/stylist),
 * die App schickt jede Suche einzeln an /api/search (EAS Hosting: max. 10 Abrufe pro Server-Anfrage).
 * Auch bei unbekanntem Anlass: 3 Outfits mit vielen Schuhen zur Auswahl.
 * @jest-environment node
 */
import { POST as searchRoute } from '@/app/api/search+api';
import { POST as stylistRoute } from '@/app/api/stylist+api';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { askStylist } from '@/services/ai';
import { demoStylist } from '@/services/ai/demo-stylist';
import { resetDeviceVerdicts } from '@/services/products/photoVerdicts';
import { defaultRequest } from '@/services/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const env = { ...process.env };
afterAll(() => {
  process.env = env;
});
// jeder Test mit leerem Handy-Speicher (die Foto-Prüfungen merkt sich das Handy)
beforeEach(async () => {
  resetDeviceVerdicts();
  await AsyncStorage.clear();
});
// bricht eine Runde ab (Guthaben leer, Foto-Prüfung weg), laufen schon gestartete Suchen noch kurz weiter
afterEach(() => new Promise((done) => setTimeout(done, 200)));

async function run(photoCheckUp: boolean) {
  process.env = { ...env, CHANNEL3_API_KEY: 'k' };
  delete process.env.GEMINI_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  let n = 0;
  let channel3Calls = 0;
  let searchCalls = 0;
  const realFetch = global.fetch;
  global.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === '/api/stylist') return stylistRoute(new Request('https://app/api/stylist', init));
    if (url === '/api/search') {
      searchCalls += 1;
      return searchRoute(new Request('https://app/api/search', init));
    }
    if (url === '/api/photo-check') {
      // Foto-Prüfung (Gemini): lässt alles durch – oder ist gerade nicht erreichbar
      if (!photoCheckUp) return new Response('{"results":null}', { status: 503 });
      const { products } = JSON.parse(String(init?.body)) as { products: { id: string; imageUrl?: string }[] };
      return new Response(JSON.stringify({ results: Object.fromEntries(products.map((p) => [p.id, p.imageUrl ?? null])) }));
    }
    if (url.startsWith('https://api.trychannel3.com/')) {
      channel3Calls += 1;
      // wie im echten Shop: die Treffer passen zur Suche (Teile ganz ohne Farbe wären für jedes Outfit falsch)
      const { query } = JSON.parse(String(init?.body)) as { query: string };
      return new Response(
        JSON.stringify({
          products: [0, 1, 2].map((i) => ({
            id: `p${n++}`,
            title: query,
            // eigene Marke und eigenes Foto, sonst gelten alle Paare als dasselbe (samePiece.ts)
            brands: [{ id: 'b', name: `Marke${'abcdefghij'[n % 10]}${'abcdefghij'[Math.floor(n / 10) % 10]}x` }],
            images: [{ url: `https://x/${n}.jpg`, is_main_image: true, shot_type: 'hero' }],
            offers: [
              { url: 'https://shop.example/p', domain: 'shop', price: { price: 95 + i, currency: 'EUR' }, availability: 'InStock' },
            ],
            gender: 'male',
          })),
        }),
      );
    }
    throw new Error(`unexpected fetch ${url}`);
  }) as typeof fetch;
  try {
    const res = await askStylist({
      locale: 'de',
      request: { ...defaultRequest(), gender: 'men', occasion: 'casual' as never, maxBudget: 400 },
    });
    return { res, searchCalls, channel3Calls };
  } finally {
    global.fetch = realFetch;
  }
}

it('Demo-KI mit Live-Suche über die App: 3 Outfits mit Schuh-Auswahl, jede Suche eine eigene Anfrage', async () => {
  const { res, searchCalls, channel3Calls } = await run(true);
  expect(res.notice).toBeUndefined();
  expect(res.products).toBe('channel3');
  expect(res.outfits).toHaveLength(3);
  expect(res.reply).toMatch(/3 Outfits/);
  // Tausch-Liste: die Schuhe aller Schuh-Suchen des Plans (hier 3 Treffer je Suche, echt bis zu 30)
  res.outfits.forEach((o) => expect(o.options?.shoes?.length).toBeGreaterThan(5));
  res.outfits.forEach((o) => o.items.forEach((p) => expect(p.photoOk).toBe(true)));
  // jede Server-Anfrage /api/search macht genau eine Suche
  expect(searchCalls).toBeGreaterThanOrEqual(9);
  expect(channel3Calls).toBe(searchCalls);
});

it('Foto-Prüfung nicht erreichbar: keine ungeprüften Teile, dafür ein klarer Hinweis', async () => {
  const { res } = await run(false);
  expect(res.outfits).toHaveLength(0);
  expect(res.notice).toMatch(/Foto-Prüfung/);
});

describe('nie Demo-Teile (Davin 17.12.: immer dieselben 5 Schuhe von der Seite)', () => {
  const ask = () =>
    askStylist({ locale: 'de', request: { ...defaultRequest(), gender: 'men', occasion: 'casual' as never, maxBudget: 400 } });

  it('Server nicht erreichbar: keine Outfits, nur die Meldung', async () => {
    const realFetch = global.fetch;
    global.fetch = (async () => {
      throw new Error('offline');
    }) as typeof fetch;
    try {
      const res = await ask();
      expect(res.outfits).toHaveLength(0);
      expect(res.notice).toMatch(/letzten Outfits bleiben stehen/);
    } finally {
      global.fetch = realFetch;
    }
  });

  it('KI und Produktsuche beide aus: die Antwort verspricht keine Vorschläge, die es nicht gibt', async () => {
    const realFetch = global.fetch;
    // dann schickt der Server Outfits aus der alten Beispiel-Liste
    global.fetch = (async (_url: string, init?: RequestInit) =>
      new Response(JSON.stringify(demoStylist(JSON.parse(String(init?.body)))))) as typeof fetch;
    try {
      const res = await ask();
      expect(res.outfits).toHaveLength(0);
      expect(res.reply).toBe(res.notice);
      expect(res.reply).toMatch(/Produktsuche ist gerade nicht erreichbar/);
    } finally {
      global.fetch = realFetch;
    }
  });

  it('Guthaben der Produktsuche leer: keine Demo-Outfits, nur die Meldung', async () => {
    process.env = { ...env, CHANNEL3_API_KEY: 'k' };
    delete process.env.GEMINI_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    const realFetch = global.fetch;
    global.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/stylist') return stylistRoute(new Request('https://app/api/stylist', init));
      if (url === '/api/search') return searchRoute(new Request('https://app/api/search', init));
      if (url.startsWith('https://api.trychannel3.com/')) return new Response('{}', { status: 402 });
      throw new Error(`unexpected fetch ${url}`);
    }) as typeof fetch;
    try {
      const res = await ask();
      expect(res.outfits).toHaveLength(0);
      expect(res.notice).toMatch(/Guthaben/);
    } finally {
      global.fetch = realFetch;
    }
  });
});

/**
 * Foto-Prüfung für „Ausgelegt“ – ohne echte Anfrage, fetch wird simuliert.
 * Hier antwortet Gemini Decision 2 nie (photoDecision.test.ts): geprüft wird das bisherige Modell, das dann einspringt.
 * @jest-environment node
 */
import { createHash } from 'crypto';

import { resetSubrequests } from '@/services/subrequests.server';
import {
  PHOTO_PROMPT,
  anglePair,
  clearPhotoCache,
  frontPair,
  pickPhotos,
  shoeTier,
  shoeViewOk,
} from '@/services/ai/photoCheck.server';
import { CATALOG } from '@/data/catalog';
import { photoVerdictKey } from '@/services/products/types';
import type { Product } from '@/services/types';

beforeEach(() => {
  resetSubrequests();
  clearPhotoCache();
});

const fetchMock = jest.fn();
beforeEach(() => {
  process.env.GEMINI_API_KEY = 'test';
  fetchMock.mockReset();
  global.fetch = (async (url: string, init?: RequestInit) =>
    url.endsWith('/decisions') ? new Response('', { status: 503 }) : fetchMock(url, init)) as typeof fetch;
});
afterAll(() => {
  delete process.env.GEMINI_API_KEY;
});

const product = (id: string, gallery: string[]): Product => ({ ...CATALOG[0], id, source: 'channel3', gallery });
const image = () => new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/webp' } });
const gemini = (results: unknown) =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ results }) }] } }] }));

// Kästen [ymin, xmin, ymax, xmax] in 0–1000
const FRONT = [
  [400, 120, 700, 460],
  [410, 540, 700, 880],
];
const TOP = [
  [20, 140, 1000, 470],
  [20, 540, 1000, 870],
];

it('misst nach: nur 2 Schuhe nebeneinander, von vorne (nicht lang wie von oben, nicht flach wie von der Seite)', () => {
  expect(frontPair(FRONT)).toBe(true);
  expect(frontPair(TOP)).toBe(false);
  expect(frontPair([FRONT[0]])).toBe(false); // nur ein Schuh
  expect(
    frontPair([
      [500, 50, 650, 500],
      [520, 480, 670, 950],
    ]),
  ).toBe(false); // von der Seite: flach und breit
  expect(
    frontPair([
      [300, 200, 600, 600],
      [400, 350, 700, 750],
    ]),
  ).toBe(false); // schräg: Schuhe verdecken sich
  expect(frontPair(undefined)).toBe(false);
});

it('verlangt nur das Teil, ausgelegt, ohne Model – und Schuhe als Paar', () => {
  expect(PHOTO_PROMPT).toMatch(/NO person/);
  expect(PHOTO_PROMPT).toMatch(/BOTH shoes/);
  expect(PHOTO_PROMPT).toMatch(/seen from the front, or slightly angled from the front/);
  expect(PHOTO_PROMPT).toMatch(/NEVER from above/);
  expect(PHOTO_PROMPT).toMatch(/never a pure side profile/);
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

/** Schuhe werden in zwei Schritten geprüft (erstes Foto, dann die übrigen): je Gemini-Aufruf die nächste Antwort */
const stages = (...answers: unknown[][]) => {
  let n = 0;
  return async (url: string) =>
    url.includes('generativelanguage') ? gemini(answers[Math.min(n++, answers.length - 1)]) : image();
};

it('Schuhe nur von vorne: ein Foto von oben oder von der Seite passt nicht (Regeln 6j/6k)', async () => {
  // 1. Schritt: erstes Foto passt bei keinem → 2. Schritt mit den weiteren Fotos (hier je eins: Foto 0 = x2)
  fetchMock.mockImplementation(
    stages(
      [0, 1, 2, 3].map((product) => ({ product, photo: -1, view: 'top', toeToHeel: true, shoeBoxes: [] })),
      [
        { product: 0, photo: 0, view: 'top', toeToHeel: true, shoeBoxes: FRONT },
        { product: 1, photo: 0, view: 'front', toeToHeel: true, shoeBoxes: FRONT }, // „von vorne“, aber ganze Länge zu sehen → von oben
        { product: 2, photo: 0, view: 'front', toeToHeel: false, shoeBoxes: FRONT },
        // KI sagt „von vorne“, aber die Schuhe sind lang (Spitze bis Ferse) → in Wahrheit von oben (Umbro, Lauf o)
        { product: 3, photo: 0, view: 'front', toeToHeel: false, shoeBoxes: TOP },
      ],
    ),
  );
  const shoe = (id: string) => ({
    ...product(id, ['https://img/' + id + '1', 'https://img/' + id + '2']),
    slot: 'shoes' as const,
    type: 'loafers' as const,
  });
  const found = await pickPhotos([shoe('a'), shoe('b'), shoe('c'), shoe('d')]);
  expect(found?.get('d')).toBeNull();
  expect(found?.get('a')).toBeNull();
  expect(found?.get('b')).toBeNull();
  // Schuh-Fotos tragen ihre Drehung (Regel 6l: je weiter von vorne, desto besser)
  expect(found?.get('c')).toBe('https://img/c2#turn');
});

it('Schuhe leicht schräg von vorne sind erlaubt (Davin, 16.12.), von oben oder von der Seite nie', () => {
  // zwei Schuhe schräg nebeneinander, etwas breiter als hoch
  const ANGLED = [
    [400, 60, 700, 470],
    [380, 430, 690, 900],
  ];
  expect(anglePair(ANGLED)).toBe(true);
  expect(shoeViewOk({ view: 'angled', toeToHeel: true, fromAbove: false, toesToCamera: true, shoeBoxes: ANGLED })).toBe(true);
  expect(shoeViewOk({ view: 'angled', toeToHeel: true, fromAbove: true, toesToCamera: true, shoeBoxes: ANGLED })).toBe(false);
  expect(shoeViewOk({ view: 'side', toeToHeel: true, fromAbove: false, toesToCamera: false, shoeBoxes: ANGLED })).toBe(false);
  expect(shoeViewOk({ view: 'top', toeToHeel: true, fromAbove: true, toesToCamera: false, shoeBoxes: TOP })).toBe(false);
  expect(shoeViewOk({ view: 'angled', toeToHeel: true, fromAbove: false, toesToCamera: true, shoeBoxes: [ANGLED[0]] })).toBe(
    false,
  ); // ein Schuh
  // ein Schuh fast ganz hinter dem anderen versteckt → nicht beide gut sichtbar
  expect(
    anglePair([
      [300, 100, 800, 800],
      [400, 650, 520, 760],
    ]),
  ).toBe(false);
  expect(shoeViewOk({ view: 'front', toeToHeel: false, fromAbove: false, toesToCamera: true, shoeBoxes: FRONT })).toBe(true);
});

it('keine Kinderartikel und nie Damen/Herren gemischt: die KI erkennt es am Foto (Regel 6h, Lauf r)', async () => {
  fetchMock.mockImplementation(async (url: string) =>
    url.includes('generativelanguage')
      ? gemini([
          { product: 0, photo: 0, view: 'front', toeToHeel: false, shoeBoxes: [], audience: 'kids' },
          { product: 1, photo: 0, view: 'front', toeToHeel: false, shoeBoxes: [], audience: 'women' },
          { product: 2, photo: 0, view: 'front', toeToHeel: false, shoeBoxes: [], audience: 'unisex' },
          { product: 3, photo: 0, view: 'front', toeToHeel: false, shoeBoxes: [], audience: 'men' },
        ])
      : image(),
  );
  const men = (id: string) => ({ ...product(id, ['https://img/' + id]), gender: 'men' as const });
  const found = await pickPhotos([men('kid'), men('damen'), men('uni'), men('herren')]);
  expect(found?.get('kid')).toBeNull();
  expect(found?.get('damen')).toBeNull();
  expect(found?.get('uni')).toBe('https://img/uni');
  expect(found?.get('herren')).toBe('https://img/herren');
  const body = JSON.parse(
    (fetchMock.mock.calls.find(([u]) => String(u).includes('generativelanguage')) as [string, RequestInit])[1].body as string,
  );
  expect(JSON.stringify(body)).toContain('sold as men');
});

it('niedrige Foto-Auflösung (4× billiger) und jedes Teil nur einmal prüfen (Kosten ca. 5 ct pro Anfrage)', async () => {
  fetchMock.mockImplementation(async () => gemini([]));
  const shoe = { ...product('s', ['https://img/s']), slot: 'shoes' as const, type: 'sneakers' as const };
  await pickPhotos([shoe]);
  await pickPhotos([product('t', ['https://img/t'])]);
  const bodies = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string));
  expect(bodies[0].generationConfig.mediaResolution).toBe('MEDIA_RESOLUTION_LOW');
  expect(bodies[1].generationConfig.mediaResolution).toBe('MEDIA_RESOLUTION_LOW');
  // zweites Mal dieselben Teile: Ergebnis aus dem Speicher, keine neue KI-Anfrage
  fetchMock.mockImplementation(async () => gemini([{ product: 0, photo: 0, view: 'front', toeToHeel: false, shoeBoxes: [] }]));
  const first = await pickPhotos([product('u', ['https://img/u'])]);
  const calls = fetchMock.mock.calls.length;
  const again = await pickPhotos([product('u', ['https://img/u'])]);
  expect(fetchMock.mock.calls.length).toBe(calls);
  expect(again?.get('u')).toBe(first?.get('u'));
});

it('Tageslimit eines Modells aufgebraucht: das nächste Gratis-Modell prüft, das volle wird übersprungen', async () => {
  fetchMock.mockImplementation(async (url: string) =>
    url.includes('gemini-3-flash-preview:') ? new Response('quota', { status: 429 }) : gemini([{ product: 0, photo: 0 }]),
  );
  // Kleidung: zuerst das günstigere Modell (Kosten), ist es voll, das nächste
  const first = await pickPhotos([product('a', ['https://img/a1'])]);
  expect(first?.get('a')).toBe('https://img/a1');
  const models = fetchMock.mock.calls.map(([u]) => String(u).match(/models\/([^:]+):/)?.[1]);
  expect(models).toEqual(['gemini-3-flash-preview', 'gemini-3.8-flash']);
  fetchMock.mockClear();
  resetSubrequests();
  await pickPhotos([product('b', ['https://img/b1'])]);
  expect(fetchMock.mock.calls.map(([u]) => String(u).match(/models\/([^:]+):/)?.[1])).toEqual(['gemini-3.8-flash']);
});

it('3/4-Paar (ein Schuh halb vor dem anderen) nur als markierte Notlösung; das Foto am meisten von vorne zuerst', () => {
  expect(PHOTO_PROMPT).toMatch(/MOST from the front/);
  const base = { view: 'angled', toeToHeel: true, fromAbove: false, toesToCamera: true };
  // wie das Lacoste-Foto aus Lauf u: stark überlappend, beide gut zu sehen
  const THREE_QUARTER = [
    [330, 60, 640, 620],
    [300, 150, 600, 708],
  ];
  expect(shoeTier({ ...base, shoeBoxes: THREE_QUARTER })).toBe('fallback');
  // Drehung: bis 30° von vorne/leicht schräg, bis 50° Notlösung, mehr ist fast die Seite (Chelsea-Boot aus Lauf v)
  expect(shoeTier({ ...base, turn: 40, shoeBoxes: THREE_QUARTER })).toBe('fallback');
  expect(shoeTier({ ...base, turn: 60, shoeBoxes: THREE_QUARTER })).toBeNull();
  expect(shoeTier({ ...base, view: 'front', toeToHeel: false, turn: 40, shoeBoxes: FRONT })).toBeNull();
  expect(shoeTier({ ...base, view: 'front', toeToHeel: false, turn: 10, shoeBoxes: FRONT })).toBe('ok');
  expect(shoeTier({ ...base, view: 'front', toeToHeel: false, shoeBoxes: FRONT })).toBe('ok');
  // nie von oben, nie Seite, nie ein Schuh fast ganz versteckt
  expect(shoeTier({ ...base, fromAbove: true, shoeBoxes: THREE_QUARTER })).toBeNull();
  expect(shoeTier({ ...base, view: 'side', toesToCamera: false, shoeBoxes: THREE_QUARTER })).toBeNull();
  expect(
    shoeTier({
      ...base,
      shoeBoxes: [
        [300, 100, 800, 800],
        [400, 650, 520, 760],
      ],
    }),
  ).toBeNull();
  expect(
    shoeTier({
      ...base,
      shoeBoxes: [
        [300, 100, 700, 600],
        [310, 120, 690, 610],
      ],
    }),
  ).toBeNull(); // genau hintereinander
});

it('markiert die 3/4-Notlösung in der Antwort', async () => {
  fetchMock.mockImplementation(
    stages(
      [{ product: 0, photo: -1, view: 'side', toeToHeel: true, shoeBoxes: [] }],
      [
        {
          product: 0,
          photo: 0,
          view: 'angled',
          toeToHeel: true,
          fromAbove: false,
          toesToCamera: true,
          audience: 'men',
          shoeBoxes: [
            [330, 60, 640, 620],
            [300, 150, 600, 708],
          ],
        },
      ],
    ),
  );
  const found = await pickPhotos([
    { ...product('q', ['https://img/q1', 'https://img/q2']), slot: 'shoes' as const, type: 'sneakers' as const },
  ]);
  expect(found?.get('q')).toBe('https://img/q2#schraeg');
});

it('Schuhe der Reihe nach (Davin 21.12., S3): ist das erste Foto klar von vorne, kein zweiter Aufruf', async () => {
  fetchMock.mockImplementation(
    stages([
      { product: 0, photo: 0, view: 'front', toeToHeel: false, fromAbove: false, toesToCamera: true, turn: 5, shoeBoxes: FRONT },
      { product: 1, photo: 0, view: 'front', toeToHeel: false, fromAbove: false, toesToCamera: true, turn: 0, shoeBoxes: FRONT },
    ]),
  );
  const shoe = (id: string) => ({
    ...product(
      id,
      [1, 2, 3, 4].map((n) => `https://img/${id}${n}`),
    ),
    slot: 'shoes' as const,
    type: 'sneakers' as const,
  });
  const found = await pickPhotos([shoe('x'), shoe('y')]);
  expect(found?.get('x')).toBe('https://img/x1#turn-5');
  expect(found?.get('y')).toBe('https://img/y1#turn-0');
  const calls = fetchMock.mock.calls.filter(([u]) => String(u).includes('generativelanguage'));
  expect(calls).toHaveLength(1);
  // je Schuh nur 1 Foto statt 4
  const body = JSON.parse(calls[0][1].body);
  expect(body.contents[0].parts.filter((p: { file_data?: unknown }) => p.file_data)).toHaveLength(2);
});

it('Schuhe der Reihe nach: unklares erstes Foto → weitere Fotos, das frontalere gewinnt', async () => {
  const angled = { view: 'angled', toeToHeel: true, fromAbove: false, toesToCamera: true, audience: 'men', shoeBoxes: FRONT };
  fetchMock.mockImplementation(
    stages(
      [{ product: 0, photo: 0, turn: 28, ...angled }],
      [
        {
          product: 0,
          photo: 2,
          view: 'front',
          toeToHeel: false,
          fromAbove: false,
          toesToCamera: true,
          turn: 3,
          shoeBoxes: FRONT,
        },
      ],
    ),
  );
  const found = await pickPhotos([
    {
      ...product(
        'z',
        [1, 2, 3, 4].map((n) => `https://img/z${n}`),
      ),
      slot: 'shoes' as const,
      type: 'sneakers' as const,
    },
  ]);
  // Foto 2 der weiteren Fotos (z2, z3, z4) = z4
  expect(found?.get('z')).toBe('https://img/z4#turn-3');
  const calls = fetchMock.mock.calls.filter(([u]) => String(u).includes('generativelanguage'));
  expect(calls).toHaveLength(2);
});

it('je weiter von vorne, desto besser: die Drehung steht am Foto und wird wieder entfernt (Regel 6l)', () => {
  const { markShoe, turnOf, withoutMark, isAngledFallback } = jest.requireActual('@/services/products/types');
  expect(markShoe('https://img/x.jpg?a=1', false, 8)).toBe('https://img/x.jpg?a=1#turn-8');
  expect(turnOf('https://img/x.jpg#turn-8')).toBe(8);
  expect(turnOf('https://img/x.jpg#schraeg-42')).toBe(42);
  expect(isAngledFallback('https://img/x.jpg#schraeg-42')).toBe(true);
  expect(isAngledFallback('https://img/x.jpg#turn-8')).toBe(false);
  expect(withoutMark('https://img/x.jpg?a=1#schraeg-42')).toBe('https://img/x.jpg?a=1');
});

describe('dauerhafter Speicher (Davin 16.12. 23:08: jedes Foto nur einmal prüfen, Gemini sparen)', () => {
  beforeEach(() => {
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
    process.env.UPSTASH_REDIS_REST_TOKEN = 't';
  });
  afterAll(() => {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
  });

  it('gespeicherte Teile kosten kein Gemini, neue werden geprüft und gespeichert', async () => {
    const saved: string[][] = [];
    // die Fotos schickt das Handy mit; gespeichert ist ihr Fingerabdruck
    const data = Object.fromEntries(['a0', 'a1', 'b0', 'c0'].map((n) => [`https://x/${n}.jpg`, `/9j/${n}`]));
    const print = (n: string) => createHash('sha256').update(`/9j/${n}`).digest('hex');
    const entry = (url: string | null, ...names: string[]) =>
      JSON.stringify({ url, model: 'gemini-3-flash-preview', at: 1, prints: { ...names.map(print) } });
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === 'https://redis.test/pipeline') {
        saved.push(...(JSON.parse(String(init?.body)) as string[][]));
        return new Response(JSON.stringify([{ result: 'OK' }]));
      }
      if (url === 'https://redis.test') {
        const args = JSON.parse(String(init?.body)) as string[];
        if (args[0] === 'MGET')
          return new Response(
            JSON.stringify({
              result: args
                .slice(1)
                .map((k) =>
                  k.includes('|a|') ? entry('https://x/a1.jpg', 'a0', 'a1') : k.includes('|b|') ? entry(null, 'b0') : null,
                ),
            }),
          );
        saved.push(args);
        return new Response(JSON.stringify({ result: 'OK' }));
      }
      return gemini([{ product: 0, photo: 0 }]);
    });
    const found = await pickPhotos(
      [
        product('a', ['https://x/a0.jpg', 'https://x/a1.jpg']),
        product('b', ['https://x/b0.jpg']),
        product('c', ['https://x/c0.jpg']),
      ],
      data,
    );
    expect(found?.get('a')).toBe('https://x/a1.jpg');
    expect(found?.get('b')).toBeNull(); // gespeichert: kein Foto passt
    expect(found?.get('c')).toBe('https://x/c0.jpg');
    // Gemini nur einmal, und nur mit Teil c
    const geminiCalls = fetchMock.mock.calls.filter(([u]) => String(u).includes('generativelanguage'));
    expect(geminiCalls).toHaveLength(1);
    expect(String(geminiCalls[0][1]?.body)).not.toMatch(/\/9j\/a0|\/9j\/b0/);
    expect(saved).toHaveLength(1);
    // 30 Tage gültig (Davin 21.12.), Schlüssel enthält den Foto-Fingerabdruck (neue Fotos → neu prüfen)
    expect(saved[0]).toEqual(['SET', expect.stringMatching(/\|c\|.+\|\w+$/), expect.any(String), 'EX', String(30 * 86400)]);
    // gespeichert werden Ergebnis, Modell, Zeit und Fingerabdruck, nie das Bild
    expect(JSON.parse(saved[0][2])).toEqual({
      url: 'https://x/c0.jpg',
      model: expect.stringMatching(/^gemini-/),
      at: expect.any(Number),
      prints: { 0: print('c0') },
    });
  });

  it('andere Shop-Fotos → anderer Schlüssel (Teil wird neu geprüft)', () => {
    const a = product('a', ['https://x/a0.jpg']);
    expect(photoVerdictKey(a)).not.toBe(photoVerdictKey({ ...a, gallery: ['https://x/a0-neu.jpg'] }));
    expect(photoVerdictKey(a)).toBe(photoVerdictKey({ ...a }));
  });

  it('Speicher kaputt → ganz normal prüfen', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url === 'https://redis.test' ? new Response('nope', { status: 500 }) : gemini([{ product: 0, photo: 0 }]),
    );
    const found = await pickPhotos([product('d', ['https://x/d0.jpg'])]);
    expect(found?.get('d')).toBe('https://x/d0.jpg');
  });
});

it('Damentasche im Herren-Outfit fliegt raus, auch wenn der Shop „unisex“ sagt (Davin 16.12. 23:09)', async () => {
  fetchMock.mockImplementation(async () => gemini([{ product: 0, photo: 0, audience: 'women' }]));
  const bag: Product = {
    ...product('bag', ['https://x/bag.jpg']),
    gender: 'unisex',
    forGender: 'men',
    slot: 'accessory',
    type: 'bag',
  };
  const found = await pickPhotos([bag]);
  expect(found?.get('bag')).toBeNull();
  expect(PHOTO_PROMPT).toMatch(/hobo bags/);
});

it('lehnt zerknitterte und am Bildrand abgeschnittene Fotos ab (Davin 19.12.)', () => {
  expect(PHOTO_PROMPT).toMatch(/NOT crumpled/);
  expect(PHOTO_PROMPT).toMatch(/no part of it is cut off by the photo edge/);
});

describe('mitgeschickte Fotos (Foto-Server sperrt Google aus)', () => {
  const WEBP = 'UklGRtest';
  const bodies = () => fetchMock.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string));

  it('schickt die Bilddaten statt der Adresse; das Ergebnis bleibt die Foto-Adresse', async () => {
    fetchMock.mockImplementation(async () => gemini([{ product: 0, photo: 1 }]));
    const found = await pickPhotos([product('a', ['https://img/a1', 'https://img/a2'])], {
      'https://img/a1': WEBP,
      'https://img/a2': '/9j/foto',
    });
    expect(found?.get('a')).toBe('https://img/a2');
    const parts = bodies()[0].contents[0].parts as { inline_data?: { mime_type: string }; file_data?: unknown }[];
    expect(parts.some((p) => p.file_data)).toBe(false);
    expect(parts.flatMap((p) => (p.inline_data ? [p.inline_data.mime_type] : []))).toEqual(['image/webp', 'image/jpeg']);
  });

  it('ein fehlendes Foto stoppt die anderen Teile nicht, und „passt nicht“ wird dann nicht gemerkt', async () => {
    fetchMock.mockImplementation(async () =>
      gemini([
        { product: 0, photo: -1 },
        { product: 1, photo: 0 },
      ]),
    );
    const found = await pickPhotos(
      [
        product('ohne', ['https://img/x']),
        product('halb', ['https://img/h1', 'https://img/h2']),
        product('ok', ['https://img/o']),
      ],
      { 'https://img/h2': WEBP, 'https://img/o': WEBP, 'https://img/x': '<html>' },
    );
    expect([...(found ?? [])]).toEqual([['ok', 'https://img/o']]);
  });

  it('Schuhe: weiterhin erst ein Foto, dann die übrigen – alle als Daten', async () => {
    fetchMock.mockImplementation(
      stages(
        [{ product: 0, photo: -1 }],
        [
          {
            product: 0,
            photo: 0,
            view: 'front',
            toeToHeel: false,
            fromAbove: false,
            toesToCamera: true,
            turn: 0,
            shoeBoxes: FRONT,
          },
        ],
      ),
    );
    const shoe = { ...product('s', ['https://img/s1', 'https://img/s2']), slot: 'shoes' as const };
    const found = await pickPhotos([shoe], { 'https://img/s1': WEBP, 'https://img/s2': WEBP });
    expect(found?.get('s')).toContain('https://img/s2');
    expect(bodies().map((b) => b.contents[0].parts.filter((p: { inline_data?: unknown }) => p.inline_data).length)).toEqual([
      1, 1,
    ]);
  });
});

describe('Schuhe in zwei Anfragen (Davin 22.12., Tempo): gleiche Regeln wie in einer', () => {
  const WEBP = 'UklGRtest';
  const seen = { view: 'front', toeToHeel: false, fromAbove: false, toesToCamera: true, audience: 'men', shoeBoxes: FRONT };
  const urls = (id: string) => [1, 2, 3, 4].map((n) => `https://img/${id}${n}`);
  const shoe = (id: string) => ({ ...product(id, urls(id)), slot: 'shoes' as const, type: 'sneakers' as const });
  const data = (...list: string[]) => Object.fromEntries(list.map((u) => [u, WEBP]));

  it('klares Paar ist nach dem ersten Foto fertig, das unklare geht mit den weiteren Fotos in die zweite Anfrage', async () => {
    fetchMock.mockImplementationOnce(async () =>
      gemini([
        { product: 0, photo: 0, turn: 4, ...seen },
        { product: 1, photo: 0, turn: 28, ...seen, view: 'angled' },
        { product: 2, photo: -1, turn: 90, ...seen, view: 'side' },
      ]),
    );
    // das bisherige Modell sieht nur die Hälfte an (Kosten), die anderen bleiben ungeprüft und kommen später dran
    const list = ['klar', 'schraeg', 'seite', 'spaeter1', 'spaeter2', 'spaeter3'].map(shoe);
    const step = { look: 'first' as const, unclear: {} as Record<string, string | null> };
    const first = await pickPhotos(list, data(...list.map((p) => p.gallery![0])), step);
    expect([...first!]).toEqual([['klar', 'https://img/klar1#turn-4']]);
    // unklar = noch NICHT geprüft, nur vorgemerkt
    expect(step.unclear).toEqual({ schraeg: expect.stringContaining('https://img/schraeg1'), seite: null });

    fetchMock.mockImplementationOnce(async () =>
      gemini([
        { product: 0, photo: 1, turn: 2, ...seen },
        { product: 1, photo: -1, turn: 90, ...seen, view: 'side' },
      ]),
    );
    const open = [shoe('schraeg'), shoe('seite')];
    const rest = await pickPhotos(open, data(...open.flatMap((p) => p.gallery!.slice(1))), { ...step, look: 'rest' });
    // das frontalere Foto gewinnt; ohne passendes Foto bleibt der Schuh draußen
    expect(rest?.get('schraeg')).toBe('https://img/schraeg3#turn-2');
    expect(rest?.get('seite')).toBeNull();
    // erste Anfrage 3 Fotos, zweite 2 × 3 – jedes Foto nur einmal
    const sent = fetchMock.mock.calls.map(
      ([, init]) => JSON.parse(init.body).contents[0].parts.filter((p: { inline_data?: unknown }) => p.inline_data).length,
    );
    expect(sent).toEqual([3, 6]);
  });

  it('ist kein weiteres Foto besser, bleibt das erste; eine fremde Foto-Adresse zählt nie', async () => {
    fetchMock.mockImplementation(async () => gemini([{ product: 0, photo: -1, turn: 90, ...seen, view: 'side' }]));
    const rest = (id: string, url: string) =>
      pickPhotos([shoe(id)], data(...urls(id).slice(1)), { look: 'rest', unclear: { [id]: url } });
    expect((await rest('a', 'https://img/a1#turn-24'))?.get('a')).toBe('https://img/a1#turn-24');
    expect((await rest('b', 'https://img/fremd#turn-0'))?.get('b')).toBeNull();
  });

  it('fehlt ein weiteres Foto, wird „passt nicht“ nicht gemerkt (der Schuh bleibt ungeprüft)', async () => {
    fetchMock.mockImplementation(async () => gemini([{ product: 0, photo: -1, turn: 90, ...seen, view: 'side' }]));
    const found = await pickPhotos([shoe('c')], data('https://img/c2'), { look: 'rest', unclear: { c: null } });
    expect(found?.has('c')).toBe(false);
  });
});

it('Kleidung: fragt nur die Felder ab, die ausgewertet werden; bei Schuhen bleiben alle', async () => {
  fetchMock.mockImplementation(async () => gemini([{ product: 0, photo: 0, view: 'front', audience: 'men' }]));
  await pickPhotos([product('hemd', ['https://img/h1'])]);
  await pickPhotos([{ ...product('schuh', ['https://img/s1']), slot: 'shoes' as const }]);
  const required = fetchMock.mock.calls.map(
    ([, init]) => JSON.parse(init.body).generationConfig.responseJsonSchema.properties.results.items.required,
  );
  expect(required[0]).toEqual(['product', 'photo', 'view', 'audience']);
  expect(required[1]).toEqual([
    'product',
    'photo',
    'view',
    'toeToHeel',
    'shoeBoxes',
    'audience',
    'fromAbove',
    'toesToCamera',
    'turn',
  ]);
});

it('gemini-3.8-flash bekommt nie „minimal“ (das Modell lehnt es mit Fehler 400 ab)', async () => {
  fetchMock.mockImplementation(async (url: string) =>
    url.includes('gemini-3-flash-preview:') ? new Response('busy', { status: 503 }) : gemini([{ product: 0, photo: 0 }]),
  );
  await pickPhotos([product('a', ['https://img/a1'])]);
  const call = fetchMock.mock.calls.find(([u]) => String(u).includes('gemini-3.8-flash:'))!;
  expect(JSON.parse((call[1] as RequestInit).body as string).generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'low' });
});

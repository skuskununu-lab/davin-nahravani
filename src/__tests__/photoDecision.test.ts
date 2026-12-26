/**
 * Foto-Prüfung mit Gemini Decision 2 (Davins Ja 23.12.) – ohne echte Anfrage, fetch wird simuliert.
 * @jest-environment node
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { POST as photoCheckRoute } from '@/app/api/photo-check+api';
import { CATALOG } from '@/data/catalog';
import { clearPhotoCache, pickPhotos } from '@/services/ai/photoCheck.server';
import { DECISION_MODEL, rate } from '@/services/ai/photoDecision.server';
import { postApi } from '@/services/api';
import { resetGuardMemory } from '@/services/guard.server';
import { deviceVerdicts, knownVerdict, resetDeviceVerdicts, turnedPhoto } from '@/services/products/photoVerdicts';
import { remoteProvider } from '@/services/products/remote';
import { resetSubrequests, takeSubrequest } from '@/services/subrequests.server';
import type { Product } from '@/services/types';

import TURNED_PAIRS from './photoDecision.gedreht.json';
import RECORDED from './photoDecision.vergleich.json';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

type Answers = Parameters<typeof rate>[1];
const url = (n: string) => `https://cdn.trychannel3.com/${n}`;
const data = (...names: string[]) => Object.fromEntries(names.map((n) => [url(n), `UklGR${n}`]));
const piece = (id: string, n = 2): Product => ({
  ...CATALOG[0],
  id,
  source: 'channel3',
  gender: 'men',
  slot: 'top',
  type: 'sweater',
  gallery: Array.from({ length: n }, (_, i) => url(`${id}${i + 1}`)),
});
const shoe = (id: string, n = 4): Product => ({ ...piece(id, n), slot: 'shoes', type: 'sneakers' });

const yes = { noul: 0.95 };
const no = { noul: 0.05 };
const men = { probabilities: { men: 0.9, women: 0.03, kids: 0.02, unisex: 0.05 } };
const CLOTHES: Answers = { kind: yes, person: no, whole: yes, front: yes, untidy: no, clean: yes, audience: men };
const pair = (turn: string): Answers => ({
  ...{ kind: yes, person: no, pair: yes, above: no, sole: no, toes: yes, clean: yes, audience: men },
  turn: { probabilities: { [turn]: 1 } },
});
const FRONT = pair('a_front');
const HALF = pair('c_three_quarter');
const SIDE: Answers = { ...pair('e_side'), toes: no };
/** stark gedreht, beide Schuhe klar zu sehen */
const TURNED: Answers = { ...HALF, turn: { probabilities: { c_three_quarter: 0.3, d_mostly_side: 0.7 } } };

/** Antwort je Foto (Name → Antworten oder HTTP-Status); alles andere ist das bisherige Modell */
let photos: Record<string, Answers | number> = {};
const old = jest.fn();
const sent: { name: string; body: { model: string; input: { text?: string; resolution?: string }[]; questions: object } }[] = [];
const realFetch = global.fetch;
beforeEach(async () => {
  process.env.GEMINI_API_KEY = 'geheim';
  photos = {};
  sent.length = 0;
  old.mockReset();
  old.mockImplementation(async () => new Response('busy', { status: 503 }));
  resetSubrequests();
  clearPhotoCache();
  resetGuardMemory();
  resetDeviceVerdicts();
  await AsyncStorage.clear();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  global.fetch = (async (u: string, init: RequestInit) => {
    if (u === '/api/photo-check') return photoCheckRoute(new Request('http://app/api/photo-check', init));
    if (u.startsWith('https://cdn.')) return new Response(`RIFF${u.split('/').pop()}`);
    if (!u.endsWith('/v1beta/decisions')) return old(u, init);
    const body = JSON.parse(String(init.body));
    const raw: string = body.input[1].data;
    const name = raw.startsWith('UklGR') && raw.slice(5) in photos ? raw.slice(5) : atob(raw).slice(4);
    sent.push({ name, body });
    const a = photos[name];
    return typeof a === 'number'
      ? new Response('weg', { status: a })
      : Response.json({ answers: a, usage: { total_input_tokens: 900 } });
  }) as typeof fetch;
});
afterAll(() => {
  global.fetch = realFetch;
  delete process.env.GEMINI_API_KEY;
});
/** Antwort des bisherigen Modells: Foto 0 passt bei allen Teilen */
const oldSaysYes = (count: number) =>
  old.mockImplementation(async () =>
    Response.json({
      candidates: [
        {
          content: {
            parts: [
              { text: JSON.stringify({ results: Array.from({ length: count }, (_, product) => ({ product, photo: 0 })) }) },
            ],
          },
        },
      ],
    }),
  );

it.each([
  ['allen 70 Fotos aus dem Vergleich', RECORDED, 70],
  // Test mit 400 Fotos (24.12.): alle 15 stark gedrehten Paare und die 15 Schuh-Fotos, die am knappsten durchfallen
  ['den stark gedrehten Paaren', TURNED_PAIRS, 30],
])('kommt bei %s zum selben Urteil (Fragen und Grenzen nicht ohne neuen Vergleich ändern)', (_, recorded, count) => {
  const list = recorded as unknown as [
    Product['slot'],
    Product['gender'],
    string,
    Record<string, number | Record<string, number>>,
  ][];
  expect(list).toHaveLength(count);
  list.forEach(([slot, gender, verdict, seen], i) => {
    const answers = Object.fromEntries(
      Object.entries(seen).map(([k, v]) => [k, typeof v === 'number' ? { noul: v } : { probabilities: v }]),
    );
    const { tier } = rate({ ...CATALOG[0], slot, gender, forGender: undefined }, answers);
    expect([i, { ok: 'ja', fallback: 'notloesung', turned: 'gedreht' }[tier!] ?? 'nein']).toEqual([i, verdict]);
  });
});

it('ein Aufruf je Foto in niedriger Auflösung; genommen wird das Foto, das am sichersten passt', async () => {
  photos = {
    a1: { ...CLOTHES, front: { noul: 0.55 } },
    a2: CLOTHES,
    b1: { ...CLOTHES, person: yes },
    b2: { ...CLOTHES, untidy: yes },
  };
  const found = await pickPhotos([piece('a'), piece('b')], data('a1', 'a2', 'b1', 'b2'));
  expect([...found!]).toEqual([
    ['a', url('a2')],
    ['b', null],
  ]);
  expect(sent.map((s) => s.name).sort()).toEqual(['a1', 'a2', 'b1', 'b2']);
  expect(sent[0].body).toMatchObject({ model: DECISION_MODEL, input: [{ type: 'text' }, { type: 'image', resolution: 'low' }] });
  expect(old).not.toHaveBeenCalled();
});

it('Kinderartikel und das andere Geschlecht fallen raus', async () => {
  const audience = (key: string) => ({ ...CLOTHES, audience: { probabilities: { [key]: 1 } } });
  photos = { k1: audience('kids'), w1: audience('women'), u1: audience('unisex') };
  const found = await pickPhotos([piece('k', 1), piece('w', 1), { ...piece('u', 1), forGender: 'men' }], data('k1', 'w1', 'u1'));
  expect([...found!]).toEqual([
    ['k', null],
    ['w', null],
    ['u', url('u1')],
  ]);
});

it('Schuhe: klares Paar sofort, schräge Paare gehen in den zweiten Blick, das frontalere Foto gewinnt', async () => {
  photos = { a1: FRONT, b1: HALF, c1: SIDE, b2: SIDE, b3: FRONT, b4: HALF, c2: SIDE, c3: HALF, c4: SIDE };
  const step = { look: 'first' as const, unclear: {} as Record<string, string | null> };
  const first = await pickPhotos([shoe('a'), shoe('b'), shoe('c')], data('a1', 'b1', 'c1'), step);
  expect([...first!]).toEqual([['a', `${url('a1')}#turn-5`]]);
  expect(step.unclear).toEqual({ b: expect.stringContaining(url('b1')), c: null });
  resetSubrequests();
  const rest = await pickPhotos([shoe('b'), shoe('c')], data('b2', 'b3', 'b4', 'c2', 'c3', 'c4'), { ...step, look: 'rest' });
  expect(rest!.get('b')).toBe(`${url('b3')}#turn-5`);
  // nur 3/4 von vorne: bleibt als Notlösung markiert
  expect(rest!.get('c')).toMatch(/c3#schraeg/);
  expect(old).not.toHaveBeenCalled();
});

it('stark gedrehtes Paar: weitere Fotos wie bei „passt nicht“, jedes bessere Foto gewinnt, sonst eigene Markierung', async () => {
  photos = { a1: TURNED, b1: TURNED, a2: SIDE, a3: SIDE, a4: SIDE, b2: SIDE, b3: HALF, b4: TURNED };
  const step = { look: 'first' as const, unclear: {} as Record<string, string | null> };
  expect([...(await pickPhotos([shoe('a'), shoe('b')], data('a1', 'b1'), step))!]).toEqual([]);
  expect(Object.keys(step.unclear)).toEqual(['a', 'b']);
  resetSubrequests();
  const rest = await pickPhotos([shoe('a'), shoe('b')], data('a2', 'a3', 'a4', 'b2', 'b3', 'b4'), { ...step, look: 'rest' });
  expect(rest!.get('a')).toBe(`${url('a1')}#schraeg-158`);
  expect(rest!.get('b')).toBe(`${url('b3')}#schraeg-40`);
  expect(sent).toHaveLength(8);
});

it('ein Schuh fast verdeckt: auch als Notlösung nicht (Davin 24.12.: „immer 2 paar zu sehen“)', async () => {
  photos = { a1: { ...TURNED, pair: { noul: 0.8 } } };
  expect([...(await pickPhotos([shoe('a', 1)], data('a1')))!]).toEqual([['a', null]]);
});

it('auf dem Handy gilt ein stark gedrehtes Paar als „passt nicht“, sein Foto bleibt für die Notlösung gemerkt', async () => {
  photos = { a1: TURNED };
  const a = shoe('a', 1);
  expect((await remoteProvider().pickPhotos!([a]))!.get('a')).toBeNull();
  await deviceVerdicts();
  expect(knownVerdict(a)).toBeNull();
  // auch nach einem Neustart der App
  resetDeviceVerdicts();
  await deviceVerdicts();
  expect(knownVerdict(a)).toBeNull();
  expect(turnedPhoto(a)).toBe(`${url('a1')}#schraeg-158`);
  // eine ältere App kennt die Notlösung nicht: „kein Foto passt“
  const post = (extra: object) =>
    postApi('/api/photo-check', { products: [a], photos: data('a1'), ...extra }).then((r) => r.json());
  expect((await post({})).results).toEqual({ a: null });
  expect((await post({ turned: true })).results).toEqual({ a: `${url('a1')}#schraeg-158` });
});

it('fehlt eine Antwort oder scheitert ein Foto, prüft das bisherige Modell nur dieses Teil', async () => {
  photos = { a1: CLOTHES, b1: { ...CLOTHES, untidy: {} }, c1: 503 };
  oldSaysYes(2);
  const found = await pickPhotos([piece('a', 1), piece('b', 1), piece('c', 1)], data('a1', 'b1', 'c1'));
  expect([...found!.keys()].sort()).toEqual(['a', 'b', 'c']);
  expect(old).toHaveBeenCalledTimes(1);
  const asked = String(old.mock.calls[0][1].body);
  expect(asked).toContain('UklGRb1');
  expect(asked).toContain('UklGRc1');
  expect(asked).not.toContain('UklGRa1');
});

it('scheitern beide KIs, bleibt das Teil ungeprüft (nie ein ungeprüftes Foto zeigen)', async () => {
  photos = { a1: CLOTHES, b1: 503 };
  const found = await pickPhotos([piece('a', 1), piece('b', 1)], data('a1', 'b1'));
  expect([...found!]).toEqual([['a', url('a1')]]);
});

it('ein Foto passt nicht, das andere wurde nicht beurteilt → nicht „passt nicht“, sondern bisheriges Modell', async () => {
  photos = { a1: { ...CLOTHES, person: yes }, a2: 503 };
  oldSaysYes(1);
  const found = await pickPhotos([piece('a')], data('a1', 'a2'));
  expect(old).toHaveBeenCalledTimes(1);
  expect(found!.get('a')).toBe(url('a1'));
});

it('passen die Fotos nicht in die 10 Abrufe des Servers (ältere App), prüft gleich das bisherige Modell', async () => {
  oldSaysYes(4);
  for (let i = 0; i < 3; i++) takeSubrequest('ai');
  await pickPhotos([piece('a'), piece('b'), piece('c')], data('a1', 'a2', 'b1', 'b2', 'c1', 'c2'));
  expect(sent).toHaveLength(0);
  expect(old).toHaveBeenCalledTimes(1);
});

it('App und Server zusammen: höchstens 6 Fotos je Anfrage, jeder Schuh wird fertig geprüft', async () => {
  const list = Array.from({ length: 6 }, (_, i) => shoe(`s${i}x`));
  list.forEach((p, i) => [1, 2, 3, 4].forEach((n) => (photos[`${p.id}${n}`] = i === 0 ? FRONT : n === 4 ? FRONT : SIDE)));
  const clothes = ['p', 'q', 'r', 's'].map((id) => piece(id));
  clothes.forEach((p) => [1, 2].forEach((n) => (photos[`${p.id}${n}`] = CLOTHES)));
  const packs: number[] = [];
  const inner = global.fetch;
  global.fetch = (async (u: string, init: RequestInit) => {
    if (u === '/api/photo-check') packs.push(Object.keys(JSON.parse(String(init.body)).photos).length);
    return inner(u, init);
  }) as typeof fetch;
  const found = await remoteProvider().pickPhotos!([...list, ...clothes]);
  expect(found!.size).toBe(10);
  expect([...found!.values()].every(Boolean)).toBe(true);
  expect(found!.get('s0x')).toBe(`${url('s0x1')}#turn-5`);
  expect(found!.get('s1x')).toBe(`${url('s1x4')}#turn-5`);
  expect(Math.max(...packs)).toBeLessThanOrEqual(6);
  // jedes Foto nur einmal: 6 erste + 5 × 3 weitere + 4 × 2 Kleidung
  expect(new Set(sent.map((s) => s.name)).size).toBe(sent.length);
  expect(sent).toHaveLength(29);
  expect(old).not.toHaveBeenCalled();
});

// steht hinten: danach macht Decision 2 zehn Minuten Pause
it('Limit aufgebraucht (429): Decision 2 macht Pause, das bisherige Modell übernimmt ohne neuen Versuch', async () => {
  photos = { a1: 429, b1: CLOTHES };
  oldSaysYes(1);
  await pickPhotos([piece('a', 1)], data('a1'));
  expect(sent).toHaveLength(1);
  await pickPhotos([piece('b', 1)], data('b1'));
  expect(sent).toHaveLength(1);
  expect(old).toHaveBeenCalledTimes(2);
});

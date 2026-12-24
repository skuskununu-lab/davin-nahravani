/**
 * Davin 24.12.: „wenn die 100 % kommen und das Outfit angezeigt wird, dass es auch wirklich angezeigt wird, direkt“.
 * Der erste Look wird erst gezeigt, wenn seine Bilder freigestellt sind, und erst dann steht der Balken auf 100 %.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, useEffect } from 'react';
import { createRoot } from 'test-renderer';

import { askStylist, type FirstOutfit } from '@/services/ai';
import type { StylistResponseBody } from '@/services/ai/protocol';
import { defaultRequest, type Outfit, type Product } from '@/services/types';
import { AppProvider, useApp } from '@/state/AppState';
import { currentProgress } from '@/state/progress';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/services/ai', () => ({
  ...jest.requireActual('@/services/ai'),
  askStylist: jest.fn(),
  fetchServerStatus: jest.fn(async () => ({ ai: 'gemini', products: 'channel3', tryon: true })),
}));
const mockCuts = new Map<string, () => void>();
jest.mock('@/utils/keyedImage', () => ({
  keyedImageUri: (url: string) =>
    new Promise((done) => mockCuts.set(/c3-[\w-]+/.exec(url)![0], () => done('data:image/png;base64,AA'))),
  isUncuttable: () => false,
  isCropped: () => false,
}));
jest.mock('@/services/stats', () => ({ track: jest.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const piece = (id: string, slot: Product['slot'], type: Product['type']) =>
  ({
    id,
    slot,
    type,
    name: { de: id, en: id },
    brand: `Marke${'abcdefghij'[+id.at(-1)!]}x`,
    gender: 'men',
    colorName: { de: 'x', en: 'x' },
    colorHex: '#6E6A66',
    fabrics: [],
    warmth: 3,
    formality: 3,
    styles: [],
    occasions: [],
    price: 40,
    currency: 'EUR',
    tier: 'budget',
    shop: 'shop',
    url: 'https://shop.example/x',
    source: 'channel3',
    imageUrl: `https://img.example/${id}.jpg`,
    photoOk: true,
  }) as Product;
const look = (n: number): Outfit => ({
  id: `look-${n}`,
  title: `Look ${n}`,
  description: '',
  items: [
    piece(`c3-top-${n}`, 'top', 'sweater'),
    piece(`c3-hose-${n}`, 'bottom', 'trousers'),
    piece(`c3-schuh-${n}`, 'shoes', 'boots'),
  ],
  createdAt: 1,
  generatedBy: 'gemini',
  request: { ...defaultRequest(), gender: 'men' },
});
const answer = (outfits: Outfit[]) =>
  ({
    reply: '',
    outfits,
    request: defaultRequest(),
    mode: 'gemini',
    products: 'channel3',
    suggestions: [],
  }) as unknown as StylistResponseBody;

let app: ReturnType<typeof useApp>;
function Probe() {
  const state = useApp();
  useEffect(() => {
    app = state;
  });
  return null;
}
let root: ReturnType<typeof createRoot>;
let first: FirstOutfit;
let finish: (r: StylistResponseBody) => void;
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 10))));
const cut = async (...ids: string[]) => {
  ids.forEach((id) => mockCuts.get(id)!());
  await settle();
};

beforeEach(async () => {
  mockCuts.clear();
  await AsyncStorage.clear();
  await AsyncStorage.setItem('ob.user', JSON.stringify({ id: 'demo', name: 'Gast', provider: 'demo' }));
  (askStylist as jest.Mock).mockImplementation((_body, onFirst: FirstOutfit) => {
    first = onFirst;
    return new Promise((r) => (finish = r));
  });
  global.fetch = (async () => new Response('', { status: 404 })) as never;
  root = createRoot();
  await act(async () => {
    root.render(
      <AppProvider>
        <Probe />
      </AppProvider>,
    );
  });
  await settle();
});
afterEach(() => act(async () => root.unmount()));

/** startet eine Runde; `seen` hält fest, was in dem Moment da war, in dem die Ergebnis-Seite aufgeht */
async function create() {
  const seen: { percent: number; busy: boolean }[] = [];
  let ok: boolean | undefined;
  await act(async () => {
    void app
      .createOutfits(undefined, () => {
        seen.push({ percent: currentProgress().percent, busy: app.busy });
      })
      .then((r) => (ok = r));
  });
  return { seen, ok: () => ok };
}

test('Look 1 kommt erst, wenn alle seine Bilder fertig sind, und genau dann stehen 100 % da', async () => {
  const round = await create();
  await act(async () => first([look(1)], 2));
  await cut('c3-top-1', 'c3-hose-1');
  expect(round.seen).toEqual([]);
  expect(app.outfits).toEqual([]);
  expect(currentProgress().percent).toBeLessThan(100);

  await cut('c3-schuh-1');
  expect(round.seen).toEqual([{ percent: 100, busy: true }]);
  expect(app.outfits.map((o) => o.id)).toEqual(['look-1']);
  expect(app.pendingLooks).toBe(2);

  await act(async () => finish(answer([look(1), look(2), look(3)])));
  await settle();
  expect(app.outfits.map((o) => o.id)).toEqual(['look-1', 'look-2', 'look-3']);
  expect(app.pendingLooks).toBe(0);
  expect(app.busy).toBe(false);
  expect(round.seen).toHaveLength(1);
  expect(round.ok()).toBe(true);
});

test('kommen alle Looks auf einmal, bleibt der Balken stehen, bis Look 1 zu sehen ist', async () => {
  const round = await create();
  await act(async () => finish(answer([look(1), look(2), look(3)])));
  await settle();
  // vorher stand hier schon wieder der Knopf „Outfits erstellen“
  expect(app.busy).toBe(true);
  expect(round.seen).toEqual([]);
  await cut('c3-top-1', 'c3-hose-1', 'c3-schuh-1');
  expect(round.seen).toEqual([{ percent: 100, busy: true }]);
  expect(app.outfits).toHaveLength(3);
  expect(app.busy).toBe(false);
});

test('was fertig wird, während die Bilder von Look 1 noch laufen, kommt gleich mit', async () => {
  const round = await create();
  await act(async () => first([look(1)], 2));
  await act(async () => first([look(1), look(2)], 1));
  expect(app.outfits).toEqual([]);
  await cut('c3-top-1', 'c3-hose-1', 'c3-schuh-1');
  expect(round.seen).toHaveLength(1);
  expect(app.outfits.map((o) => o.id)).toEqual(['look-1', 'look-2']);
  expect(app.pendingLooks).toBe(1);
});

test('bricht die Runde nach Look 1 ab, wird er trotzdem gezeigt und nichts dreht sich weiter', async () => {
  const round = await create();
  await act(async () => first([look(1)], 2));
  await act(async () => finish({ ...answer([]), notice: 'weg' }));
  await cut('c3-top-1', 'c3-hose-1', 'c3-schuh-1');
  expect(round.seen).toHaveLength(1);
  expect(app.outfits.map((o) => o.id)).toEqual(['look-1']);
  expect(app.pendingLooks).toBe(0);
  expect(app.lastNotice).toBe('weg');
  expect(app.busy).toBe(false);
});

test('ein Foto, das nicht laden will, hält das Outfit höchstens 6 Sekunden auf', async () => {
  const round = await create();
  await act(async () => first([look(1)], 2));
  await cut('c3-top-1', 'c3-hose-1');
  await act(async () => void (await new Promise((r) => setTimeout(r, 5_500))));
  expect(round.seen).toEqual([]);
  await act(async () => void (await new Promise((r) => setTimeout(r, 700))));
  expect(round.seen).toHaveLength(1);
  expect(app.outfits).toHaveLength(1);
}, 10_000);

test('auf langsamen Handys zählen die 6 Sekunden ab dem letzten fertigen Bild', async () => {
  const round = await create();
  await act(async () => first([look(1)], 2));
  await act(async () => void (await new Promise((r) => setTimeout(r, 4_000))));
  await cut('c3-top-1');
  await act(async () => void (await new Promise((r) => setTimeout(r, 4_000))));
  // vorher ging hier nach 6 Sekunden eine leere Fläche auf
  expect(round.seen).toEqual([]);
  await cut('c3-hose-1', 'c3-schuh-1');
  expect(round.seen).toHaveLength(1);
}, 12_000);

/**
 * Fehlersuche in der ganzen App (Davin 23.12.: „guck generell mal über die App rüber … und fix das alles“):
 * Fehler, die nur im Zusammenspiel mehrerer Schritte auftreten.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, useEffect } from 'react';
import { AppState } from 'react-native';
import { createRoot } from 'test-renderer';

import { typedNumber } from '@/components/Stepper';
import { askStylist, fetchServerStatus } from '@/services/ai';
import { forgetFresh } from '@/services/products/fresh';
import { ADD_ITEM_ID } from '@/services/products/types';
import { defaultRequest, type Outfit, type OutfitRequest, type Product } from '@/services/types';
import { AppProvider, useApp } from '@/state/AppState';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/services/ai', () => ({
  ...jest.requireActual('@/services/ai'),
  askStylist: jest.fn(),
  fetchServerStatus: jest.fn(async () => ({ ai: 'gemini', products: 'channel3', tryon: true })),
}));
jest.mock('@/utils/keyedImage', () => ({ keyedImageUri: async () => null, isUncuttable: () => false, isCropped: () => false }));
jest.mock('@/services/stats', () => ({ track: jest.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const piece = (id: string, slot: Product['slot'], name: string, price = 40) =>
  ({
    id,
    slot,
    type: { top: 'sweater', bottom: 'trousers', shoes: 'boots' }[slot as string],
    name: { de: name, en: name },
    brand: 'B',
    gender: 'men',
    colorName: { de: 'x', en: 'x' },
    colorHex: '#6E6A66',
    fabrics: [],
    warmth: 3,
    formality: 3,
    styles: [],
    occasions: [],
    price,
    currency: 'EUR',
    tier: 'budget',
    shop: 'shop',
    url: 'https://shop.example/x',
    source: 'channel3',
    imageUrl: `https://img.example/${id}.jpg`,
    photoOk: true,
  }) as Product;
const look = (id: string, items: Product[], request: Partial<OutfitRequest> = {}): Outfit => ({
  id,
  title: id,
  description: '',
  items,
  createdAt: 1,
  generatedBy: 'gemini',
  request: { ...defaultRequest(), gender: 'men', ...request },
});
const TOP = piece('c3-top', 'top', 'Merino Pullover');
const PANTS = piece('c3-hose', 'bottom', 'Bundfaltenhose');
const [BOOTS, LOAFERS] = [piece('c3-boots', 'shoes', 'Chelsea Boots'), piece('c3-loafer', 'shoes', 'Loafer')];

let app: ReturnType<typeof useApp>;
function Probe() {
  const state = useApp();
  useEffect(() => {
    app = state;
  });
  return null;
}
let root: ReturnType<typeof createRoot>;
const wait = () => act(async () => void (await new Promise((r) => setTimeout(r, 50))));
async function start() {
  root = createRoot();
  await act(async () => {
    root.render(
      <AppProvider>
        <Probe />
      </AppProvider>,
    );
  });
  await wait();
}
/** was als Nächstes von der KI kommt; asked = alle Anfragen, die bei ihr angekommen sind */
const asked: Parameters<typeof askStylist>[0][] = [];
const answer = (result: object | ((r: OutfitRequest) => object)) =>
  jest.mocked(askStylist).mockImplementationOnce(async (body) => {
    asked.push(body);
    const base = { mode: 'gemini', products: 'channel3', reply: 'ok', request: body.request, outfits: [] };
    return { ...base, ...(typeof result === 'function' ? result(body.request) : result) } as never;
  });

beforeEach(async () => {
  forgetFresh();
  asked.length = 0;
  global.fetch = (async (url: string, init?: { body?: string }) => {
    if (!String(url).includes('/api/fresh')) return new Response('', { status: 404 });
    const items = (JSON.parse(init!.body!).ids as string[]).map((id) => ({ id, status: 'unknown' }));
    return new Response(JSON.stringify({ items }));
  }) as never;
  await AsyncStorage.clear();
  await AsyncStorage.setItem('ob.user', JSON.stringify({ id: 'demo', name: 'Gast', provider: 'demo' }));
});
afterEach(() => act(async () => root.unmount()));

test('„Schuhe dazu“ doppelt angetippt: es bleibt bei einem Paar Schuhe', async () => {
  await AsyncStorage.setItem('ob.looks.demo', JSON.stringify([look('a', [TOP, PANTS], { slots: ['top', 'bottom'] })]));
  await start();
  const add = { ...BOOTS, id: ADD_ITEM_ID };
  await act(async () => void (await Promise.all([app.swapItem({ id: 'a', request: defaultRequest() }, add, BOOTS), app.swapItem({ id: 'a', request: defaultRequest() }, add, LOAFERS)])));
  expect(app.outfits[0].items.map((p) => p.slot)).toEqual(['top', 'bottom', 'shoes']);
});

test('Chat nach Umstellung Damen/Herren: die neue Wahl gilt, die Wünsche aus dem Chat bleiben', async () => {
  await start();
  await act(async () => app.updateRequest({ gender: 'women' }));
  answer((r) => ({ request: { ...r, maxBudget: 200 }, outfits: [look('a', [TOP, PANTS, BOOTS])] }));
  await act(async () => app.sendChat('bis 200 Euro'));
  await act(async () => app.updateRequest({ gender: 'men' }));
  answer({ outfits: [look('b', [TOP, PANTS, BOOTS])] });
  await act(async () => app.sendChat('etwas eleganter'));
  expect([asked[1].request.gender, asked[1].request.maxBudget]).toEqual(['men', 200]);
});

test('Budget-Frage bei einem gemerkten Teil: es geht um das ganze Budget, und das Teil bleibt im Outfit', async () => {
  await start();
  await act(async () => app.updateRequest({ gender: 'men', maxBudget: 200 }));
  // für den Rest bleiben 100 €, die KI-Seite fragt deshalb nach 110 €
  const wish = piece('c3-wunsch', 'top', 'Kaschmir Pullover', 100);
  answer((r) => ({
    request: r,
    budgetAsk: {
      max: 100,
      raised: 110,
      outfits: [look('teurer', [wish, piece('c3-h', 'bottom', 'Hose', 60), { ...BOOTS, price: 50 }])],
    },
  }));
  let ok = false;
  await act(async () => void (ok = await app.outfitsWithPiece(wish)));
  expect(ok).toBe(true);
  expect(app.budgetAsk).toMatchObject({ max: 200, raised: 220 });
  await act(async () => void (await app.answerBudgetAsk(true)));
  expect(app.outfits.map((o) => o.id)).toEqual(['teurer']);
  expect(app.outfits[0].items.map((p) => p.id)).toContain(wish.id);
});

test('ohne Netz gestartet: beim Zurückkommen in die App fragt sie den Server noch einmal', async () => {
  jest.mocked(fetchServerStatus).mockResolvedValueOnce({ ai: 'offline', products: 'demo', tryon: false });
  const listen = jest.mocked(AppState.addEventListener);
  listen.mockClear();
  await start();
  expect(app.productMode).toBe('demo');
  await act(async () => listen.mock.calls.forEach(([, changed]) => (changed as (s: string) => void)('active')));
  expect([app.aiMode, app.productMode, app.tryOnReady]).toEqual(['gemini', 'channel3', true]);
});

test('Stil-Fotos: nach einem Neustart zeigt die Vorschau das gespeicherte Foto, nicht die weggeräumte Datei', async () => {
  await start();
  await act(async () => app.addFormRefs([{ uri: 'file:///cache/weg.jpg', base64: 'AAAA', mimeType: 'image/jpeg' }]));
  await wait();
  await act(async () => root.unmount());
  await start();
  expect(app.formRefs).toEqual([{ uri: 'data:image/jpeg;base64,AAAA', base64: 'AAAA', mimeType: 'image/jpeg' }]);
});

test('„Danke“ im Chat: keine neue Runde, die Outfits bleiben; „Ok“ auf eine Frage geht an die KI', async () => {
  await start();
  answer({ outfits: [look('a', [TOP, PANTS, BOOTS])], reply: 'Hier sind 3 Looks.' });
  await act(async () => app.sendChat('Outfit fürs Büro'));
  await act(async () => app.sendChat('Danke!'));
  await act(async () => app.sendChat('ok'));
  expect(asked).toHaveLength(1);
  expect(app.outfits.map((o) => o.id)).toEqual(['a']);
  expect(app.messages.at(-1)).toMatchObject({ role: 'assistant' });
  answer({ reply: 'Soll es wärmer sein?' });
  await act(async () => app.sendChat('für den Winter'));
  answer({ outfits: [look('b', [TOP, PANTS, LOAFERS])] });
  await act(async () => app.sendChat('ok'));
  expect(asked).toHaveLength(3);
});

test('neuer Chat: die Budget-Frage von vorher ist weg, ein „Hallo“ startet keine Runde', async () => {
  await start();
  answer((r) => ({ request: r, budgetAsk: { max: 100, raised: 110, outfits: [] } }));
  await act(async () => app.sendChat('bis 100 Euro'));
  await act(async () => app.newChat());
  jest.mocked(askStylist).mockClear();
  await act(async () => app.sendChat('Hallo'));
  expect(askStylist).not.toHaveBeenCalled();
});

test('Chat ohne Ergebnis: der Hinweis steht allein da, ohne leere Zeilen davor', async () => {
  await start();
  answer({ reply: '', notice: 'Gerade nichts gefunden.' });
  await act(async () => app.sendChat('etwas in Lila'));
  expect(app.messages.at(-1)!.text).toBe('Gerade nichts gefunden.');
});

test('Temperatur tippen: Komma und Punkt sind Nachkommastellen, das lange Minus zählt', () => {
  expect(['12,5', '12.5', '3,4', '−5', '-5', '18', '18°', '-', ''].map(typedNumber)).toEqual([13, 13, 3, -5, -5, 18, 18, null, null]);
});

test('Outfit des Tages: neue Fassung (andere Größe) gilt auch, wenn es schon offen war; eigene Änderungen bleiben', async () => {
  await start();
  const before = look('tag', [TOP, PANTS, BOOTS]);
  const other = look('tag', [TOP, PANTS, LOAFERS]);
  await act(async () => app.showDaily(before));
  await act(async () => app.updateDaily(before, other));
  expect(app.today).toBe(other);
  // inzwischen selbst getauscht: das zählt
  await act(async () => app.updateDaily(before, before));
  expect(app.today).toBe(other);
});

test('Formular nach einem Chat: nur Fotos und Knöpfe zählen, alte Chat-Wünsche nicht (Davin 24.12.)', async () => {
  await start();
  answer({ outfits: [look('a', [TOP, PANTS, BOOTS])] });
  await act(async () => app.sendChat('Old Money fürs Büro'));
  await act(async () => app.addFormRefs([{ uri: 'x', base64: 'GOTH', mimeType: 'image/jpeg' }]));
  answer({ outfits: [look('b', [TOP, PANTS, BOOTS])] });
  await act(async () => void (await app.createOutfits()));
  expect(asked[1].history ?? []).toEqual([]);
  expect(asked[1].images).toEqual([{ base64: 'GOTH', mimeType: 'image/jpeg' }]);
  // im Chat selbst bleibt das Gesagte dabei
  answer({ outfits: [look('c', [TOP, PANTS, BOOTS])] });
  await act(async () => app.sendChat('etwas wärmer'));
  expect(asked[2].history?.[0]).toEqual({ role: 'user', text: 'Old Money fürs Büro' });
});

test('Stilfotos: im Formular höchstens 10, im Chat höchstens 5 (Davin 25.12.)', async () => {
  await start();
  const photos = Array.from({ length: 12 }, (_, i) => ({ uri: `${i}`, base64: `FOTO${i}`, mimeType: 'image/jpeg' as const }));
  await act(async () => app.addFormRefs(photos.slice(0, 5)));
  await act(async () => app.addFormRefs(photos.slice(5)));
  expect(app.formRefs).toHaveLength(10);
  answer({ outfits: [look('a', [TOP, PANTS, BOOTS])] });
  await act(async () => app.sendChat('so in der Art', photos));
  expect(asked[0].images).toHaveLength(5);
});

test('„Neu mischen“ nimmt die Fotos und Worte der gezeigten Outfits, nicht die der Startseite', async () => {
  await start();
  await act(async () => app.addFormRefs([{ uri: 'x', base64: 'HOME', mimeType: 'image/jpeg' }]));
  answer({ outfits: [look('a', [TOP, PANTS, BOOTS])] });
  await act(async () => app.sendChat('so in der Art', [{ uri: 'y', base64: 'CHAT', mimeType: 'image/jpeg' }]));
  answer({ outfits: [look('b', [TOP, PANTS, LOAFERS])] });
  await act(async () => void (await app.shuffleOutfits()));
  const { message, images, history, request } = asked[0];
  expect(images).toEqual([{ base64: 'CHAT', mimeType: 'image/jpeg' }]);
  // genau dieselbe Frage: die Stil-Recherche von eben passt noch, es kommt keine neue dazu
  expect(asked[1]).toMatchObject({ message, images, history, request });
  // danach wieder das Formular: Neu mischen folgt dem Formular
  answer({ outfits: [look('c', [TOP, PANTS, BOOTS])] });
  await act(async () => void (await app.createOutfits()));
  answer({ outfits: [look('d', [TOP, PANTS, BOOTS])] });
  await act(async () => void (await app.shuffleOutfits()));
  expect(asked[3].images).toEqual([{ base64: 'HOME', mimeType: 'image/jpeg' }]);
  expect(asked[3].message).toBeUndefined();
});

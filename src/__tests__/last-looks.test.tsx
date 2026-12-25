/**
 * Davin 22.12.: „View“ zeigte nicht die neuen Outfits, sie standen erst unter „Meine letzten Outfits“.
 * `outfits` sind immer die zuletzt erstellten, egal ob vorher oder zwischendurch das „Outfit des Tages“ offen war.
 */
import { act, useEffect } from 'react';
import { createRoot } from 'test-renderer';

import { askStylist } from '@/services/ai';
import type { Outfit } from '@/services/types';
import { AppProvider, useApp } from '@/state/AppState';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/services/ai', () => ({
  ...jest.requireActual('@/services/ai'),
  askStylist: jest.fn(),
  fetchServerStatus: async () => ({ ai: 'gemini', products: 'channel3', tryon: true }),
}));
jest.mock('@/utils/keyedImage', () => ({ keyedImageUri: async () => null }));
jest.mock('@/services/stats', () => ({ track: jest.fn() }));

const look = (id: string) => ({ id, title: id, items: [], request: { gender: 'men' } }) as unknown as Outfit;
const [a, b, c, day] = ['a', 'b', 'c', 'tag'].map(look);

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let app: ReturnType<typeof useApp>;
function Probe() {
  const state = useApp();
  useEffect(() => {
    app = state;
  });
  return null;
}
const ids = () => app.outfits.map((o) => o.id);

/** eine Runde, deren Meldungen der Test selbst auslöst */
function round() {
  let first!: (list: Outfit[], pending: number) => void;
  let finish!: () => void;
  jest.mocked(askStylist).mockImplementationOnce((body, onFirst) => {
    first = onFirst!;
    return new Promise((done) => {
      finish = () =>
        done({ mode: 'gemini', products: 'channel3', reply: '', request: body.request, outfits: [a, b, c] } as never);
    });
  });
  return { first: (list: Outfit[], pending: number) => first(list, pending), finish: () => finish() };
}

let root: ReturnType<typeof createRoot>;
afterEach(() => act(async () => root.unmount()));
beforeEach(async () => {
  root = createRoot();
  await act(async () => {
    root.render(
      <AppProvider>
        <Probe />
      </AppProvider>,
    );
  });
});

test('Outfit des Tages offen, während Look 2 und 3 entstehen: die neuen Looks liegen in outfits', async () => {
  const run = round();
  let made!: Promise<boolean>;
  await act(async () => {
    made = app.createOutfits({}, () => {});
  });
  await act(async () => run.first([a], 2));
  await act(async () => app.showDaily(day));
  await act(async () => {
    run.finish();
    await made;
  });
  expect(ids()).toEqual(['a', 'b', 'c']);
});

test('Outfit des Tages vorher offen und alle Looks auf einmal fertig: alle drei liegen in outfits', async () => {
  await act(async () => app.showDaily(day));
  const run = round();
  let made!: Promise<boolean>;
  await act(async () => {
    made = app.createOutfits({}, () => {});
  });
  await act(async () => {
    run.first([a], 2);
    run.first([a, b], 1);
    run.finish();
    await made;
  });
  expect(ids()).toEqual(['a', 'b', 'c']);
});

test('nach dem Outfit des Tages findet der Chat seine Outfits noch', async () => {
  const run = round();
  let made!: Promise<boolean>;
  await act(async () => {
    made = app.createOutfits();
  });
  await act(async () => {
    run.finish();
    await made;
  });
  await act(async () => app.showDaily(day));
  expect(app.findOutfit('b')).toBeTruthy();
});

describe('„Mit 111 € neu suchen“ (Mac-Prüfung 25.12.)', () => {
  const piece = { slot: 'top', type: 'shirt', source: 'channel3', colorHex: '#ffffff', colorName: {}, fabrics: [] };
  const dear = (id: string, price: number) =>
    ({
      ...look(id),
      createdAt: Date.now(),
      items: [{ ...piece, id: `top-${id}`, name: { de: id, en: id }, brand: id, price }],
      request: { gender: 'men', maxBudget: 100 },
      budget: { max: 100, total: price, ok: false },
    }) as unknown as Outfit;
  const answer = (outfits: Outfit[]) =>
    jest.mocked(askStylist).mockImplementationOnce(
      async (body) => ({ mode: 'gemini', products: 'channel3', reply: '', request: body.request, outfits }) as never,
    );
  const last = () => jest.mocked(askStylist).mock.calls.at(-1)!;

  test.each(['Formular', 'Chat'])('%s: das passende Outfit bleibt, die KI plant wirklich neue', async (way) => {
    answer([dear('x', 110.56), dear('y', 163.77)]);
    await act(async () => void (await app.createOutfits({ maxBudget: 100 })));
    answer([]);
    await act(async () => void (await (way === 'Chat' ? app.sendChat('Mit 111 € Budget', undefined, 111) : app.createOutfits({ maxBudget: 111 }))));
    const [body, , , , shown, keep] = last();
    expect([body.shown, shown, keep!.map((o) => o.id)]).toEqual([undefined, undefined, ['x']]);
    // auch wenn danach nichts Neues kommt, steht es als „im Budget“ da
    expect(app.outfits.find((o) => o.id === 'x')!.budget).toMatchObject({ max: 111, ok: true });
  });

  test('andere Nachricht mit Budget: wie bisher, nichts wird festgehalten', async () => {
    answer([dear('x', 110.56)]);
    await act(async () => void (await app.createOutfits({ maxBudget: 100 })));
    answer([]);
    await act(async () => void (await app.sendChat('andere Schuhe, Budget 111 €')));
    const [body, , , , , keep] = last();
    expect([body.shown!.length, keep]).toEqual([1, []]);
  });
});

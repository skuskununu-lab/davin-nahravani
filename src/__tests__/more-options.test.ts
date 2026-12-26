/** „Weitere Schuhe / Teile prüfen“ (Davin 23.12.): pro Tipp 3 neue Teile, solange noch genug übrig sind, bei allen Arten */
import { findMoreOptions, MAX_PER_TAP } from '@/services/products/moreOptions';
import { loadPhotoData } from '@/services/products/photoData';
import { rememberVerdicts, resetDeviceVerdicts } from '@/services/products/photoVerdicts';
import type { Product } from '@/services/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
const mockStock = jest.fn();
const mockPick = jest.fn();
jest.mock('@/services/products/remote', () => ({ remoteProvider: () => ({ stock: mockStock, pickPhotos: mockPick }) }));

type Slot = Product['slot'];
/** keine Größe eingestellt */
const NO_SIZE = {};
let run = 0;
/** n ungeprüfte Teile; Nummern beginnen bei 0 */
const pieces = (n: number, slot: Slot = 'shoes') =>
  Array.from({ length: n }, (_, i) => ({ id: `c3-${run}-${i}`, slot, gender: 'men', source: 'channel3', name: { de: 'x', en: 'x' } }) as Product);
const nr = (p: Product) => Number(p.id.split('-')[2]);

/** KI-Prüfung: good = Foto passt, silent = keine Antwort zu diesem Teil */
function ai(good: (n: number) => boolean, silent: (n: number) => boolean = () => false) {
  mockPick.mockImplementation(async (batch: Product[], onPart: (m: Map<string, string | null>) => void) => {
    const seen = batch.filter((p) => !silent(nr(p))).map((p) => [p, good(nr(p)) ? `https://img.example/${p.id}` : null] as [Product, string | null]);
    void rememberVerdicts(seen);
    if (seen.length) onPart(new Map(seen.map(([p, url]) => [p.id, url])));
    return seen.length ? new Map(seen.map(([p, url]) => [p.id, url])) : null;
  });
}
const checked = () => mockPick.mock.calls.flatMap(([batch]) => (batch as Product[]).map(nr));

beforeEach(() => {
  run++;
  resetDeviceVerdicts();
  mockPick.mockReset();
  mockStock.mockReset().mockResolvedValue(new Map());
});

it.each<Slot>(['shoes', 'bottom', 'top', 'outer', 'head', 'accessory'])('25 übrig → mindestens 3 neue Teile mit einem Tipp (%s)', async (slot) => {
  ai((n) => n % 5 === 4); // nur jedes fünfte Foto passt: ein Paket mit 4 Teilen brächte keins
  const shown: string[] = [];
  const r = await findMoreOptions(pieces(25, slot), NO_SIZE, (ids) => shown.push(...ids));
  expect(r.found).toBeGreaterThanOrEqual(3);
  expect(shown).toHaveLength(r.found);
});

it('hört auf, sobald genug da sind (kostet nicht mehr als nötig)', async () => {
  ai(() => true);
  await findMoreOptions(pieces(100), NO_SIZE, () => {});
  expect(checked().length).toBeLessThanOrEqual(12); // höchstens 3 Pakete gleichzeitig
  mockPick.mockClear();
  await findMoreOptions(pieces(100, 'bottom'), NO_SIZE, () => {});
  expect(checked().length).toBeLessThanOrEqual(8);
});

it('prüft pro Tipp höchstens 24 Fotos, auch wenn keins passt', async () => {
  ai(() => false);
  const r = await findMoreOptions(pieces(150), NO_SIZE, () => {});
  expect(checked()).toHaveLength(MAX_PER_TAP);
  expect(r).toMatchObject({ found: 0, refused: MAX_PER_TAP });
});

it('Ausverkauftes kostet keine KI, wird nicht angeboten und zählt nicht als neues Teil', async () => {
  mockStock.mockImplementation(async (list: Product[]) => new Map(list.filter((p) => nr(p) < 8).map((p) => [p.id, null])));
  ai(() => true);
  const list = pieces(20);
  const r = await findMoreOptions(list, NO_SIZE, () => {});
  expect(Math.min(...checked())).toBe(8);
  expect(r.found).toBeGreaterThanOrEqual(3);
  expect(r.gone).toEqual(expect.arrayContaining(list.slice(0, 8).map((p) => p.id)));
});

it('Teile ohne Antwort blockieren die Liste nicht: im selben Tipp geht es weiter, beim nächsten kommen sie zuletzt', async () => {
  ai((n) => n >= 8, (n) => n < 8);
  const list = pieces(20);
  expect((await findMoreOptions(list, NO_SIZE, () => {})).found).toBeGreaterThanOrEqual(3);
  mockPick.mockClear();
  await findMoreOptions([...list.slice(0, 8), ...list.slice(16)], NO_SIZE, () => {});
  expect(checked().slice(0, 4).sort()).toEqual([16, 17, 18, 19]);
});

it('gar keine Antwort → die App sagt: gerade nicht erreichbar, auch wenn ein Teil ausverkauft ist', async () => {
  mockPick.mockResolvedValue(null);
  mockStock.mockImplementation(async (list: Product[]) => new Map(list.filter((p) => nr(p) === 0).map((p) => [p.id, null])));
  expect(await findMoreOptions(pieces(10), NO_SIZE, () => {})).toMatchObject({ found: 0, down: true });
});

it('wartet nicht auf den Rest, wenn 3 neue schon da sind', async () => {
  mockPick.mockImplementation((batch: Product[], onPart: (m: Map<string, string>) => void) => {
    onPart(new Map(batch.slice(0, 3).map((p) => [p.id, 'https://img.example/a'])));
    return new Promise(() => {}); // langsames zweites Paket
  });
  expect((await findMoreOptions(pieces(25), NO_SIZE, () => {})).found).toBeGreaterThanOrEqual(3);
});

it('was danach noch fertig wird, verschiebt die Liste nicht und ist beim nächsten Tipp sofort da, ohne KI', async () => {
  let finishSecond = () => {};
  mockPick.mockImplementation(async (batch: Product[], onPart: (m: Map<string, string>) => void) => {
    await new Promise<void>((go) => (nr(batch[0]) === 0 ? setTimeout(go, 20) : (finishSecond = go)));
    await rememberVerdicts(batch.map((p) => [p, 'https://img.example/a']));
    onPart(new Map(batch.map((p) => [p.id, 'https://img.example/a'])));
  });
  const list = pieces(20, 'top');
  const shown: string[] = [];
  expect((await findMoreOptions(list, NO_SIZE, (ids) => shown.push(...ids))).found).toBe(4);
  finishSecond();
  await new Promise((r) => setTimeout(r, 20));
  expect(shown).toHaveLength(4);
  mockPick.mockClear();
  expect((await findMoreOptions(list.slice(4), NO_SIZE, () => {})).found).toBe(4);
  expect(mockPick).not.toHaveBeenCalled();
});

it('Foto lädt auf dem Handy nicht → Teil verschwindet aus der Liste, statt jedes Mal zu blockieren', async () => {
  const list = pieces(6).map((p) => ({ ...p, gallery: [`https://cdn.trychannel3.com/${p.id}`] }));
  mockStock.mockImplementation(async (ps: Product[]) => new Map(ps.map((p) => [p.id, p])));
  mockPick.mockImplementation(async (ps: Product[]) => (await loadPhotoData(ps)) ?? null);
  const fetch = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('403'));
  const r = await findMoreOptions(list, NO_SIZE, () => {});
  expect(r.gone.sort()).toEqual(list.map((p) => p.id));
  expect(r.down).toBe(false);
  fetch.mockRestore();
});

describe('stark gedrehte Paare (Davin 24.12.: nur als Notlösung, wenn es sonst zu wenig findet)', () => {
  /** Schuhe, die die KI als stark gedreht erkennt; alle anderen passen nur, wenn good es sagt */
  const turnedAi = (turned: (n: number) => boolean, good: (n: number) => boolean) =>
    mockPick.mockImplementation(async (batch: Product[], onPart: (m: Map<string, string | null>) => void) => {
      const url = (p: Product) => (good(nr(p)) ? 'https://img.example/a#turn-10' : null);
      void rememberVerdicts(batch.map((p) => [p, turned(nr(p)) ? 'https://img.example/a#schraeg-158' : url(p)]));
      onPart(new Map(batch.map((p) => [p.id, url(p)])));
    });
  const tap = async (list: Product[], max?: number) => {
    const shown: number[] = [];
    const r = await findMoreOptions(list, NO_SIZE, (ids) => shown.push(...ids.map((id) => Number(id.split('-')[2]))), max);
    return { r, shown };
  };

  it('fehlen nach dem Suchen noch welche, füllen sie auf 3 auf; Ausverkauftes nicht', async () => {
    mockStock.mockImplementation(async (list: Product[]) => new Map(list.filter((p) => nr(p) === 1).map((p) => [p.id, null])));
    turnedAi((n) => n < 6, (n) => n === 9);
    const list = pieces(12);
    await rememberVerdicts([[list[1], 'https://img.example/a#schraeg-158']]);
    const { r, shown } = await tap(list);
    expect(shown).toEqual([9, 0, 2]);
    expect(r).toMatchObject({ found: 3, gone: [list[1].id] });
  });
  it('findet es genug andere, bleiben sie draußen', async () => {
    turnedAi((n) => n < 3, (n) => n >= 3);
    const { shown } = await tap(pieces(12));
    expect(shown.length).toBeGreaterThanOrEqual(3);
    expect(Math.min(...shown)).toBeGreaterThanOrEqual(3);
  });
  it('ohne Tippen kommen sie nicht', async () => {
    turnedAi(() => true, () => false);
    expect((await tap(pieces(12), 4)).r.found).toBe(0);
  });
});

it('ohne Tippen (Auswahl wird geöffnet) bleibt es bei einem Prüf-Paket', async () => {
  ai(() => false);
  await findMoreOptions(pieces(25), NO_SIZE, () => {}, 4);
  expect(checked()).toEqual([0, 1, 2, 3]);
});

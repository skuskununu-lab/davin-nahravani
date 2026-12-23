/** Shop-Fotos auf dem Gerät laden (photoData.ts) – fetch wird simuliert */
import { CATALOG } from '@/data/catalog';
import { loadPhotoData } from '@/services/products/photoData';
import type { Product } from '@/services/types';
import { shrinkShopPhoto } from '@/utils/images';

jest.mock('@/utils/images', () => ({ shrinkShopPhoto: jest.fn(async () => 'UklGRklein') }));

const url = (n: string) => `https://cdn.trychannel3.com/${n}`;
const item = (slot: Product['slot'], gallery: string[]): Product => ({ ...CATALOG[0], id: gallery[0], slot, gallery });
const fetchMock = jest.fn();
beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});
const answer = (bytes: Uint8Array, ok = true) => ({ ok, arrayBuffer: async () => bytes.buffer });

it('lädt nur die Fotos, die geprüft werden (Kleidung 2, Schuhe 4), und nur vom Channel3-Bildserver', async () => {
  fetchMock.mockImplementation(async () => answer(new Uint8Array([82, 73, 70, 70])));
  const data = await loadPhotoData([
    item('top', [url('a1'), url('a2'), url('a3')]),
    item('shoes', [url('s1'), url('s2'), url('s3'), url('s4'), url('s5')]),
    item('bottom', ['https://fremd.example/x']),
  ]);
  expect(Object.keys(data!)).toEqual(['a1', 'a2', 's1', 's2', 's3', 's4'].map(url));
  expect(data![url('a1')]).toBe(btoa('RIFF'));
});

it('Schuhe in zwei Schritten: erst nur das erste Foto, danach nur die weiteren (nichts doppelt)', async () => {
  fetchMock.mockImplementation(async () => answer(new Uint8Array([82, 73, 70, 70])));
  const shoe = [item('shoes', [url('s1'), url('s2'), url('s3'), url('s4'), url('s5')])];
  expect(Object.keys((await loadPhotoData(shoe, 'first'))!)).toEqual([url('s1')]);
  expect(Object.keys((await loadPhotoData(shoe, 'rest'))!)).toEqual(['s2', 's3', 's4'].map(url));
});

it('nicht ladbare Fotos fehlen einfach; geht gar keins, kommt undefined', async () => {
  fetchMock.mockImplementation(async (u: string) => {
    if (u.endsWith('a1')) throw new Error('weg');
    return answer(new Uint8Array([1]), !u.endsWith('b1'));
  });
  expect(Object.keys((await loadPhotoData([item('top', [url('a1'), url('a2')])]))!)).toEqual([url('a2')]);
  expect(await loadPhotoData([item('top', [url('b1')])])).toBeUndefined();
});

it('Fotos über 40 KB werden auf dem Handy verkleinert; klappt es nicht, geht das Original mit (nur nicht über 600 KB)', async () => {
  const bytes = (n: number) => new Uint8Array(n).fill(65);
  const size: Record<string, number> = { klein: 40_000, riesig: 700_000 };
  fetchMock.mockImplementation(async (u: string) => answer(bytes(size[u.split('/').pop()!] ?? 60_000)));
  const load = async (n: string) => (await loadPhotoData([item('top', [url(n)])]))?.[url(n)];
  expect(await load('klein')).toBe(btoa('A'.repeat(40_000)));
  expect(shrinkShopPhoto).not.toHaveBeenCalled();
  expect(await load('mittel')).toBe('UklGRklein');
  expect(await load('riesig')).toBe('UklGRklein');
  jest.mocked(shrinkShopPhoto).mockRejectedValue(new Error('kaputt'));
  expect(await load('kaputt')).toBe(btoa('A'.repeat(60_000)));
  expect(await load('riesig')).toBeUndefined();
});

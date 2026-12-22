/** Shop-Fotos auf dem Gerät laden (photoData.ts) – fetch wird simuliert */
import { CATALOG } from '@/data/catalog';
import { loadPhotoData } from '@/services/products/photoData';
import type { Product } from '@/services/types';
import { shrinkImage } from '@/utils/images';

jest.mock('@/utils/images', () => ({ shrinkImage: jest.fn(async () => ({ base64: '/9j/klein' })) }));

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

it('sehr große Fotos werden vor dem Schicken verkleinert', async () => {
  fetchMock.mockImplementation(async () => answer(new Uint8Array(700_000)));
  expect(await loadPhotoData([item('top', [url('gross')])])).toEqual({ [url('gross')]: '/9j/klein' });
  expect(shrinkImage).toHaveBeenCalledTimes(1);
});

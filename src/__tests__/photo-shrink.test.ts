/**
 * iPhone: das Shopfoto wird vor dem Freistellen verkleinert. Dabei muss gemittelt werden, sonst bleibt das Rauschen
 * drin und neben der Hose bleiben Schattenreste stehen (Davin 24.12.). Läuft hier mit dem echten Skia.
 */
import { AlphaType, ColorType, Skia } from '@shopify/react-native-skia';
import { JsiSkApi } from '@shopify/react-native-skia/lib/commonjs/skia/web/JsiSkia';
import CanvasKitInit from 'canvaskit-wasm';
import { join } from 'path';

import { keyedImageUri } from '@/utils/keyedImage.native';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

jest.mock('@shopify/react-native-skia', () => ({
  ...jest.requireActual('@shopify/react-native-skia/lib/commonjs/skia/types'),
  Skia: {},
}));

const mockSeen: { data: Uint8Array; width: number; height: number }[] = [];
jest.mock('@/utils/keyCutout', () => ({
  KEY_MAX_SIZE: 640,
  keyOutBackground: (img: (typeof mockSeen)[number]) => {
    mockSeen.push(img);
    return null;
  },
}));

beforeAll(async () => {
  const kit = await CanvasKitInit({ locateFile: (f: string) => join(__dirname, '../../node_modules/canvaskit-wasm/bin', f) });
  Object.assign(Skia, JsiSkApi(kit));
});

it.each([1200, 2000, 3000])('Foto mit %i Pixeln: auf 640 verkleinert, das Rauschen ist weg, die Kante bleibt scharf', async (size) => {
  // links Grund 200, rechts Teil 60, dazu Rauschen (jedes Pixel ±20)
  const photo = new Uint8Array(size * size * 4).fill(255);
  for (let i = 0; i < size * size; i++) {
    const v = (i % size < size / 2 ? 200 : 60) + ((i * 7919 + (i >> 7) * 31) % 41) - 20;
    photo.set([v, v, v], i * 4);
  }
  const image = Skia.Image.MakeImage({ width: size, height: size, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Unpremul }, Skia.Data.fromBytes(photo), size * 4)!;
  Object.assign(Skia.Image, { MakeImageFromEncoded: () => image });
  Object.assign(Skia.Data, { fromURI: async () => Skia.Data.fromBytes(photo.subarray(0, 4)) });

  await keyedImageUri(`https://cdn.test/${size}.jpg`);
  const { data, width, height } = mockSeen.pop()!;
  expect([width, height]).toEqual([640, 640]);
  const at = (x: number, y: number) => data[(y * width + x) * 4];
  let off = 0;
  for (let y = 0; y < 640; y++) for (let x = 0; x < 300; x++) off += (at(x, y) - 200) ** 2;
  // vorher 11,8: genauso viel wie im großen Foto
  expect(Math.sqrt(off / 640 / 300)).toBeLessThan(size < 1280 ? 10.5 : 7);
  expect(at(316, 320) - at(323, 320)).toBeGreaterThan(100);
  // das 3000er-Foto braucht auf einem ausgelasteten Rechner länger als die üblichen 5 Sekunden
}, 20_000);

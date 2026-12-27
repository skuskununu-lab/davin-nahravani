/**
 * Freigestellte Bilder auf dem Handy behalten (gespeicherte Outfits + Outfit des Tages) – mit nachgebautem
 * Dateisystem. Wichtig: zurück kommt GENAU dieselbe data-URI (Aussehen unverändert).
 */
/* eslint-disable @typescript-eslint/no-require-imports -- Module je „Neustart“ frisch laden (jest.isolateModules) */
import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';

type Entry = { content: string; mtime: number };
const mockFs = new Map<string, Entry | 'dir'>();
let mockClock = 0;

jest.mock('expo-file-system', () => {
  const join2 = (...parts: (string | { uri: string })[]) => parts.map((p) => (typeof p === 'string' ? p : p.uri)).join('/');
  class Directory {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = join2(...parts);
    }
    get name() {
      return this.uri.split('/').pop()!;
    }
    get exists() {
      return mockFs.get(this.uri) === 'dir';
    }
    create() {
      mockFs.set(this.uri, 'dir');
    }
    delete() {
      [...mockFs.keys()].filter((k) => k === this.uri || k.startsWith(this.uri + '/')).forEach((k) => mockFs.delete(k));
    }
    list() {
      return [...mockFs.entries()]
        .filter(([k]) => k.startsWith(this.uri + '/') && !k.slice(this.uri.length + 1).includes('/'))
        .map(([k, v]) => (v === 'dir' ? new Directory(k) : new File(k)));
    }
  }
  class File {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = join2(...parts);
    }
    get name() {
      return this.uri.split('/').pop()!;
    }
    get exists() {
      const e = mockFs.get(this.uri);
      return !!e && e !== 'dir';
    }
    get size() {
      const e = mockFs.get(this.uri);
      return e && e !== 'dir' ? e.content.length : 0;
    }
    get modificationTime() {
      const e = mockFs.get(this.uri);
      return e && e !== 'dir' ? e.mtime : null;
    }
    async text() {
      const e = mockFs.get(this.uri);
      if (!e || e === 'dir') throw new Error('missing');
      return e.content;
    }
    async write(content: string) {
      mockFs.set(this.uri, { content, mtime: ++mockClock });
    }
    delete() {
      mockFs.delete(this.uri);
    }
  }
  mockFs.set('doc', 'dir');
  return { Directory, File, Paths: { document: new Directory('doc') } };
});

jest.mock('@shopify/react-native-skia', () => {
  const image = { width: () => 4, height: () => 4 };
  return {
    AlphaType: { Unpremul: 0 },
    ColorType: { RGBA_8888: 0 },
    ImageFormat: { PNG: 0 },
    Skia: {
      Data: { fromURI: jest.fn(async () => ({})), fromBytes: () => ({}) },
      Image: {
        MakeImageFromEncoded: () => image,
        MakeImage: () => ({ encodeToBase64: () => 'iVBORfake' }),
      },
      Surface: {
        Make: () => ({
          getCanvas: () => ({ drawImageRectCubic() {} }),
          flush() {},
          makeImageSnapshot: () => ({ readPixels: () => new Uint8Array(64) }),
        }),
      },
      XYWHRect: () => ({}),
      Paint: () => ({}),
    },
  };
});

jest.mock('@/utils/keyCutout', () => ({
  ...jest.requireActual('@/utils/keyCutout'),
  keyOutBackground: (img: { data: Uint8Array; width: number; height: number }) => img,
}));

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

type Disk = typeof import('@/utils/cutoutDisk.native');
type Keyed = typeof import('@/utils/keyedImage.native');
type Pins = typeof import('@/utils/cutoutPins');
type Shapes = typeof import('@/utils/cutoutShape');
function fresh(): { disk: Disk; keyed: Keyed; pins: Pins; shapes: Shapes; skia: { Skia: { Data: { fromURI: jest.Mock } } } } {
  let out!: ReturnType<typeof fresh>;
  jest.isolateModules(() => {
    out = {
      disk: require('@/utils/cutoutDisk.native'),
      keyed: require('@/utils/keyedImage.native'),
      pins: require('@/utils/cutoutPins'),
      shapes: require('@/utils/cutoutShape'),
      skia: require('@shopify/react-native-skia'),
    };
  });
  return out;
}

const URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

beforeEach(() => {
  [...mockFs.keys()].filter((k) => k !== 'doc').forEach((k) => mockFs.delete(k));
});

describe('Ablage', () => {
  it('liefert genau dieselbe Zeichenkette zurück', async () => {
    const { disk } = fresh();
    await disk.writeCutout('shoes:https://cdn.test/a.jpg', URI);
    expect(await disk.readCutout('shoes:https://cdn.test/a.jpg')).toBe(URI);
    // anderer Schlüssel (z. B. ohne „shoes:“) → nichts, keine Verwechslung
    expect(await disk.readCutout('https://cdn.test/a.jpg')).toBeNull();
  });

  it('merkt sich den Umriss der Jacke mit: nach dem Neustart liegt sie gleich richtig', async () => {
    const shape = { mid: 0.5, neck: 0.2, collar: 0.1, side: 0.3, hem: 0.9 };
    const a = fresh();
    a.shapes.noteShape('https://cdn.test/jacket.jpg', shape);
    await a.disk.writeCutout('https://cdn.test/jacket.jpg', URI);
    const b = fresh();
    expect(b.shapes.cutoutShape('https://cdn.test/jacket.jpg')).toBeUndefined();
    expect(await b.disk.readCutout('https://cdn.test/jacket.jpg')).toBe(URI);
    expect(b.shapes.cutoutShape('https://cdn.test/jacket.jpg')).toEqual(shape);
  });

  it('kaputte oder fremde Datei → null (dann wird neu freigestellt)', async () => {
    const { disk } = fresh();
    const dir = `doc/cutouts-${disk.CUTOUT_CACHE_VERSION}`;
    mockFs.set(dir, 'dir');
    mockFs.set(`${dir}/${disk.fileName('k1')}`, { content: 'k2\nnull\n' + URI, mtime: 1 });
    mockFs.set(`${dir}/${disk.fileName('k3')}`, { content: 'k3\nnull\nnot-an-image', mtime: 1 });
    expect(await disk.readCutout('k1')).toBeNull();
    expect(await disk.readCutout('k3')).toBeNull();
    // nur PNG-data-URIs werden abgelegt
    await disk.writeCutout('k4', 'https://cdn.test/x.jpg');
    expect(await disk.readCutout('k4')).toBeNull();
  });

  it('Aufräumen: alte Version, nicht gemerkte Teile und zu viele Dateien weg', async () => {
    const { disk } = fresh();
    mockFs.set('doc/cutouts-c0', 'dir');
    mockFs.set('doc/cutouts-c0/x.txt', { content: 'x', mtime: 1 });
    mockFs.set('doc/other', 'dir');
    for (let i = 0; i < 305; i++) await disk.writeCutout(`k${i}`, URI);
    await disk.writeCutout('gone', URI);
    const keep = new Set(Array.from({ length: 305 }, (_, i) => `k${i}`));
    await disk.cleanCutouts(keep);
    expect(mockFs.has('doc/cutouts-c0')).toBe(false);
    expect(mockFs.has('doc/other')).toBe(true); // fremde Ordner bleiben
    expect(await disk.readCutout('gone')).toBeNull();
    // höchstens 300 Dateien: die neuesten bleiben
    expect(await disk.readCutout('k304')).toBe(URI);
    expect(await disk.readCutout('k0')).toBeNull();
  });
});

describe('keyedImageUri mit Ablage', () => {
  it('gemerktes Teil wird abgelegt; nach Neustart kommt es ohne neues Freistellen, gleich', async () => {
    const a = fresh();
    a.pins.pinCutouts('saved', ['https://cdn.test/top.jpg']);
    const first = await a.keyed.keyedImageUri('https://cdn.test/top.jpg');
    expect(first).toBe('data:image/png;base64,iVBORfake');
    await new Promise((r) => setTimeout(r, 0));

    const b = fresh(); // „Neustart“: neuer Speicher im Arbeitsspeicher, Ablage bleibt
    const again = await b.keyed.keyedImageUri('https://cdn.test/top.jpg');
    expect(again).toBe(first);
    expect(b.skia.Skia.Data.fromURI).not.toHaveBeenCalled();
  });

  it('nicht gemerktes Teil wird nicht abgelegt; wird es später gemerkt, dann schon', async () => {
    const a = fresh();
    await a.keyed.keyedImageUri('https://cdn.test/shoe.jpg', true);
    await new Promise((r) => setTimeout(r, 0));
    expect(await a.disk.readCutout('shoes:https://cdn.test/shoe.jpg')).toBeNull();
    a.pins.pinCutouts('daily', ['shoes:https://cdn.test/shoe.jpg']);
    await new Promise((r) => setTimeout(r, 0));
    expect(await a.disk.readCutout('shoes:https://cdn.test/shoe.jpg')).toBe('data:image/png;base64,iVBORfake');
  });
});

/**
 * Wer die Freistellung ändert (keyCutout.ts, backdrop.ts, lightCutout.ts, maskTools.ts oder make() in keyedImage.native.ts), muss CUTOUT_CACHE_VERSION
 * in cutoutDisk.native.ts hochzählen – sonst zeigen gespeicherte Outfits noch die alten Bilder.
 * Danach hier die neuen Prüfsummen eintragen.
 * 24.12.: weiße und graue Reste weg, glatte Kanten, Umriss der Jacke wird mit abgelegt → c2.
 * 24.12. abends: abgeschnittene Schuhe werden nur erkannt, die Bilder sind gleich (825 Fotos verglichen) → bleibt c3.
 * 24.12. abends: helle Teile auf hellem Grund werden neu geschnitten, Schatten zwischen Hosenbeinen weg → c4.
 * 24.12. abends: Foto wird beim Verkleinern gemittelt, Randstreifen weg, Stoff neben Falten bleibt (c4 war nie live).
 * 27.12.: Fotos vor einer Studio-Leinwand (Amiri) ohne Fetzen vom Grund, alle anderen Bit für Bit gleich → c5.
 */
it('Freistellung unverändert oder Version hochgezählt', () => {
  const dir = join(__dirname, '..', 'utils');
  const native = readFileSync(join(dir, 'keyedImage.native.ts'), 'utf8');
  const make = native.slice(native.indexOf('async function make'), native.indexOf('/** Freigestelltes Bild'));
  const sum = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16);
  const { disk } = fresh();
  expect({
    version: disk.CUTOUT_CACHE_VERSION,
    cutout: sum(['keyCutout.ts', 'backdrop.ts', 'lightCutout.ts', 'maskTools.ts'].map((f) => readFileSync(join(dir, f), 'utf8')).join('')),
    make: sum(make),
  }).toEqual({ version: 'c5', cutout: '85a856e341f4cd8a', make: '0d0437765805a865' });
});

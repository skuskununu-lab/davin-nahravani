/** Eigene Schrank-Fotos freistellen (Davin 25.12.): Rechenteil der Seite, Nachrichten, Anzeige und was das Handy verlässt */
import { act } from 'react';
import { createRoot, type TestInstance } from 'test-renderer';

import WardrobeAddScreen from '@/app/wardrobe-add';
import i18n from '@/i18n';
import { toBlob } from '@/services/account/sync';
import type { Outfit, Product, WardrobeItem } from '@/services/types';
import { wishPayload } from '@/services/wishlist';
import { cutoutUri } from '@/utils/api';
import { cutoutCall, readCutoutMessage, type CutoutMakerProps } from '@/utils/cutoutPage';

// eslint-disable-next-line @typescript-eslint/no-require-imports -- einfache Datei für die Seite, ohne Typen
const { boxAround, cutOut } = require('../../public/freisteller/schneiden.js') as {
  boxAround(mask: Uint8Array, w: number, h: number): { x: number; y: number; w: number; h: number } | null;
  cutOut(
    rgba: Uint8Array,
    mask: Uint8Array,
    w: number,
    h: number,
  ): { data: Uint8ClampedArray; width: number; height: number } | null;
};

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mockAdd = jest.fn();
let mockMaker: CutoutMakerProps | null = null;
const mockInject = jest.fn();
let mockWeb: Record<string, any> = {};
jest.mock('react-native-webview', () => ({
  WebView: ({ ref, ...props }: { ref: { current: unknown } }) => {
    mockWeb = props;
    ref.current = { injectJavaScript: mockInject };
    return null;
  },
}));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/components/CutoutMaker', () => ({
  CutoutMaker: (props: CutoutMakerProps) => {
    mockMaker = props;
    return null;
  },
}));
jest.mock('@/state/AppState', () => ({
  useApp: () => ({ addWardrobeItem: mockAdd, request: { gender: 'women' } }),
}));
jest.mock('@/utils/photoConsent', () => ({ askPhotoConsent: async () => true }));
jest.mock('@/services/api', () => ({
  postApi: async () => ({
    ok: true,
    json: async () => ({
      detection: { type: 'tshirt', color: 'black', fabrics: [], fit: 'regular', occasions: [], nameDe: 'Shirt', nameEn: 'Tee' },
    }),
  }),
}));
jest.mock('@/utils/images', () => ({
  shrinkImage: async (uri: string) => ({ base64: uri }),
  pngToWebp: async (png: string) => png.replace('png', 'webp'),
}));
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: false, assets: [{ uri: 'AAAA', width: 720, height: 900 }] })),
}));
jest.mock('expo-router', () => ({ router: { back: jest.fn() } }));
jest.mock('react-native-keyboard-controller', () => ({
  KeyboardAwareScrollView: jest.requireActual('react-native').ScrollView,
}));

const own = (cutout?: string) =>
  ({ id: 'own-1', source: 'own', slot: 'top', imageUrl: 'data:image/jpeg;base64,AAAA', cutout }) as unknown as WardrobeItem;

/** 40 × 40: dunkles Teil in der Mitte auf hellem Grund, dazu ein einzelner Fleck */
function scene() {
  const size = 40;
  const mask = new Uint8Array(size * size);
  const rgba = new Uint8Array(size * size * 4).fill(255);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const piece = x >= 10 && x < 30 && y >= 8 && y < 32;
      const speck = x >= 36 && x < 38 && y >= 2 && y < 4;
      mask[y * size + x] = piece || speck ? 255 : 0;
      // eine Reihe am Rand ist noch hell: das wäre ohne Farbe von innen ein weißer Saum
      if (piece && x > 10 && x < 29 && y > 8 && y < 31) rgba.set([20, 20, 60, 255], (y * size + x) * 4);
    }
  }
  return { size, mask, rgba };
}

describe('Freistellen auf dem Gerät: Rechenteil', () => {
  it('schneidet auf das Teil zu, lässt einzelne Flecken weg und hat keinen hellen Saum', () => {
    const { size, mask, rgba } = scene();
    const cut = cutOut(rgba, mask, size, size)!;
    expect([cut.width, cut.height]).toEqual([20, 24]);
    for (let i = 0; i < cut.width * cut.height; i++) {
      if (cut.data[i * 4 + 3] > 0) expect([...cut.data.slice(i * 4, i * 4 + 3)]).toEqual([20, 20, 60]);
    }
    expect(cut.data[(12 * cut.width + 10) * 4 + 3]).toBe(255);
  });

  it('nichts erkannt: kein Bild', () => {
    const { size, rgba } = scene();
    expect(cutOut(rgba, new Uint8Array(size * size), size, size)).toBeNull();
    expect(boxAround(new Uint8Array(size * size), size, size)).toBeNull();
  });

  it('zweiter Blick: Ausschnitt mit Rand, nie größer als das Foto', () => {
    const { size, mask } = scene();
    expect(boxAround(mask, size, size)).toEqual({ x: 0, y: 0, w: 40, h: 40 });
  });
});

describe('Nachrichten der unsichtbaren Seite', () => {
  it('liest Zustand und Bild, alles andere zählt als nicht geklappt', () => {
    expect(readCutoutMessage('{"state":"ready"}')).toEqual({ state: 'ready' });
    expect(readCutoutMessage('{"id":3,"uri":"data:image/png;base64,AA"}')).toEqual({ id: 3, cut: 'data:image/png;base64,AA' });
    expect(readCutoutMessage('{"id":3,"uri":null}')).toEqual({ id: 3, cut: null });
    expect(readCutoutMessage('{"id":3,"uri":"https://fremd.example/x.png"}')).toEqual({ id: 3, cut: null });
    expect(readCutoutMessage('unlesbar')).toBeNull();
    expect(cutoutCall({ id: 3, photo: 'data:image/jpeg;base64,AA' })).toBe('freistellen(3, "data:image/jpeg;base64,AA"); true;');
  });
});

describe('Unsichtbare Seite auf dem Handy', () => {
  const { CutoutMaker } = jest.requireActual<typeof import('@/components/CutoutMaker')>('@/components/CutoutMaker');
  const say = (message: object) => act(async () => mockWeb.onMessage({ nativeEvent: { data: JSON.stringify(message) } }));

  it('schickt das Foto erst, wenn die Seite bereit ist, und meldet Bild oder Ausfall', async () => {
    Object.defineProperty(window, 'location', { value: { origin: 'https://server.example' }, configurable: true });
    const onDone = jest.fn();
    const root = createRoot();
    await act(async () => root.render(<CutoutMaker job={{ id: 7, photo: 'data:image/jpeg;base64,AA' }} onDone={onDone} />));
    expect(mockWeb.source.baseUrl).toBe('https://server.example/');
    expect(mockInject).not.toHaveBeenCalled();
    await say({ state: 'ready' });
    expect(mockInject).toHaveBeenCalledWith('freistellen(7, "data:image/jpeg;base64,AA"); true;');
    await say({ id: 7, uri: 'data:image/png;base64,CC' });
    expect(onDone).toHaveBeenLastCalledWith(7, 'data:image/png;base64,CC');
    // das Handy beendet die Seite, weil der Speicher voll ist
    await act(async () => mockWeb.onContentProcessDidTerminate());
    expect(onDone).toHaveBeenLastCalledWith(7, null);
    await act(async () => root.unmount());
  });
});

describe('Anzeige und Daten', () => {
  it('zeigt eigene Teile freigestellt, wenn es ein Bild gibt; Shop-Teile bleiben gleich', () => {
    expect(cutoutUri(own('data:image/webp;base64,BB'))).toBe('data:image/webp;base64,BB');
    expect(cutoutUri(own())).toBeNull();
    expect(cutoutUri({ source: 'channel3', imageUrl: 'https://shop.example/a.jpg' } as Product)).toBe(
      'https://shop.example/a.jpg',
    );
  });

  it('das freigestellte Bild geht nicht an den Server und nicht in die Cloud', () => {
    const item = own('data:image/webp;base64,BB');
    expect(JSON.stringify(wishPayload(item))).not.toContain('BB');
    const blob = toBlob({
      saved: [{ id: 'o', items: [item] } as unknown as Outfit],
      wishlist: [],
      taste: null,
      prefs: null,
      form: null,
      onboarded: true,
    });
    expect(JSON.stringify(blob)).not.toContain('base64');
  });
});

describe('Neues Teil hinzufügen', () => {
  let root: ReturnType<typeof createRoot>;
  const textOf = (node: TestInstance | string): string => (typeof node === 'string' ? node : node.children.map(textOf).join(''));
  const page = () => textOf(root.container);
  const press = (label: string) =>
    act(async () => {
      const button = root.container.queryAll((n) => !!n.props.onClick && textOf(n).endsWith(label)).at(-1)!;
      button.props.onClick({});
    });
  const pickPhoto = async () => {
    await press('Foto auswählen');
    return mockMaker!.job!.id;
  };
  const finish = (id: number, png: string | null) => act(async () => mockMaker!.onDone(id, png));
  const saved = () => mockAdd.mock.calls[0][0] as WardrobeItem;

  beforeEach(async () => {
    await i18n.changeLanguage('de');
    mockAdd.mockClear();
    mockMaker = null;
    root = createRoot();
    await act(async () => root.render(<WardrobeAddScreen />));
  });
  afterEach(() => act(async () => root.unmount()));

  it('lädt das Modell erst, wenn jemand ein Foto auswählt', async () => {
    expect(mockMaker).toBeNull();
    await pickPhoto();
    expect(mockMaker).not.toBeNull();
  });

  it('speichert das freigestellte Bild und immer auch das Foto', async () => {
    const id = await pickPhoto();
    expect(page()).toContain('wird freigestellt');
    await finish(id, 'data:image/png;base64,CC');
    await press('In den Schrank');
    expect(saved().cutout).toBe('data:image/webp;base64,CC');
    expect(saved().imageUrl).toBe('data:image/jpeg;base64,AAAA');
  });

  it('„Original“ gewählt: nur das Foto', async () => {
    await finish(await pickPhoto(), 'data:image/png;base64,CC');
    await press('Original');
    await press('In den Schrank');
    expect(saved().cutout).toBeUndefined();
  });

  it('klappt es nicht, bleibt das Foto wie bisher', async () => {
    const id = await pickPhoto();
    await finish(id, null);
    expect(page()).toContain('nicht geklappt');
    expect(page()).not.toContain('Original');
    await press('In den Schrank');
    expect(saved().cutout).toBeUndefined();
    expect(saved().imageUrl).toBe('data:image/jpeg;base64,AAAA');
  });

  it('das Ergebnis eines früheren Fotos wird nicht gezeigt', async () => {
    const id = await pickPhoto();
    await finish(id - 1, 'data:image/png;base64,CC');
    expect(page()).toContain('wird freigestellt');
  });
});

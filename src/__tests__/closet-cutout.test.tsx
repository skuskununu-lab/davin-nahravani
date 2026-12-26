/** Eigene Schrank-Fotos scannen und freistellen (Davin 25. und 26.12.): Ablauf, Nachrichten, Anzeige und was das Handy verlässt */
import { act } from 'react';
import { createRoot, type TestInstance } from 'test-renderer';

import WardrobeAddScreen from '@/app/wardrobe-add';
import i18n from '@/i18n';
import { toBlob } from '@/services/account/sync';
import type { GarmentScan } from '@/services/scan';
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
const mockUpdate = jest.fn();
let mockScan: Partial<GarmentScan> | null = null;
const mockDetect = jest.fn();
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
jest.mock('@/components/ClosetMatch', () => ({ ClosetMatchLine: () => null }));
jest.mock('@/components/CutoutMaker', () => ({
  CutoutMaker: (props: CutoutMakerProps) => {
    mockMaker = props;
    return null;
  },
}));
jest.mock('@/state/AppState', () => ({
  useApp: () => ({
    addWardrobeItem: mockAdd,
    updateWardrobeItem: mockUpdate,
    wardrobe: [{}, {}],
    request: { gender: 'men' },
    preferences: { avoidColors: [] },
  }),
}));
jest.mock('@/utils/photoConsent', () => ({ askPhotoConsent: async () => true }));
jest.mock('@/services/api', () => ({
  postApi: async (path: string) => {
    mockDetect(path);
    return { ok: true, json: async () => ({ detection: mockScan }) };
  },
}));
jest.mock('expo-camera', () => ({
  CameraView: () => null,
  useCameraPermissions: () => [{ granted: false, canAskAgain: true }, jest.fn()],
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
    expect(readCutoutMessage('{"id":3,"uri":"data:image/png;base64,AA"}')).toEqual({
      id: 3,
      cut: 'data:image/png;base64,AA',
      colors: [],
    });
    expect(readCutoutMessage('{"photo":3,"check":{"light":90,"blur":0.2}}')).toEqual({ id: 3, check: { light: 90, blur: 0.2 } });
    expect(readCutoutMessage('{"id":3,"uri":null}')).toEqual({ id: 3, cut: null, colors: [] });
    expect(readCutoutMessage('{"id":3,"uri":"https://fremd.example/x.png"}')).toEqual({ id: 3, cut: null, colors: [] });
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
    const onCheck = jest.fn();
    const root = createRoot();
    await act(async () =>
      root.render(<CutoutMaker job={{ id: 7, photo: 'data:image/jpeg;base64,AA' }} onCheck={onCheck} onDone={onDone} />),
    );
    expect(mockWeb.source.baseUrl).toBe('https://server.example/');
    expect(mockInject).not.toHaveBeenCalled();
    await say({ state: 'ready' });
    expect(mockInject).toHaveBeenCalledWith('freistellen(7, "data:image/jpeg;base64,AA"); true;');
    await say({ photo: 7, check: { light: 200, blur: 0.2 } });
    expect(onCheck).toHaveBeenCalledWith(7, { light: 200, blur: 0.2 });
    expect(onDone).not.toHaveBeenCalled();
    await say({ id: 7, uri: 'data:image/png;base64,CC', colors: [{ hex: '#101010', share: 1 }] });
    expect(onDone).toHaveBeenLastCalledWith(7, 'data:image/png;base64,CC', [{ hex: '#101010', share: 1 }]);
    // das Handy beendet die Seite, weil der Speicher voll ist
    await act(async () => mockWeb.onContentProcessDidTerminate());
    expect(onDone).toHaveBeenLastCalledWith(7, null, []);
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
  /** Foto aus der Galerie; check = was das Gerät misst */
  const pickPhoto = async (check = { light: 200, blur: 0.2 }) => {
    await press('Galerie');
    const { id } = mockMaker!.job!;
    await act(async () => mockMaker!.onCheck!(id, check));
    return id;
  };
  const finish = (id: number, png: string | null, colors: { hex: string; share: number }[] = []) =>
    act(async () => mockMaker!.onDone(id, png, colors));
  const saved = () => mockAdd.mock.calls[0][0] as WardrobeItem;
  const hoodie: GarmentScan = {
    ...{ photo: 'ok', type: 'hoodie', color: 'navy', moreColors: ['white'], metallic: false, pattern: 'striped', logo: 'large' },
    ...{ fabrics: ['sweat'], maybeFabrics: ['cotton'], details: ['drawstring'], length: 'regular' },
    ...{ styles: ['streetwear'], look: 'Skater', formality: 1, occasions: ['everyday'], seasons: ['winter'] },
    ...{ nameDe: 'Kapuzenpulli', nameEn: 'Hoodie' },
  };

  beforeEach(async () => {
    await i18n.changeLanguage('de');
    for (const mock of [mockAdd, mockUpdate, mockDetect]) mock.mockClear();
    mockScan = hoodie;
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

  it('trägt alles selbst ein: ein Tippen reicht', async () => {
    const id = await pickPhoto();
    await finish(id, 'data:image/png;base64,CC', [{ hex: '#1d2a44', share: 0.9 }]);
    expect(page()).toContain('Kapuzenpulli');
    expect(page()).toContain('Nicht sicher zu erkennen: Baumwolle');
    expect(page()).not.toContain('Wofür trägst du es');
    await press('In den Schrank');
    expect(saved()).toMatchObject({
      ...{ type: 'hoodie', slot: 'top', name: { de: 'Kapuzenpulli (Marine)' }, colorHex: '#1d2a44', colorIds: ['navy', 'white'] },
      ...{
        fabrics: ['sweat'],
        seen: ['striped', 'logo', 'drawstring'],
        fit: 'regular',
        look: 'Skater',
        styles: ['streetwear'],
      },
      ...{ formality: 1, occasions: ['everyday'], cutout: 'data:image/webp;base64,CC', imageUrl: 'data:image/jpeg;base64,AAAA' },
    });
    expect(mockDetect).toHaveBeenCalledTimes(1);
  });

  it('Korrigieren: andere Art, vermuteter Stoff, falsche Nebenfarbe, eigener Name', async () => {
    await pickPhoto();
    await press('Ändern');
    await press('Sneaker');
    await press('Baumwolle');
    await press('Weiß');
    await press('Streifen');
    await press('In den Schrank');
    expect(saved()).toMatchObject({ type: 'sneakers', slot: 'shoes', name: { de: 'Sneaker (Marine)' }, colorIds: ['navy'] });
    expect(saved()).toMatchObject({ fabrics: ['sweat', 'cotton'], seen: ['logo', 'drawstring'], fit: undefined });
  });

  it('zu dunkel oder verschwommen: kein KI-Aufruf, nichts wird gespeichert', async () => {
    await pickPhoto({ light: 40, blur: 0.2 });
    expect(page()).toContain('zu dunkel');
    await press('Neu scannen');
    await pickPhoto({ light: 200, blur: 0.9 });
    expect(page()).toContain('verschwommen');
    expect(page()).not.toContain('In den Schrank');
    expect(mockDetect).not.toHaveBeenCalled();
  });

  it('die KI hält das Foto für ungeeignet: Grund und Tipp, und ihre Angaben werden nie übernommen', async () => {
    mockScan = { ...hoodie, photo: 'several' };
    await pickPhoto();
    expect(page()).toContain('mehrere Teile');
    expect(page()).not.toContain('Kapuzenpulli');
    await press('Trotzdem nehmen und selbst eintragen');
    expect(page()).not.toContain('Kapuzenpulli');
    await press('In den Schrank');
    expect(page()).toContain('Bitte wähle aus, was es ist.');
    expect(mockAdd).not.toHaveBeenCalled();
  });

  it('Kleider kennt der Schrank noch nicht: sie lassen sich nicht als etwas anderes speichern', async () => {
    mockScan = { ...hoodie, photo: 'one_piece' };
    await pickPhoto();
    expect(page()).toContain('kennt dein Schrank noch nicht');
    expect(page()).not.toContain('Trotzdem');
  });

  it('„Speichern & weiter“: gleich das nächste Teil, das freigestellte Bild kommt nach', async () => {
    const id = await pickPhoto();
    await press('Speichern & weiter');
    expect(page()).toContain('Gespeichert');
    expect(page()).toContain('Galerie');
    await finish(id, 'data:image/png;base64,CC');
    expect(mockUpdate).toHaveBeenCalledWith(saved().id, { cutout: 'data:image/webp;base64,CC' });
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

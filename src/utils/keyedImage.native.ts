/**
 * iPhone/Android: Live-Shopfoto laden, mit Skia (steckt in Expo Go) verkleinern,
 * Hintergrund entfernen (keyCutout.ts) und als PNG zurückgeben.
 */
import { AlphaType, ColorType, FilterMode, ImageFormat, MipmapMode, Skia, type SkImage } from '@shopify/react-native-skia';

import { noteCutout } from '@/services/timing';

import { cleanCutouts, readCutout, writeCutout } from './cutoutDisk';
import { cutoutKey, isPinned, onPinned, pinnedKeys, pinsReady } from './cutoutPins';
import { noteShape, shapeOf } from './cutoutShape';
import { inTurn } from './inTurn';
import { KEY_MAX_SIZE, keyOutBackground } from './keyCutout';

const cache = new Map<string, Promise<string | null>>();
/** Foto war da, ließ sich aber nicht freistellen */
const uncuttable = new Set<string>();
/** nicht sauber zu zeigen: Schuh schon auf dem Shop-Foto abgeschnitten, helles Teil nicht vom Grund zu trennen (keyCutout.ts) */
const cropped = new Set<string>();

/**
 * Gespeicherte Outfits + Outfit des Tages (cutoutPins.ts): fertiges Bild auf dem Handy ablegen (Davin 21.12.).
 * Es wird genau dieselbe data-URI gespeichert und wieder geliefert → Aussehen unverändert.
 * Einmal pro Start (30 s nachdem die gespeicherten Outfits gemeldet sind) wird aufgeräumt.
 */
let cleanTimer: ReturnType<typeof setTimeout> | null = null;
onPinned((added) => {
  added.forEach((key) =>
    cache.get(key)?.then((uri) => {
      if (uri && !cropped.has(key)) void writeCutout(key, uri);
    }),
  );
  if (!cleanTimer && pinsReady()) cleanTimer = setTimeout(() => void cleanCutouts(pinnedKeys()), 30_000);
});

/**
 * Shop-Server (z. B. H&M) lehnen viele gleichzeitige Abrufe manchmal ab. Dann kam früher sofort „klappt nicht“
 * und das Teil lag als gerahmtes Foto auf der Fläche (Davin 21.12.: Sakko als weißes Kästchen).
 * Darum: höchstens 3 Bilder gleichzeitig laden und bei einem Fehler zweimal neu versuchen.
 */
const MAX_PARALLEL = 3;
const RETRY_MS = [800, 2000];
let running = 0;
const waiting: (() => void)[] = [];

async function slot<T>(job: () => Promise<T>): Promise<T> {
  if (running >= MAX_PARALLEL) await new Promise<void>((go) => waiting.push(go));
  running++;
  try {
    return await job();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Foto laden; null nur, wenn es auch nach den neuen Versuchen nicht kommt */
async function load(url: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      const image = Skia.Image.MakeImageFromEncoded(await slot(() => Skia.Data.fromURI(url)));
      if (image) return image;
    } catch {
      // gleich neu versuchen
    }
    if (attempt >= RETRY_MS.length) return null;
    await pause(RETRY_MS[attempt]);
  }
}

class LoadFailed extends Error {}

async function make(url: string, shoes: boolean): Promise<string | null> {
  const image = await load(url);
  if (!image) throw new LoadFailed();
  return inTurn(() => cutOut(image, url, shoes));
}

/**
 * Foto verkleinern und dabei die Pixel mitteln: erst immer die Hälfte, zuletzt scharf auf die Zielgröße.
 * `drawImageRect` nimmt nur jeden x-ten Pixel, das Rauschen des Fotos bliebe drin und damit auch Schatten (Davin 24.12.).
 */
function shrink(image: SkImage, width: number, height: number): SkImage | null {
  const paint = Skia.Paint();
  let from = image;
  for (let last = false; !last; ) {
    last = from.width() < width * 2;
    const w = last ? width : Math.ceil(from.width() / 2);
    const h = last ? height : Math.ceil(from.height() / 2);
    const surface = Skia.Surface.Make(w, h);
    if (!surface) return null;
    const all = Skia.XYWHRect(0, 0, from.width(), from.height());
    const to = Skia.XYWHRect(0, 0, w, h);
    if (last) surface.getCanvas().drawImageRectCubic(from, all, to, 0, 0.5, paint);
    else surface.getCanvas().drawImageRectOptions(from, all, to, FilterMode.Linear, MipmapMode.None, paint);
    surface.flush();
    from = surface.makeImageSnapshot();
  }
  return from;
}

function cutOut(image: SkImage, url: string, shoes: boolean): string | null {
  const started = Date.now();
  const scale = Math.min(1, KEY_MAX_SIZE / Math.max(image.width(), image.height()));
  const width = Math.max(1, Math.round(image.width() * scale));
  const height = Math.max(1, Math.round(image.height() * scale));
  const info = { width, height, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Unpremul };
  const pixels = shrink(image, width, height)?.readPixels(0, 0, info);
  if (!(pixels instanceof Uint8Array)) return null;
  const cut = keyOutBackground({ data: pixels, width, height }, undefined, shoes);
  if (!cut) return null;
  if (cut.cropped) cropped.add(cutoutKey(url, shoes));
  if (!shoes) noteShape(cutoutKey(url, shoes), shapeOf(cut));
  const out = Skia.Image.MakeImage(
    { width: cut.width, height: cut.height, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Unpremul },
    Skia.Data.fromBytes(cut.data),
    cut.width * 4,
  );
  if (!out) return null;
  const uri = `data:image/png;base64,${out.encodeToBase64(ImageFormat.PNG, 100)}`;
  noteCutout(Date.now() - started, true, 'cutout-cpu'); // so lange stand die App still
  return uri;
}

/** Freigestelltes Bild als data-URI, oder null (dann normales Foto zeigen). Schuhe: auch harte Schatten unter der Sohle weg. */
export function keyedImageUri(url: string, shoes = false): Promise<string | null> {
  const key = cutoutKey(url, shoes);
  let job = cache.get(key);
  if (!job) {
    job = readCutout(key).then((stored) => {
      if (stored) return stored;
      const started = Date.now();
      return make(url, shoes)
        .then((uri) => {
          if (!uri) uncuttable.add(key);
          return uri;
        })
        .catch((e) => {
          // nicht geladen: nicht merken, beim nächsten Anzeigen neu versuchen
          if (e instanceof LoadFailed) cache.delete(key);
          return null;
        })
        .then((uri) => {
          noteCutout(Date.now() - started, !!uri); // Zeitmessung (timing.ts), ändert das Bild nicht
          // was nicht sauber ist, nicht ablegen: nach einem Neustart soll die App es wieder erkennen
          if (uri && isPinned(key) && !cropped.has(key)) void writeCutout(key, uri);
          return uri;
        });
    });
    cache.set(key, job);
  }
  return job;
}

/** true = das Foto lässt sich nicht freistellen (nicht: es lädt gerade nicht) */
export function isUncuttable(url: string, shoes = false): boolean {
  return uncuttable.has(cutoutKey(url, shoes));
}

/** true = freigestellt, aber nicht sauber: Schuh nicht ganz im Bild oder helles Teil kaputt (bekannt, sobald keyedImageUri fertig ist) */
export function isCropped(url: string, shoes = false): boolean {
  return cropped.has(cutoutKey(url, shoes));
}

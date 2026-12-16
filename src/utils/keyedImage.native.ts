/**
 * iPhone/Android: Live-Shopfoto laden, mit Skia (steckt in Expo Go) verkleinern,
 * Hintergrund entfernen (keyCutout.ts) und als PNG zurückgeben.
 */
import { AlphaType, ColorType, ImageFormat, Skia } from '@shopify/react-native-skia';

import { KEY_MAX_SIZE, keyOutBackground } from './keyCutout';

const cache = new Map<string, Promise<string | null>>();

async function make(url: string): Promise<string | null> {
  const encoded = await Skia.Data.fromURI(url);
  const image = Skia.Image.MakeImageFromEncoded(encoded);
  if (!image) return null;
  const scale = Math.min(1, KEY_MAX_SIZE / Math.max(image.width(), image.height()));
  const width = Math.max(1, Math.round(image.width() * scale));
  const height = Math.max(1, Math.round(image.height() * scale));
  const surface = Skia.Surface.Make(width, height);
  if (!surface) return null;
  const paint = Skia.Paint();
  surface
    .getCanvas()
    .drawImageRect(image, Skia.XYWHRect(0, 0, image.width(), image.height()), Skia.XYWHRect(0, 0, width, height), paint);
  surface.flush();
  const info = { width, height, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Unpremul };
  const pixels = surface.makeImageSnapshot().readPixels(0, 0, info);
  if (!(pixels instanceof Uint8Array)) return null;
  const cut = keyOutBackground({ data: pixels, width, height });
  if (!cut) return null;
  const out = Skia.Image.MakeImage(
    { width: cut.width, height: cut.height, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Unpremul },
    Skia.Data.fromBytes(cut.data),
    cut.width * 4,
  );
  if (!out) return null;
  return `data:image/png;base64,${out.encodeToBase64(ImageFormat.PNG, 100)}`;
}

/** Freigestelltes Bild als data-URI, oder null (dann normales Foto zeigen). */
export function keyedImageUri(url: string): Promise<string | null> {
  let job = cache.get(url);
  if (!job) {
    job = make(url).catch(() => null);
    cache.set(url, job);
  }
  return job;
}

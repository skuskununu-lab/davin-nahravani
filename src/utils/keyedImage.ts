/**
 * Web: Live-Shopfoto über ein Canvas freistellen (keyCutout.ts).
 * Erlaubt der Bild-Server das nicht (CORS), kommt null → normales Foto.
 */
import { noteCutout } from '@/services/timing';

import { cutoutKey } from './cutoutPins';
import { noteShape, shapeOf } from './cutoutShape';
import { inTurn } from './inTurn';
import { KEY_MAX_SIZE, keyOutBackground } from './keyCutout';

const cache = new Map<string, Promise<string | null>>();
/** Foto war da, ließ sich aber nicht freistellen */
const uncuttable = new Set<string>();
/** nicht sauber zu zeigen: Schuh schon auf dem Shop-Foto abgeschnitten, helles Teil nicht vom Grund zu trennen (keyCutout.ts) */
const cropped = new Set<string>();

/** Lehnt der Shop-Server kurz ab, zweimal neu versuchen (wie auf dem Handy, keyedImage.native.ts) */
const RETRY_MS = [800, 2000];

function make(url: string, shoes: boolean, attempt = 0): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onerror = () =>
      attempt < RETRY_MS.length
        ? setTimeout(() => resolve(make(url, shoes, attempt + 1)), RETRY_MS[attempt])
        : resolve(null);
    img.onload = () => void inTurn(() => cutOut(img, url, shoes)).then(resolve);
    img.src = url;
  });
}

function cutOut(img: HTMLImageElement, url: string, shoes: boolean): string | null {
  try {
    const scale = Math.min(1, KEY_MAX_SIZE / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, width, height);
    const pixels = new Uint8Array(ctx.getImageData(0, 0, width, height).data.buffer);
    const cut = keyOutBackground({ data: pixels, width, height }, undefined, shoes);
    if (!cut) {
      uncuttable.add(cutoutKey(url, shoes));
      return null;
    }
    if (cut.cropped) cropped.add(cutoutKey(url, shoes));
    if (!shoes) noteShape(cutoutKey(url, shoes), shapeOf(cut));
    canvas.width = cut.width;
    canvas.height = cut.height;
    ctx.putImageData(new ImageData(new Uint8ClampedArray(cut.data), cut.width, cut.height), 0, 0);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

/** Freigestelltes Bild als data-URI, oder null (dann normales Foto zeigen). Schuhe: auch harte Schatten unter der Sohle weg. */
export function keyedImageUri(url: string, shoes = false): Promise<string | null> {
  const key = cutoutKey(url, shoes);
  let job = cache.get(key);
  if (!job) {
    const started = Date.now();
    job = make(url, shoes).then((uri) => {
      noteCutout(Date.now() - started, !!uri); // Zeitmessung (timing.ts), ändert das Bild nicht
      return uri;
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

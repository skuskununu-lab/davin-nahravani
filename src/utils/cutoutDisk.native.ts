/**
 * Handy: freigestellte Bilder (PNG als data-URI) im App-Ordner ablegen, damit gespeicherte Outfits und das
 * Outfit des Tages nach einem Neustart sofort und GENAU gleich aussehen (dieselbe Zeichenkette, kein neues
 * Freistellen). Mit Aufräumen: nur gemerkte Teile bleiben, höchstens MAX_BYTES / MAX_FILES.
 */
import { Directory, File, Paths } from 'expo-file-system';

import { cutoutShape, noteShape } from './cutoutShape';

/**
 * Zählt hoch, sobald sich die Freistellung ändert (keyCutout.ts / backdrop.ts / keyedImage.native.ts) – dann werden alte
 * Bilder nicht mehr benutzt. Ein Test (cutoutDisk.test.ts) passt auf, dass das nicht vergessen wird.
 */
export const CUTOUT_CACHE_VERSION = 'c7';
const DIR_PREFIX = 'cutouts-';
const MAX_BYTES = 40 * 1024 * 1024;
const MAX_FILES = 300;
const PREFIX = 'data:image/png;base64,';

function dir(): Directory {
  return new Directory(Paths.document, `${DIR_PREFIX}${CUTOUT_CACHE_VERSION}`);
}

/** kurzer Dateiname aus dem Schlüssel (der Schlüssel selbst steht in der Datei → keine Verwechslung) */
export function fileName(key: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < key.length; i++) {
    const c = key.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0;
  }
  return `${a.toString(16).padStart(8, '0')}${b.toString(16).padStart(8, '0')}.txt`;
}

export async function readCutout(key: string): Promise<string | null> {
  try {
    const file = new File(dir(), fileName(key));
    if (!file.exists) return null;
    // drei Zeilen: Schlüssel, Umriss, Bild
    const [stored, shape, uri] = (await file.text()).split('\n');
    if (stored !== key || !uri?.startsWith(PREFIX) || uri.length <= PREFIX.length) return null;
    noteShape(key, JSON.parse(shape));
    return uri;
  } catch {
    return null;
  }
}

export async function writeCutout(key: string, uri: string): Promise<void> {
  if (!uri.startsWith(PREFIX) || key.includes('\n')) return;
  try {
    const d = dir();
    if (!d.exists) d.create({ intermediates: true, idempotent: true });
    const file = new File(d, fileName(key));
    if (file.exists) return;
    await file.write(`${key}\n${JSON.stringify(cutoutShape(key) ?? null)}\n${uri}`);
  } catch {
    // voll oder gesperrt: dann eben ohne Ablage (nur langsamer, nie anders)
  }
}

/** Aufräumen: alte Versionen weg, nicht mehr gemerkte Teile weg, dann Größenlimit (älteste zuerst) */
export async function cleanCutouts(keep: Set<string>): Promise<void> {
  try {
    Paths.document.list().forEach((entry) => {
      if (entry instanceof Directory && entry.name.startsWith(DIR_PREFIX) && entry.name !== dir().name) entry.delete();
    });
    const d = dir();
    if (!d.exists) return;
    const wanted = new Set([...keep].map(fileName));
    const files: File[] = [];
    d.list().forEach((entry) => {
      if (!(entry instanceof File)) return;
      if (wanted.has(entry.name)) files.push(entry);
      else entry.delete();
    });
    files.sort((x, y) => (y.modificationTime ?? 0) - (x.modificationTime ?? 0));
    let bytes = 0;
    files.forEach((f, i) => {
      bytes += f.size ?? 0;
      if (i >= MAX_FILES || bytes > MAX_BYTES) f.delete();
    });
  } catch {
    // Aufräumen ist nicht wichtig genug, um etwas zu stören
  }
}

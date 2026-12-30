/**
 * Fotos verkleinern, bevor sie gespeichert oder an die KI geschickt werden.
 * Handy-Fotos sind oft 4000 px groß und mehrere MB – das wäre langsam und
 * teuer. 1024 px reichen der KI völlig.
 */
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

export interface ShrunkImage {
  uri: string;
  base64: string;
  mimeType: 'image/jpeg';
  width: number;
  height: number;
}

export async function shrinkImage(
  uri: string,
  maxSide = 1024,
  compress = 0.7,
  size?: { width?: number; height?: number },
): Promise<ShrunkImage> {
  let { width = 0, height = 0 } = size ?? {};
  if (!width || !height) {
    const probe = await ImageManipulator.manipulate(uri).renderAsync();
    width = probe.width;
    height = probe.height;
  }
  const ctx = ImageManipulator.manipulate(uri);
  if (Math.max(width, height) > maxSide) {
    if (width >= height) ctx.resize({ width: maxSide });
    else ctx.resize({ height: maxSide });
  }
  const image = await ctx.renderAsync();
  const result = await image.saveAsync({
    base64: true,
    compress,
    format: SaveFormat.JPEG,
  });
  if (!result.base64) throw new Error('could not encode image');
  return {
    uri: result.uri,
    base64: result.base64,
    mimeType: 'image/jpeg',
    width: result.width,
    height: result.height,
  };
}

/**
 * Shop-Foto (Daten ohne "data:…") für die Foto-Prüfung auf 640 px verkleinern: im Vergleich vom 23.12.2026 kam bei
 * allen 70 Fotos dasselbe Urteil heraus. WebP behält einen durchsichtigen Hintergrund. Wird es nicht kleiner, bleibt das Original.
 */
export async function shrinkShopPhoto(base64: string): Promise<string> {
  const ctx = ImageManipulator.manipulate(`data:image/webp;base64,${base64}`, { maxWidth: 640, maxHeight: 640 });
  const image = await ctx.renderAsync();
  const small = await image.saveAsync({ base64: true, compress: 0.82, format: SaveFormat.WEBP });
  ctx.release();
  image.release();
  return small.base64 && small.base64.length < base64.length ? small.base64 : base64;
}

/** Freigestelltes Bild (PNG als data-URI) als WebP: bleibt durchsichtig und braucht viel weniger Speicher auf dem Handy */
export async function pngToWebp(png: string): Promise<string> {
  const ctx = ImageManipulator.manipulate(png);
  const image = await ctx.renderAsync();
  const small = await image.saveAsync({ base64: true, compress: 0.85, format: SaveFormat.WEBP });
  ctx.release();
  image.release();
  return small.base64 ? `data:image/webp;base64,${small.base64}` : png;
}

/** "data:image/jpeg;base64,AAAA" → "AAAA" */
export function base64FromDataUri(dataUri: string): string | undefined {
  const i = dataUri.indexOf('base64,');
  return i >= 0 ? dataUri.slice(i + 7) : undefined;
}

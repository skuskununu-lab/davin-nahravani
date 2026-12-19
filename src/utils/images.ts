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

/** "data:image/jpeg;base64,AAAA" → "AAAA" */
export function base64FromDataUri(dataUri: string): string | undefined {
  const i = dataUri.indexOf('base64,');
  return i >= 0 ? dataUri.slice(i + 7) : undefined;
}

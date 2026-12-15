/**
 * GET /api/cutout?src=<Bild-Adresse>
 * Gibt das Kleidungsstück freigestellt zurück (WebP, transparenter Hintergrund).
 * Klappt das nicht, antwortet der Server mit einem Fehler und die App zeigt das normale Foto.
 */
import { getCutout, isAllowedSource } from '@/services/cutout/cutout.server';

export async function GET(request: Request): Promise<Response> {
  const src = new URL(request.url).searchParams.get('src') ?? '';
  if (!isAllowedSource(src)) {
    return Response.json({ error: 'source not allowed' }, { status: 400 });
  }
  try {
    const image = await getCutout(src);
    return new Response(new Uint8Array(image), {
      headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=31536000, immutable' },
    });
  } catch (error) {
    console.warn('[cutout] failed:', error);
    return Response.json({ error: 'cutout failed' }, { status: 502 });
  }
}

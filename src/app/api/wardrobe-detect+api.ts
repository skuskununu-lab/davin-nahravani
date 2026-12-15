/** POST /api/wardrobe-detect – KI erkennt Art, Farbe und Stoff eines eigenen Teils (nur mit Claude-Schlüssel). */
import { hasClaudeCredentials } from '@/services/ai/claude-stylist.server';
import { detectGarment } from '@/services/ai/detect-garment.server';

export async function POST(request: Request): Promise<Response> {
  if (!hasClaudeCredentials()) return Response.json({ available: false });
  let imageBase64: string | undefined;
  try {
    ({ imageBase64 } = (await request.json()) as { imageBase64?: string });
  } catch {
    return Response.json({ error: 'invalid json' }, { status: 400 });
  }
  if (!imageBase64) return Response.json({ error: 'missing image' }, { status: 400 });
  try {
    return Response.json({
      available: true,
      detection: await detectGarment(imageBase64),
    });
  } catch (error) {
    console.warn('[wardrobe-detect] failed', error);
    return Response.json({ available: true, error: 'failed' });
  }
}

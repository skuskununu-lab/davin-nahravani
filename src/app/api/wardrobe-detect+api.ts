/** POST /api/wardrobe-detect – KI erkennt Art, Farbe, Stoff und Jahreszeit eines eigenen Teils (Claude oder Gemini). */
import { hasClaudeCredentials } from '@/services/ai/claude-stylist.server';
import { detectGarment, detectGarmentGemini } from '@/services/ai/detect-garment.server';
import { hasGeminiKey } from '@/services/ai/gemini-stylist.server';
import { guard, readJson } from '@/services/guard.server';
import { scoped } from '@/services/requestScope.server';
import { resetSubrequests } from '@/services/subrequests.server';

/** eigene Zähler je Anfrage (requestScope.server.ts) */
export const POST = scoped(handlePOST);

async function handlePOST(request: Request): Promise<Response> {
  const claude = hasClaudeCredentials();
  if (!claude && !hasGeminiKey()) return Response.json({ available: false });
  resetSubrequests();
  const blocked = await guard(request, 'wardrobe-detect');
  if (blocked) return blocked;
  // ein verkleinertes Foto
  const body = await readJson<{ imageBase64?: unknown }>(request, 4_000_000);
  if (body instanceof Response) return body;
  const { imageBase64 } = body;
  if (typeof imageBase64 !== 'string' || !imageBase64) return Response.json({ error: 'missing image' }, { status: 400 });
  try {
    return Response.json({
      available: true,
      detection: await (claude ? detectGarment(imageBase64) : detectGarmentGemini(imageBase64)),
    });
  } catch (error) {
    console.warn('[wardrobe-detect] failed', error);
    return Response.json({ available: true, error: 'failed' });
  }
}

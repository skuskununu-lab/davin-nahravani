/** POST /api/wardrobe-detect – KI erkennt Art, Farbe, Stoff und Jahreszeit eines eigenen Teils (Claude oder Gemini). */
import { hasClaudeCredentials } from '@/services/ai/claude-stylist.server';
import { detectGarment, detectGarmentGemini } from '@/services/ai/detect-garment.server';
import { hasGeminiKey } from '@/services/ai/gemini-stylist.server';
import { guard } from '@/services/guard.server';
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
      detection: await (claude ? detectGarment(imageBase64) : detectGarmentGemini(imageBase64)),
    });
  } catch (error) {
    console.warn('[wardrobe-detect] failed', error);
    return Response.json({ available: true, error: 'failed' });
  }
}

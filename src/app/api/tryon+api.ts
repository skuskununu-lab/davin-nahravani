/** POST /api/tryon – Outfit "am Model" (nur mit FASHN_API_KEY in .env). */
import { hasTryOnKey, tryOn, type TryOnPart } from '@/services/tryon/tryon.server';

export async function POST(request: Request): Promise<Response> {
  if (!hasTryOnKey()) return Response.json({ error: 'not_configured' }, { status: 501 });
  let body: { items?: TryOnPart[]; gender?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: 'bad_request' }, { status: 400 });
  }
  const items = (body.items ?? []).filter((i) => typeof i?.src === 'string' && typeof i?.slot === 'string').slice(0, 8);
  if (!items.length) return Response.json({ error: 'bad_request' }, { status: 400 });
  try {
    const image = await tryOn(items, body.gender === 'men' ? 'men' : 'women');
    return Response.json({ image });
  } catch (error) {
    console.warn('[tryon]', error);
    return Response.json({ error: 'failed' }, { status: 502 });
  }
}

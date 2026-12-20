/**
 * POST /api/stats – anonyme Tages-Summen (Davin 20.12.). Body: { platform, events: { outfits_created: 2, … } }.
 * Gespeichert wird nur „Tag → Ereignis → Anzahl“ (Upstash stats:<tag>), ohne Gerät, IP oder Person.
 */
import { pipeline } from '@/services/inbox.server';
import { guard } from '@/services/guard.server';
import { STAT_DAYS_KEPT, STAT_EVENTS, STAT_MAX_COUNT, STAT_PLATFORMS, statsKey } from '@/services/stats.shared';
import { resetSubrequests } from '@/services/subrequests.server';

export async function POST(request: Request): Promise<Response> {
  resetSubrequests();
  const blocked = await guard(request, 'stats');
  if (blocked) return blocked;
  let body: { platform?: unknown; events?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: 'bad_request' }, { status: 400 });
  }
  const events = body.events && typeof body.events === 'object' ? (body.events as Record<string, unknown>) : {};
  const platform = STAT_PLATFORMS.includes(body.platform as never) ? (body.platform as string) : null;
  const key = statsKey(new Date().toISOString().slice(0, 10));
  const commands: string[][] = [];
  for (const name of STAT_EVENTS) {
    const n = Number(events[name]);
    if (!Number.isInteger(n) || n < 1) continue;
    const count = String(Math.min(n, STAT_MAX_COUNT));
    commands.push(['HINCRBY', key, name, count]);
    if (platform && name === 'app_open') commands.push(['HINCRBY', key, `app_open:${platform}`, count]);
  }
  if (!commands.length) return Response.json({ ok: true, stored: false });
  commands.push(['EXPIRE', key, String(STAT_DAYS_KEPT * 24 * 60 * 60)]);
  const stored = await pipeline(commands);
  return Response.json({ ok: true, stored: stored !== null });
}

/**
 * /api/account – Konto-Daten in der Cloud (nur mit Anmelde-Ausweis):
 * GET holen · PUT speichern · DELETE Konto löschen (inkl. Apple-Widerruf, falls eingerichtet).
 */
import { hasAppleRevokeKey, revokeAppleAuthorization } from '@/services/account/apple.server';
import { sessionFrom } from '@/services/account/session.server';
import { deleteAccount, hasAccountStore, loadAccount, MAX_ACCOUNT_BYTES, saveAccount } from '@/services/account/store.server';
import { guard } from '@/services/guard.server';
import { scoped } from '@/services/requestScope.server';
import { resetSubrequests } from '@/services/subrequests.server';

async function start(request: Request): Promise<{ uid: string } | Response> {
  resetSubrequests();
  const blocked = await guard(request, 'account');
  if (blocked) return blocked;
  const uid = await sessionFrom(request);
  if (!uid) return Response.json({ error: 'unauthorized' }, { status: 401 });
  if (!hasAccountStore()) return Response.json({ error: 'not_configured' }, { status: 501 });
  return { uid };
}

/** eigene Zähler je Anfrage (requestScope.server.ts) */
export const GET = scoped(handleGET);

async function handleGET(request: Request): Promise<Response> {
  const s = await start(request);
  if (s instanceof Response) return s;
  const { ok, data } = await loadAccount(s.uid);
  if (!ok) return Response.json({ error: 'failed' }, { status: 502 });
  return new Response(data ?? 'null', { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

/** eigene Zähler je Anfrage (requestScope.server.ts) */
export const PUT = scoped(handlePUT);

async function handlePUT(request: Request): Promise<Response> {
  const s = await start(request);
  if (s instanceof Response) return s;
  const text = await request.text();
  if (text.length > MAX_ACCOUNT_BYTES) return Response.json({ error: 'too_large' }, { status: 413 });
  try {
    const data = JSON.parse(text) as unknown;
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('not an object');
  } catch {
    return Response.json({ error: 'bad_request' }, { status: 400 });
  }
  return (await saveAccount(s.uid, text)) ? Response.json({ ok: true }) : Response.json({ error: 'failed' }, { status: 502 });
}

/** eigene Zähler je Anfrage (requestScope.server.ts) */
export const DELETE = scoped(handleDELETE);

async function handleDELETE(request: Request): Promise<Response> {
  const s = await start(request);
  if (s instanceof Response) return s;
  let appleCode = '';
  try {
    appleCode = String(((await request.json()) as { appleCode?: unknown }).appleCode ?? '');
  } catch {
    // ohne Inhalt: nur Daten löschen
  }
  if (!(await deleteAccount(s.uid))) return Response.json({ error: 'failed' }, { status: 502 });
  let appleRevoked = false;
  if (s.uid.startsWith('apple:') && appleCode && hasAppleRevokeKey()) {
    appleRevoked = await revokeAppleAuthorization(appleCode).catch(() => false);
  }
  return Response.json({ ok: true, appleRevoked });
}

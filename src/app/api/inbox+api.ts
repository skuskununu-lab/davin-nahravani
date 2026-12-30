/**
 * GET /api/inbox?token=… – Davins Posteingang: gemeldete KI-Bilder und Feedback, neueste zuerst, dazu KI-Kosten und Nutzung.
 * Nur mit dem geheimen INBOX_TOKEN (steht nur auf expo.dev). Im Browser öffnen.
 */
import { CHANNEL3_CENTS, CHANNEL3_FREE, SEARCH_CENTS, SEARCHES_FREE } from '@/services/ai/aiCost';
import { costDayKey, costTable, dayCents, dayId } from '@/services/costs.server';
import { hashOf, hasInboxStore, listInbox, pipeline, type InboxEntry } from '@/services/inbox.server';
import { AI_DAY_CENTS } from '@/services/limits';
import { STAT_EVENTS, statsKey } from '@/services/stats.shared';
import { scoped } from '@/services/requestScope.server';
import { resetSubrequests } from '@/services/subrequests.server';

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function safeImage(v: unknown): string | null {
  const s = typeof v === 'string' ? v : '';
  return /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s) || /^https:\/\/[^\s"'<>]+$/.test(s) ? s : null;
}

function entryHtml(e: InboxEntry): string {
  const img = safeImage(e.image);
  const items = Array.isArray(e.items)
    ? `<ul>${(e.items as Record<string, unknown>[])
        .map((i) => {
          const url = typeof i.url === 'string' && /^https:\/\/[^\s"'<>]+$/.test(i.url) ? i.url : null;
          const label = `${esc(i.brand)} ${esc(i.name)}`.trim();
          return `<li>${url ? `<a href="${esc(url)}" rel="noreferrer" target="_blank">${label}</a>` : label}</li>`;
        })
        .join('')}</ul>`
    : '';
  const fields = Object.entries(e)
    .filter(([k]) => !['image', 'items', 'at'].includes(k))
    .map(([k, v]) => `<div><b>${esc(k)}:</b> ${esc(typeof v === 'object' ? JSON.stringify(v) : v)}</div>`)
    .join('');
  // eine fremde Adresse nur als Link: automatisch geladen würde sie Davins Internet-Adresse verraten
  const picture = !img ? '' : img.startsWith('data:') ? `<img src="${esc(img)}" alt="">` : `<a href="${esc(img)}" rel="noreferrer" target="_blank">Bild öffnen</a>`;
  return `<article><time>${esc(e.at)}</time>${fields}${items}${picture}</article>`;
}

/** anonyme Tages-Summen der letzten 14 Tage als Tabelle */
async function statsHtml(): Promise<string> {
  const days = Array.from({ length: 14 }, (_, i) => new Date(Date.now() - i * 86400_000).toISOString().slice(0, 10));
  const result = await pipeline(days.map((d) => ['HGETALL', statsKey(d)]));
  if (!result) return '<p>Keine Statistik (Upstash nicht erreichbar oder nicht eingerichtet).</p>';
  const rows = result.map(hashOf);
  const cols = [...STAT_EVENTS, 'app_open:ios', 'app_open:android', 'app_open:web'];
  const head = `<tr><th>Tag</th>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr>`;
  const body = days
    .map((d, i) => `<tr><td>${esc(d)}</td>${cols.map((c) => `<td>${esc(rows[i]?.[c] ?? '')}</td>`).join('')}</tr>`)
    .join('');
  return `<div style="overflow-x:auto"><table>${head}${body}</table></div>`;
}

/** Wege mit bezahlter KI: Spalte der Kosten, dahinter die Anzahl (Fotos prüfen gehört zu den Runden, ohne eigene Zahl) */
const COST_COLUMNS: [route: string, title: string, count?: string][] = [
  ['stylist', 'Outfits planen', 'Anfragen'],
  ['photo-check', 'Fotos prüfen'],
  ['tryon', 'Am Model', 'Bilder'],
  ['closet', 'Schrank-Outfits', 'Runden'],
  ['wardrobe-detect', 'Schrank-Scan', 'Teile'],
  ['google', 'Google-Suchen', 'Suchen'],
  ['channel3', 'Channel3', 'Suchen'],
  // die KI hat keine Angabe geschickt: vorsichtiger Betrag (RESERVE_CENTS in limits.ts)
  ['unsure', 'Ohne Angabe (geschätzt)'],
];
const dollar = (cents: number) => `${(cents / 100).toFixed(2)} $`;

/** echte KI-Kosten seit Anfang des letzten Monats, je Tag und je Monat (costs.server.ts) */
async function costHtml(now = new Date()): Promise<string> {
  const first = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1);
  const days: string[] = [];
  for (let at = now.getTime(); at >= first; at -= 86400_000) days.push(new Date(at).toISOString().slice(0, 10));
  const result = await pipeline([
    ...days.map((day) => ['ZRANGE', costDayKey(new Date(day)), '0', '-1', 'WITHSCORES']),
    ['GET', dayId(now)],
  ]);
  if (!result) return '<p>Keine Kosten-Tabelle (Upstash nicht erreichbar oder nicht eingerichtet).</p>';
  const rows = days.map((_, i) => costTable(result[i]));
  const cell = (v: string | number) => `<td>${esc(v)}</td>`;
  const line = (title: string, list: Record<string, number>[]) => {
    const sum = (field: string) => list.reduce((n, r) => n + (r[field] ?? 0), 0);
    const cols = COST_COLUMNS.map(([route, , count]) => cell(dollar(sum(route) / 1000)) + (count ? cell(sum(`${route}:n`)) : ''));
    const total = list.reduce((n, r) => n + dayCents(r), 0);
    return `<tr>${cell(title)}<td><b>${dollar(total)}</b></td>${cols.join('')}</tr>`;
  };
  const titles = COST_COLUMNS.map(([, title, count]) => `<th>${title}</th>${count ? `<th>${count}</th>` : ''}`).join('');
  const months = [...new Set(days.map((day) => day.slice(0, 7)))].map((month) =>
    line(
      `Monat ${month}`,
      rows.filter((_, i) => days[i].startsWith(month)),
    ),
  );
  return `<p>Gerechnet aus den Zahlen in Googles Antworten und der Preisliste, in US-Dollar ohne Steuer. Die Rechnungen der Anbieter gelten.
Im Monat sind ${SEARCHES_FREE} Google-Suchen frei, jede weitere kostet ${SEARCH_CENTS} Cent. Bei Channel3 sind ${CHANNEL3_FREE} frei, danach ${CHANNEL3_CENTS} Cent.
Notbremse: ab ${dollar(AI_DAY_CENTS)} am Tag macht die KI Pause. Heute gebucht, mit allem, was gerade läuft: <b>${dollar((Number(result[days.length]) || 0) / 1000)}</b></p>
<div style="overflow-x:auto"><table><tr><th>Tag</th><th>Gesamt</th>${titles}</tr>${months.join('')}${days
    .map((day, i) => (Object.keys(rows[i]).length ? line(day, [rows[i]]) : ''))
    .join('')}</table></div>`;
}

/** eigene Zähler je Anfrage (requestScope.server.ts) */
export const GET = scoped(handleGET);

async function handleGET(request: Request): Promise<Response> {
  const expected = process.env.INBOX_TOKEN ?? '';
  const token = new URL(request.url).searchParams.get('token') ?? '';
  if (expected.length < 16 || !sameText(token, expected)) return new Response('Not found', { status: 404 });
  resetSubrequests();
  const [reports, feedback, stats, costs] = await Promise.all([
    listInbox('report'),
    listInbox('feedback'),
    statsHtml(),
    costHtml(),
  ]);
  const section = (title: string, list: InboxEntry[] | null) =>
    `<h2>${title} (${list?.length ?? 0})</h2>${list?.length ? list.map(entryHtml).join('') : '<p>Nichts da.</p>'}`;
  const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Outfitbuilder – Posteingang</title>
<style>body{font-family:-apple-system,system-ui,sans-serif;max-width:760px;margin:24px auto;padding:0 16px;background:#F6F3EE;color:#1F1E22}
article{background:#fff;border-radius:12px;padding:14px;margin:12px 0}time{color:#888;font-size:13px}table{border-collapse:collapse;font-size:12px;background:#fff}td,th{border:1px solid #ddd;padding:4px 6px;text-align:right}img{max-width:100%;border-radius:8px;margin-top:8px}</style></head>
<body><h1>Posteingang</h1>${hasInboxStore() ? '' : '<p><b>Upstash ist nicht eingerichtet:</b> Meldungen stehen nur in den Server-Logs auf expo.dev.</p>'}
<h2>KI-Kosten</h2>${costs}
${section('Gemeldete KI-Bilder', reports)}${section('Feedback', feedback)}<h2>Nutzung (anonym, Tages-Summen)</h2>${stats}</body></html>`;
  return new Response(html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
  });
}

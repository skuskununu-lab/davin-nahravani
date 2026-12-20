/**
 * GET /api/inbox?token=… – Davins Posteingang: gemeldete KI-Bilder und Feedback, neueste zuerst.
 * Nur mit dem geheimen INBOX_TOKEN (steht nur auf expo.dev). Im Browser öffnen.
 */
import { hasInboxStore, listInbox, type InboxEntry } from '@/services/inbox.server';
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
  return `<article><time>${esc(e.at)}</time>${fields}${items}${img ? `<img src="${esc(img)}" alt="">` : ''}</article>`;
}

export async function GET(request: Request): Promise<Response> {
  const expected = process.env.INBOX_TOKEN ?? '';
  const token = new URL(request.url).searchParams.get('token') ?? '';
  if (expected.length < 16 || !sameText(token, expected)) return new Response('Not found', { status: 404 });
  resetSubrequests();
  const [reports, feedback] = await Promise.all([listInbox('report'), listInbox('feedback')]);
  const section = (title: string, list: InboxEntry[] | null) =>
    `<h2>${title} (${list?.length ?? 0})</h2>${list?.length ? list.map(entryHtml).join('') : '<p>Nichts da.</p>'}`;
  const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Outfitbuilder – Posteingang</title>
<style>body{font-family:-apple-system,system-ui,sans-serif;max-width:760px;margin:24px auto;padding:0 16px;background:#F6F3EE;color:#1F1E22}
article{background:#fff;border-radius:12px;padding:14px;margin:12px 0}time{color:#888;font-size:13px}img{max-width:100%;border-radius:8px;margin-top:8px}</style></head>
<body><h1>Posteingang</h1>${hasInboxStore() ? '' : '<p><b>Upstash ist nicht eingerichtet:</b> Meldungen stehen nur in den Server-Logs auf expo.dev.</p>'}
${section('Gemeldete KI-Bilder', reports)}${section('Feedback', feedback)}</body></html>`;
  return new Response(html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
  });
}

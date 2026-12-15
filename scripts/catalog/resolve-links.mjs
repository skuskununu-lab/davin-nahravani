/**
 * Findet für jedes Katalog-Modell die echte Produktseite und prüft, ob sie lädt.
 *   node scripts/catalog/resolve-links.mjs
 * Liest  docs/link-check/links.json   (schreibt der Test src/__tests__/catalog-links.test.ts)
 * Schreibt docs/link-check/resolved.json  ({ "Marke|Modell|gender": "https://…" }, nur geprüfte Seiten)
 *          docs/link-check/report.md      (Übersicht für Menschen)
 * Danach den Inhalt von resolved.json in src/data/productUrls.ts übernehmen.
 *
 * Weg: Google "Auf gut Glück" (btnI) mit "site:<Marke>" → Weiterleitung auf den ersten Treffer.
 */
import { readFile, writeFile } from 'node:fs/promises';

const DIR = 'docs/link-check';
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
// Google-Einwilligung (EU) überspringen, sonst kommt erst die Cookie-Seite
const COOKIE = 'CONSENT=YES+cb; SOCS=CAESEwgDEgk0ODE3Nzk3MjQaAmRlIAEaBgiA_LyaBg';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function fromGoogle(href) {
  if (!href) return null;
  const abs = href.startsWith('/') ? `https://www.google.com${href}` : href;
  const u = new URL(abs);
  if (/(^|\.)google\.[a-z.]+$/.test(u.hostname)) {
    const q = u.searchParams.get('q') ?? u.searchParams.get('url');
    return q && /^https?:/.test(q) ? q : null;
  }
  return abs;
}

async function lucky(query) {
  const url = `https://www.google.com/search?btnI=1&hl=de&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { 'User-Agent': UA, Cookie: COOKIE }, redirect: 'manual' });
  const loc = res.headers.get('location');
  if (loc) return fromGoogle(loc);
  const html = await res.text();
  // "Weiterleitungshinweis"-Seite: der Link steht im Text
  const m = html.match(/href="(\/url\?q=[^"]+)"/) ?? html.match(/href="(https?:\/\/(?!www\.google)[^"]+)"/);
  return m ? fromGoogle(m[1].replace(/&amp;/g, '&')) : null;
}

async function check(url) {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow' });
    return { status: res.status, final: res.url };
  } catch (e) {
    return { status: `Fehler (${e.cause?.code ?? e.message})`, final: url };
  }
}

const looksLikeProduct = (url) =>
  !/[?&](q|query|search)=|\/search|\/suche|\/s\?|\/c\/|category|kategorie|\/collections?\/?$/i.test(url) &&
  new URL(url).pathname.split('/').filter(Boolean).length >= 2;

const links = JSON.parse(await readFile(`${DIR}/links.json`, 'utf8'));
const resolved = {};
const rows = ['| Modell | Seite | Status | Produktseite? |', '|---|---|---|---|'];
for (const l of links) {
  let hit = null;
  try {
    hit = await lucky(l.query);
  } catch (e) {
    console.warn('Google nicht erreichbar:', e.message);
  }
  const c = hit ? await check(hit) : { status: '-', final: '' };
  const ok = !!hit && c.status === 200 && looksLikeProduct(c.final);
  if (ok) resolved[l.key] = c.final;
  rows.push(`| ${l.key} | ${c.final || 'kein Treffer'} | ${c.status} | ${ok ? 'ja' : 'nein'} |`);
  console.log(`${ok ? 'OK' : '--'} ${l.key} → ${c.final || 'kein Treffer'} (${c.status})`);
  await sleep(2500); // langsam, sonst sperrt Google
}
const n = Object.keys(resolved).length;
await writeFile(`${DIR}/resolved.json`, JSON.stringify(resolved, null, 1) + '\n');
await writeFile(
  `${DIR}/report.md`,
  `# Link-Prüfung\n\n${n} von ${links.length} Modellen haben eine geprüfte Produktseite.\n\n${rows.join('\n')}\n`,
);
console.log(`\n${n}/${links.length} ok → ${DIR}/resolved.json`);

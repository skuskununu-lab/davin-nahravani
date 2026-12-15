/**
 * Prüft die Produkt-Links des Demo-Katalogs: Wohin springt "Auf gut Glück"?
 *   node scripts/catalog/check-links.mjs [links.json] [report.md]
 * links.json (Liste von {brand, model, gender, url}) kommt aus dem Test
 * src/__tests__/catalog-links.test.ts (wird dort geschrieben).
 * Für jeden Link: erster Suchtreffer bei DuckDuckGo + ob die Seite lädt.
 */
import { readFile, writeFile } from 'node:fs/promises';

const [input = 'docs/link-check/links.json', output = 'docs/link-check/report.md'] = process.argv.slice(2);
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function firstHit(query) {
  const res = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, { headers: { 'User-Agent': UA } });
  const html = await res.text();
  const m = html.match(/class="result__a"[^>]*href="([^"]+)"/);
  if (!m) return null;
  const href = m[1].replace(/&amp;/g, '&');
  const uddg = /[?&]uddg=([^&]+)/.exec(href);
  return uddg ? decodeURIComponent(uddg[1]) : href;
}

async function status(url) {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow' });
    return res.status;
  } catch {
    return 'Fehler';
  }
}

const links = JSON.parse(await readFile(input, 'utf8'));
const rows = ['| Produkt | erster Treffer | Status | Produktseite? |', '|---|---|---|---|'];
let good = 0;
for (const l of links) {
  const query = decodeURIComponent(new URL(l.url).searchParams.get('q') ?? '').replace(/^\\\s*/, '');
  const hit = await firstHit(query).catch(() => null);
  const code = hit ? await status(hit) : '-';
  // grobe Prüfung: Produktseiten haben meist eine lange Adresse mit Artikelnummer
  const looksLikeProduct = !!hit && !/search|suche|\/s\?|category|kategorie|\/c\//i.test(hit) && hit.split('/').length > 4;
  if (looksLikeProduct && code === 200) good++;
  rows.push(`| ${l.brand} ${l.model} (${l.gender}) | ${hit ?? 'kein Treffer'} | ${code} | ${looksLikeProduct ? 'ja' : 'nein'} |`);
  console.log(`${looksLikeProduct && code === 200 ? 'OK ' : '-- '} ${l.brand} ${l.model} → ${hit}`);
  await sleep(1500); // höflich bleiben
}
const report = `# Link-Prüfung\n\n${good} von ${links.length} Links landen direkt auf einer Produktseite.\n\n${rows.join('\n')}\n`;
await writeFile(output, report);
console.log(`\n${good}/${links.length} ok → ${output}`);

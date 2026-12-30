#!/usr/bin/env node
/**
 * Ruft jeden Produkt-Link einmal auf und schreibt, welche Seiten nicht gehen.
 *   npm test   (schreibt docs/link-check/links.json)
 *   node scripts/catalog/check-links.mjs
 * 404/410 = Seite weg → Link in src/data/productUrls.ts ersetzen.
 * 403/429 = der Shop blockt automatische Aufrufe → im Browser von Hand prüfen.
 */
import fs from 'node:fs';

const links = JSON.parse(fs.readFileSync('docs/link-check/links.json', 'utf8'));
const rows = [];
for (const { name, url } of links) {
  let status;
  try {
    const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20_000) });
    status = res.status;
  } catch (e) {
    status = `Fehler: ${e.cause?.code ?? e.message}`;
  }
  const ok = status === 200;
  rows.push(`| ${ok ? '✓' : '✗'} | ${name} | ${status} | ${url} |`);
  console.log(ok ? '✓' : '✗', status, name);
}
const report = ['| | Teil | Status | Link |', '|---|---|---|---|', ...rows].join('\n');
fs.writeFileSync('docs/link-check/report.md', report + '\n');
console.log(
  `\n${rows.filter((r) => r.startsWith('| ✓')).length} von ${rows.length} direkt erreichbar → docs/link-check/report.md`,
);

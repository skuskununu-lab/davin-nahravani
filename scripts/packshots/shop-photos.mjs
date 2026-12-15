#!/usr/bin/env node
/**
 * Holt für jeden Demo-Artikel das Produktfoto von seiner Shopseite
 * (og:image bzw. Produktbild aus den Seitendaten) und stellt es frei.
 * Nur für den Prototyp – vor dem App-Store-Start durch lizenzierte
 * Bilder (Partnerprogramme) ersetzen.
 *
 *   npx jest src/__tests__/catalog-links.test.ts   (schreibt docs/link-check/links.json)
 *   node scripts/packshots/shop-photos.mjs [Zielordner]
 *
 * Ergebnis: <Ziel>/raw/*.jpg (Original), <Ziel>/*.webp (freigestellt), <Ziel>/manifest.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { Buffer } from 'node:buffer';

import { cutout } from '../cutout/worker.mjs';

const outDir = path.resolve(process.argv[2] ?? 'shop-photos');
fs.mkdirSync(path.join(outDir, 'raw'), { recursive: true });
const links = JSON.parse(fs.readFileSync('docs/link-check/links.json', 'utf8'));
const slug = (s) =>
  s
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-');
const decode = (s) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&#x2F;/g, '/')
    .replace(/&#47;/g, '/');

function findImages(html, base) {
  const found = [];
  const meta = /<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image)["'][^>]*>/gi;
  for (const tag of html.match(meta) ?? []) {
    const m = /content=["']([^"']+)["']/i.exec(tag);
    if (m) found.push(m[1]);
  }
  for (const block of html.match(/<script[^>]+application\/ld\+json[^>]*>[\s\S]*?<\/script>/gi) ?? []) {
    const m = /"image"\s*:\s*(\[\s*)?"([^"]+)"/.exec(block);
    if (m) found.push(m[2]);
  }
  return [...new Set(found.map((u) => new URL(decode(u), base).href))];
}

const manifest = [];
for (const [i, { name, url }] of links.entries()) {
  const file = slug(name);
  const entry = { name, url, file, ok: false };
  try {
    if (!fs.existsSync(path.join(outDir, `${file}.webp`))) {
      const page = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20_000) });
      if (!page.ok) throw new Error(`Seite: HTTP ${page.status}`);
      const images = findImages(await page.text(), page.url);
      if (!images.length) throw new Error('kein Produktbild auf der Seite');
      entry.image = images[0];
      const img = await fetch(images[0], { signal: AbortSignal.timeout(20_000) });
      if (!img.ok) throw new Error(`Bild: HTTP ${img.status}`);
      const buf = Buffer.from(await img.arrayBuffer());
      fs.writeFileSync(path.join(outDir, 'raw', `${file}.jpg`), buf);
      fs.writeFileSync(path.join(outDir, `${file}.webp`), await cutout(buf));
    }
    entry.ok = true;
  } catch (e) {
    entry.error = String(e.cause?.code ?? e.message);
  }
  manifest.push(entry);
  console.log(`[${i + 1}/${links.length}] ${entry.ok ? '✓' : '✗'} ${name}${entry.error ? ` – ${entry.error}` : ''}`);
}
fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 1) + '\n');
console.log(`\n${manifest.filter((m) => m.ok).length} von ${manifest.length} Fotos → ${outDir}`);

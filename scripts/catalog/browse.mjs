#!/usr/bin/env node
/**
 * Öffnet jeden Produkt-Link in einem echten Browser (wie ein Mensch) und
 *  1. prüft, ob wirklich die Produktseite kommt (Status, Ziel-Adresse, Titel, Bildschirmfoto),
 *  2. lädt alle Produktfotos der Seite (Galerie), damit wir die flach ausgelegten aussuchen,
 *  3. liest den aktuellen Preis und – bei Angeboten – den durchgestrichenen alten Preis.
 * Nur für den Prototyp. Vor dem App-Store-Start Bilder aus Partnerprogrammen nehmen.
 *
 *   npm i --no-save playwright && npx playwright install chromium
 *   npx jest src/__tests__/catalog-links.test.ts      (schreibt docs/link-check/links.json)
 *   node scripts/catalog/browse.mjs ~/shop-photos [Name-Filter]
 *
 * Optionen (Umgebungsvariablen):
 *   LINKS=datei.json   andere Link-Liste (z. B. scripts/catalog/candidates.json)
 *   REFRESH=1          auch fertige Artikel neu öffnen (z. B. um Preise zu aktualisieren)
 *   NO_IMAGES=1        keine Fotos laden (nur Link + Preis prüfen)
 *
 * Ergebnis in <Ziel>: report.md, report.json, shots/<slug>.jpg (Seite), img/<slug>/NN.jpg (Fotos)
 * Bereits fertige Artikel werden übersprungen (report.json bleibt erhalten).
 */
import fs from 'node:fs';
import path from 'node:path';

import { chromium } from 'playwright';

const out = path.resolve(process.argv[2] ?? 'shop-photos');
const filter = process.argv[3]?.toLowerCase();
const linksFile = process.env.LINKS ?? 'docs/link-check/links.json';
const refresh = process.env.REFRESH === '1';
const noImages = process.env.NO_IMAGES === '1';
const links = JSON.parse(fs.readFileSync(linksFile, 'utf8')).filter((l) => !filter || l.name.toLowerCase().includes(filter));
const slug = (s) =>
  s
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-');

fs.mkdirSync(path.join(out, 'shots'), { recursive: true });
const reportFile = path.join(out, 'report.json');
const report = fs.existsSync(reportFile) ? JSON.parse(fs.readFileSync(reportFile, 'utf8')) : {};

const headless = process.env.HEADLESS === '1';
const browser = await chromium.launch({ channel: 'chrome', headless }).catch(() => chromium.launch({ headless }));
const context = await browser.newContext({
  locale: 'de-DE',
  timezoneId: 'Europe/Berlin',
  viewport: { width: 1280, height: 900 },
});

/** Alle großen Produktbilder auf der Seite: Seitendaten (JSON-LD), og:image und große <img>. */
function collectImages() {
  const urls = [];
  const add = (u) => {
    if (typeof u === 'string' && u && !u.startsWith('data:')) urls.push(new URL(u, location.href).href);
  };
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(walk);
    if (/Product/i.test(String(node['@type'] ?? ''))) {
      const img = node.image;
      (Array.isArray(img) ? img : [img]).forEach((i) => add(typeof i === 'object' ? (i?.url ?? i?.contentUrl) : i));
    }
    Object.values(node).forEach(walk);
  };
  document.querySelectorAll('script[type="application/ld+json"]').forEach((s) => {
    try {
      walk(JSON.parse(s.textContent));
    } catch {}
  });
  document.querySelectorAll('meta[property="og:image"], meta[name="twitter:image"]').forEach((m) => add(m.content));
  // Galerie: große Bilder im oberen Teil der Seite (Empfehlungen weiter unten auslassen)
  const limit = window.innerHeight * 2.5;
  document.querySelectorAll('img').forEach((img) => {
    const r = img.getBoundingClientRect();
    if (r.top + window.scrollY > limit || img.naturalWidth < 500) return;
    const best = (img.srcset || '')
      .split(',')
      .map((s) => s.trim().split(/\s+/))
      .filter(([u]) => u)
      .sort((a, b) => parseInt(b[1] ?? '0', 10) - parseInt(a[1] ?? '0', 10))[0]?.[0];
    add(best || img.currentSrc || img.src);
  });
  return [...new Set(urls)];
}

/** Aktueller Preis (Seitendaten) und durchgestrichener alter Preis (bei Angeboten). */
function readPrices() {
  const num = (t) => {
    const m = t.replace(/\s/g, '').match(/(\d[\d.,]*)€|€(\d[\d.,]*)|EUR(\d[\d.,]*)/);
    if (!m) return undefined;
    let v = m[1] ?? m[2] ?? m[3];
    if (/,\d{1,2}$/.test(v)) v = v.replace(/\./g, '').replace(',', '.');
    else v = v.replace(/,/g, '');
    const n = parseFloat(v);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  let price;
  let currency;
  const walk = (node) => {
    if (!node || typeof node !== 'object' || price) return;
    if (Array.isArray(node)) return node.forEach(walk);
    if (/Offer/i.test(String(node['@type'] ?? ''))) {
      const p = parseFloat(node.price ?? node.lowPrice);
      if (p > 0) {
        price = p;
        currency = node.priceCurrency;
        return;
      }
    }
    Object.values(node).forEach(walk);
  };
  document.querySelectorAll('script[type="application/ld+json"]').forEach((s) => {
    try {
      walk(JSON.parse(s.textContent));
    } catch {}
  });
  if (!price) {
    const meta = document.querySelector('meta[property="product:price:amount"], meta[property="og:price:amount"]');
    if (meta) {
      price = parseFloat(meta.content);
      currency = document.querySelector('meta[property="product:price:currency"], meta[property="og:price:currency"]')?.content;
    }
  }
  // durchgestrichene Preise im oberen Teil der Seite (nicht in Empfehlungen weiter unten)
  const struck = [];
  const limit = window.innerHeight * 1.5;
  document.querySelectorAll('s, del, span, p, div').forEach((el) => {
    if (el.children.length > 2 || !el.textContent || el.textContent.length > 40) return;
    const r = el.getBoundingClientRect();
    if (!r.width || r.top + window.scrollY > limit) return;
    if (!getComputedStyle(el).textDecorationLine.includes('line-through')) return;
    const n = num(el.textContent);
    if (n) struck.push(n);
  });
  const was = struck.length ? Math.max(...struck) : undefined;
  return { price, currency, was: was && price && was > price ? was : undefined };
}

const page = await context.newPage();
for (const [i, { name, url }] of links.entries()) {
  const file = slug(name);
  const done = report[file]?.ok && report[file].url === url && (noImages || fs.existsSync(path.join(out, 'img', file)));
  if (done && !refresh) continue;
  const entry = { name, url, file, ok: false };
  try {
    const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 });
    entry.status = res?.status();
    await page.waitForTimeout(5000);
    for (let y = 0; y < 3; y++) {
      await page.mouse.wheel(0, 700);
      await page.waitForTimeout(700);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(800);
    entry.finalUrl = page.url();
    entry.title = (await page.title()).slice(0, 120);
    entry.product = await page.evaluate(
      () =>
        /"@type"\s*:\s*"Product"/.test(
          [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent).join(''),
        ) || document.querySelector('meta[property="og:type"]')?.content === 'product',
    );
    Object.assign(entry, await page.evaluate(readPrices));
    entry.checked = new Date().toISOString().slice(0, 10);
    await page.screenshot({ path: path.join(out, 'shots', `${file}.jpg`), type: 'jpeg', quality: 60 });
    const images = noImages ? [] : (await page.evaluate(collectImages)).slice(0, 14);
    entry.images = [];
    fs.mkdirSync(path.join(out, 'img', file), { recursive: true });
    for (const [n, src] of images.entries()) {
      try {
        const r = await context.request.get(src, { headers: { referer: entry.finalUrl }, timeout: 30_000 });
        const type = r.headers()['content-type'] ?? '';
        if (!r.ok() || !type.startsWith('image/')) continue;
        const ext = type.includes('png') ? 'png' : type.includes('webp') ? 'webp' : type.includes('avif') ? 'avif' : 'jpg';
        const name2 = `${String(n).padStart(2, '0')}.${ext}`;
        fs.writeFileSync(path.join(out, 'img', file, name2), await r.body());
        entry.images.push({ file: name2, src });
      } catch {}
    }
    if (noImages && report[file]?.images) entry.images = report[file].images;
    entry.ok = (entry.status ?? 0) < 400;
  } catch (e) {
    entry.error = String(e.message).split('\n')[0];
  }
  report[file] = entry;
  fs.writeFileSync(reportFile, JSON.stringify(report, null, 1) + '\n');
  console.log(
    `[${i + 1}/${links.length}] ${entry.ok ? '✓' : '✗'} ${entry.status ?? ''} ${name} – ${entry.images?.length ?? 0} Fotos – ${entry.price ?? '?'} ${entry.currency ?? ''}${entry.was ? ` (statt ${entry.was})` : ''}${entry.error ? ` – ${entry.error}` : ''}`,
  );
}
await browser.close();

const rows = Object.values(report)
  .sort((a, b) => a.name.localeCompare(b.name))
  .map(
    (e) =>
      `| ${e.ok ? '✓' : '✗'} | ${e.name} | ${e.status ?? e.error ?? ''} | ${e.product ? 'ja' : 'nein'} | ${e.images?.length ?? 0} | ${e.price ?? ''}${e.was ? ` (statt ${e.was})` : ''} | ${(e.title ?? '').replace(/\|/g, '/')} | ${e.finalUrl ?? e.url} |`,
  );
fs.writeFileSync(
  path.join(out, 'report.md'),
  [
    '| | Teil | Status | Produktseite | Fotos | Preis | Seitentitel | Adresse am Ende |',
    '|---|---|---|---|---|---|---|---|',
    ...rows,
  ].join('\n') + '\n',
);
console.log(`\nFertig → ${out}/report.md`);

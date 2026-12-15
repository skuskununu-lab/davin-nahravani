/**
 * Freisteller für alle Demo-Fotos vorbereiten (auf dem Mac ausführen):
 *
 *   node scripts/cutout/prepare.mjs            → schneidet alle Fotos aus (füllt .cache/cutouts)
 *   node scripts/cutout/prepare.mjs --sheet    → zusätzlich Kontaktbögen in docs/cutout-check/
 *
 * Danach zeigt die App die Outfit-Übersicht sofort, ohne Wartezeit.
 * Die Kontaktbögen zeigen pro Foto: Original (klein) + Freisteller auf dem Outfit-Hintergrund,
 * damit man sieht, welche Fotos sich eignen (ausgelegt = gut, angezogen = schlecht).
 * Weitere Kandidaten-Fotos zum Prüfen: scripts/cutout/candidates.json
 */
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import sharp from 'sharp';

import { cutout } from './worker.mjs';

const ROOT = process.cwd();
const CACHE = path.join(ROOT, '.cache', 'cutouts');
const SHEET_DIR = path.join(ROOT, 'docs', 'cutout-check');
const withSheet = process.argv.includes('--sheet');

/** Muss genauso sein wie unsplashUrl() in src/data/photos.ts (sonst passt der Cache nicht). */
const unsplashUrl = (id, width = 900) => `https://images.unsplash.com/photo-${id}?w=${width}&q=80&auto=format&fit=crop`;

function readPhotos() {
  const src = readFileSync(path.join(ROOT, 'src', 'data', 'photos.ts'), 'utf8');
  const start = src.indexOf('const PHOTOS');
  const block = src.slice(start, src.indexOf('\n};', start));
  const list = [];
  let template = null;
  for (const line of block.split('\n')) {
    const t = /^ {2}'?([A-Za-z][^':]*?)'?: \{/.exec(line);
    if (t) {
      template = t[1];
      continue;
    }
    const c = /^ {4}'?([\w:]+)'?: '(\d{9,13}-[0-9a-f]+)'/.exec(line);
    if (c && template) list.push({ template, color: c[1], id: c[2] });
  }
  return list;
}

function readCandidates() {
  const file = path.join(ROOT, 'scripts', 'cutout', 'candidates.json');
  if (!existsSync(file)) return [];
  return JSON.parse(readFileSync(file, 'utf8')).map((c) => ({ ...c, candidate: true }));
}

const esc = (s) => s.replace(/[<>&]/g, (ch) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[ch]);

async function tile(entry, original, cut) {
  const W = 300;
  const H = 380;
  const label = `${entry.candidate ? '★ ' : ''}${entry.template} · ${entry.color}`;
  const svg = Buffer.from(
    `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${W}" height="${H}" fill="#EFE8DD"/>
      <rect width="${W}" height="44" fill="#16151A"/>
      <text x="8" y="18" font-family="Helvetica, Arial" font-size="14" fill="#fff">${esc(label)}</text>
      <text x="8" y="36" font-family="Helvetica, Arial" font-size="12" fill="#ccc">${esc(entry.id)}</text>
    </svg>`,
  );
  const layers = [];
  if (cut) {
    layers.push({
      input: await sharp(cut)
        .resize(W - 20, H - 64, { fit: 'inside' })
        .toBuffer(),
      top: 54,
      left: 10,
    });
  }
  if (original) {
    layers.push({ input: await sharp(original).resize(90, 90, { fit: 'cover' }).toBuffer(), top: H - 96, left: W - 96 });
  }
  return sharp(svg).composite(layers).png().toBuffer();
}

async function main() {
  const entries = [...readPhotos(), ...readCandidates()];
  mkdirSync(CACHE, { recursive: true });
  const tiles = [];
  let ok = 0;
  for (const [i, entry] of entries.entries()) {
    const url = unsplashUrl(entry.id);
    const out = path.join(CACHE, `${createHash('sha1').update(url).digest('hex')}.webp`);
    let original = null;
    let cut = null;
    try {
      if (existsSync(out) && !withSheet) {
        ok++;
        continue;
      }
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      original = Buffer.from(await res.arrayBuffer());
      cut = existsSync(out) ? await readFile(out) : await cutout(original);
      if (!existsSync(out)) await writeFile(out, cut);
      ok++;
      console.log(`[${i + 1}/${entries.length}] ok   ${entry.template} ${entry.color}`);
    } catch (error) {
      console.log(`[${i + 1}/${entries.length}] FAIL ${entry.template} ${entry.color}: ${error.message}`);
    }
    if (withSheet) tiles.push(await tile(entry, original, cut));
  }
  console.log(`${ok}/${entries.length} Freisteller fertig in .cache/cutouts`);

  if (withSheet) {
    mkdirSync(SHEET_DIR, { recursive: true });
    const cols = 4;
    const perSheet = 16;
    for (let s = 0; s * perSheet < tiles.length; s++) {
      const part = tiles.slice(s * perSheet, (s + 1) * perSheet);
      const rows = Math.ceil(part.length / cols);
      const sheet = sharp({ create: { width: cols * 300, height: rows * 380, channels: 3, background: '#ffffff' } }).composite(
        part.map((input, k) => ({ input, left: (k % cols) * 300, top: Math.floor(k / cols) * 380 })),
      );
      const file = path.join(SHEET_DIR, `sheet-${String(s + 1).padStart(2, '0')}.jpg`);
      await sheet.jpeg({ quality: 80 }).toFile(file);
      console.log('Kontaktbogen:', path.relative(ROOT, file));
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

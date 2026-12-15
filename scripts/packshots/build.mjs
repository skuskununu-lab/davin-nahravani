#!/usr/bin/env node
/**
 * Baut aus den ausgesuchten Shop-Fotos die freigestellten Bilder für die Outfit-Ansicht.
 *
 *   node scripts/packshots/build.mjs <Foto-Ordner von browse.mjs>
 *
 * Liest scripts/packshots/choices.json:
 *   { "<slug von Marke+Modell>": { "img": "03.jpg", "color": "navy" }, ... }
 * (nur flach ausgelegte Fotos, Vorderseite, ohne Model – von Hand ausgesucht)
 * Schreibt assets/packshots/<slug>.webp und src/data/packshots.ts.
 */
import fs from 'node:fs';
import path from 'node:path';

import sharp from 'sharp';

import { cutout } from '../cutout/worker.mjs';

const photos = path.resolve(process.argv[2] ?? 'shop-photos');
const choices = JSON.parse(fs.readFileSync('scripts/packshots/choices.json', 'utf8'));
const outDir = 'assets/packshots';
fs.mkdirSync(outDir, { recursive: true });

const rows = [];
for (const [slug, { img, color }] of Object.entries(choices).sort()) {
  const file = path.join(outDir, `${slug}.webp`);
  if (!fs.existsSync(file)) {
    const cut = await cutout(fs.readFileSync(path.join(photos, 'img', slug, img)));
    fs.writeFileSync(file, await sharp(cut).resize(700, 700, { fit: 'inside' }).webp({ quality: 85 }).toBuffer());
  }
  const { width, height } = await sharp(file).metadata();
  rows.push(
    `  '${slug}': { source: require('../../assets/packshots/${slug}.webp'), aspect: ${(height / width).toFixed(3)}, color: '${color}' },`,
  );
  console.log('✓', slug);
}

fs.writeFileSync(
  'src/data/packshots.ts',
  `/**
 * Freigestellte Produktfotos der verlinkten Artikel (flach ausgelegt, von der Shopseite).
 * Nur für den Prototyp – vor dem App-Store-Start durch Bilder aus Partnerprogrammen ersetzen.
 * Erzeugt mit scripts/packshots/build.mjs – nicht von Hand ändern.
 * Schlüssel = Marke + Modell als slug, aspect = Höhe / Breite, color = Farbe auf dem Foto
 */
/* eslint-disable @typescript-eslint/no-require-imports */
export const PACKSHOTS: Record<string, { source: number; aspect: number; color: string }> = {
${rows.join('\n')}
};
`,
);
console.log(`\n${rows.length} Bilder → ${outDir}, src/data/packshots.ts`);

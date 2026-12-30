#!/usr/bin/env node
/**
 * Baut aus den ausgesuchten Shop-Fotos die freigestellten Bilder für die Outfit-Ansicht.
 *
 *   node scripts/packshots/build.mjs <Foto-Ordner von browse.mjs>
 *
 * Liest scripts/packshots/choices.json:
 *   { "<slug von Marke+Modell>": { "gender"?: "women"|"men", "shots": [["03", "navy"], ...] }, ... }
 * (Foto-Nummer + Farbe; nur flach ausgelegte Fotos, Vorderseite, ohne Model – von Hand ausgesucht.
 *  Schuhe einzeln von der Seite. gender nur, wenn es ein reines Damen- bzw. Herrenteil ist.
 *  "flat": true = einfarbiger Hintergrund, mit Füllen statt KI freistellen – wenn die KI Reste übrig lässt.)
 * Schreibt assets/packshots/<slug>.webp und src/data/packshots.ts.
 */
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';

import sharp from 'sharp';

import { cutout } from '../cutout/worker.mjs';

const photos = path.resolve(process.argv[2] ?? 'shop-photos');
const choices = JSON.parse(fs.readFileSync('scripts/packshots/choices.json', 'utf8'));
const outDir = 'assets/packshots';
fs.mkdirSync(outDir, { recursive: true });

/** Hintergrund von den Rändern her wegfüllen (für Fotos auf einfarbigem Grund) */
async function fillCutout(input, tol = 8) {
  const { data, info } = await sharp(input)
    .resize(900, 900, { fit: 'inside' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const W = info.width;
  const H = info.height;
  const rgba = Buffer.alloc(W * H * 4, 255);
  const seen = new Uint8Array(W * H);
  const isBg = (i) =>
    Math.abs(data[i * 3] - data[0]) + Math.abs(data[i * 3 + 1] - data[1]) + Math.abs(data[i * 3 + 2] - data[2]) < tol * 3;
  const queue = [];
  for (let x = 0; x < W; x++) queue.push(x, (H - 1) * W + x);
  for (let y = 0; y < H; y++) queue.push(y * W, y * W + W - 1);
  while (queue.length) {
    const i = queue.pop();
    if (seen[i] || !isBg(i)) continue;
    seen[i] = 1;
    const x = i % W;
    if (x > 0) queue.push(i - 1);
    if (x < W - 1) queue.push(i + 1);
    if (i >= W) queue.push(i - W);
    if (i < (H - 1) * W) queue.push(i + W);
  }
  for (let i = 0; i < W * H; i++) {
    rgba[i * 4] = data[i * 3];
    rgba[i * 4 + 1] = data[i * 3 + 1];
    rgba[i * 4 + 2] = data[i * 3 + 2];
    rgba[i * 4 + 3] = seen[i] ? 0 : 255;
  }
  return sharp(rgba, { raw: { width: W, height: H, channels: 4 } })
    .png()
    .toBuffer()
    .then((png) => sharp(png).trim({ threshold: 10 }).toBuffer());
}

const rows = [];
for (const [slug, { gender, shots, flat }] of Object.entries(choices).sort()) {
  for (const [nr, color] of shots) {
    const key = `${slug}--${color}`;
    const file = path.join(outDir, `${key}.webp`);
    if (!fs.existsSync(file)) {
      const dir = path.join(photos, 'img', slug);
      const img = fs.readdirSync(dir).find((f) => f.startsWith(`${nr}.`));
      const input = fs.readFileSync(path.join(dir, img));
      // schon freigestellt (PNG mit Transparenz)? Dann nur zuschneiden.
      const cut = (await sharp(input).metadata()).hasAlpha
        ? await sharp(input).trim({ threshold: 10 }).toBuffer()
        : flat
          ? await fillCutout(input)
          : await cutout(input);
      fs.writeFileSync(file, await sharp(cut).resize(700, 700, { fit: 'inside' }).webp({ quality: 85 }).toBuffer());
    }
    const { width, height } = await sharp(file).metadata();
    const g = gender ? `, gender: '${gender}'` : '';
    rows.push(
      `  '${key}': { product: '${slug}', color: '${color}'${g}, aspect: ${(height / width).toFixed(3)}, source: require('../../assets/packshots/${key}.webp') },`,
    );
    console.log('✓', key);
  }
}

fs.writeFileSync(
  'src/data/packshots.ts',
  `import type { Gender } from '@/services/types';

export interface Packshot {
  product: string;
  color: string;
  gender?: Gender;
  aspect: number;
  source: number;
}

/**
 * Freigestellte Produktfotos der verlinkten Artikel (flach ausgelegt, von der Shopseite).
 * Nur für den Prototyp – vor dem App-Store-Start durch Bilder aus Partnerprogrammen ersetzen.
 * Erzeugt mit scripts/packshots/build.mjs – nicht von Hand ändern.
 * product = Marke + Modell als slug, color = Farbe auf dem Foto, gender = nur für Damen bzw. Herren,
 * aspect = Höhe / Breite
 */
/* eslint-disable @typescript-eslint/no-require-imports */
export const PACKSHOTS: Record<string, Packshot> = {
${rows.join('\n')}
};
`,
);
console.log(`\n${rows.length} Bilder → ${outDir}, src/data/packshots.ts`);

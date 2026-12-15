#!/usr/bin/env node
/**
 * Baut aus den ausgesuchten Shop-Fotos die freigestellten Bilder für die Outfit-Ansicht.
 *
 *   node scripts/packshots/build.mjs <Foto-Ordner von browse.mjs>
 *
 * Liest scripts/packshots/choices.json:
 *   { "<slug von Marke+Modell>": { "gender"?: "women"|"men", "shots": [["03", "navy"], ...] }, ... }
 * (Foto-Nummer + Farbe; nur flach ausgelegte Fotos, Vorderseite, ohne Model – von Hand ausgesucht.
 *  Schuhe einzeln von der Seite. gender nur, wenn es ein reines Damen- bzw. Herrenteil ist.)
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
for (const [slug, { gender, shots }] of Object.entries(choices).sort()) {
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

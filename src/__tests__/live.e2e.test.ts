/**
 * Test gegen den echten Server (läuft nur, wenn LIVE_URL gesetzt ist), genau wie die App:
 *   LIVE_URL=https://outfitbuilder.expo.app OUT=/pfad/ergebnis.json npx jest live.e2e
 * Schreibt die Outfits (Teile, Fotos, Schuh-Auswahl) als JSON nach OUT.
 * Stil-Test mit Referenzfotos: LIVE_PHOTOS=/pfad/a.jpg,/pfad/b.jpg (bis 3), LIVE_GENDER=women|men,
 * LIVE_MESSAGE (optional, sonst leer → nur die Fotos bestimmen den Stil).
 * @jest-environment node
 */
import { readFileSync, writeFileSync } from 'fs';

import { askStylist } from '@/services/ai';
import { apiConfig } from '@/services/api';
import { liveDailyOutfit } from '@/services/daily';
import { photoCheckStats } from '@/services/products/remote';
import { defaultRequest } from '@/services/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
// Freistellen braucht die Bild-Bibliothek des Handys: hier klappt es immer
jest.mock('@/utils/keyedImage', () => ({ keyedImageUri: async () => 'data:image/png;base64,AA', isUncuttable: () => false, isCropped: () => false }));

const LIVE = process.env.LIVE_URL;

// US-$ pro 1 Mio. Bausteine (Gemini, bezahlter Tarif, Stand 16.12.2026; 3.8-flash ab 1.1.2027 doppelt)
const PRICE: Record<string, { in: number; out: number }> = {
  'gemini-3.8-flash': { in: 0.75, out: 3.75 },
  'gemini-3.6-flash': { in: 0.75, out: 3.75 },
  'gemini-3-flash-preview': { in: 0.5, out: 3 },
  'gemini-3.5-flash-lite': { in: 0.25, out: 1.5 },
  'gemini-3.1-flash-lite': { in: 0.25, out: 1.5 },
};
/** Kosten in US-Cent aus den gemessenen Bausteinen */
function cents(...all: (Record<string, { in: number; out: number }> | undefined)[]): number {
  let usd = 0;
  all.forEach((tokens) =>
    Object.entries(tokens ?? {}).forEach(([model, t]) => {
      const p = PRICE[model] ?? { in: 0.75, out: 3.75 };
      usd += (t.in * p.in + t.out * p.out) / 1e6;
    }),
  );
  return Math.round(usd * 1000) / 10;
}
const PHOTOS = (process.env.LIVE_PHOTOS ?? '').split(',').filter(Boolean).slice(0, 3);
const GENDER = process.env.LIVE_GENDER === 'women' ? 'women' : 'men';

(LIVE ? it : it.skip)(
  'echter Server: 3 Outfits, Schuhe nur mit Paar-Foto',
  async () => {
    apiConfig.base = LIVE!.replace(/\/$/, '');
    // jest-expo ersetzt fetch durch eine Attrappe → für den echten Server das normale Node-fetch nehmen
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    global.fetch = require('node-fetch') as typeof fetch;
    const started = Date.now();
    const images = PHOTOS.map((path) => ({
      base64: readFileSync(path).toString('base64'),
      mimeType: /\.png$/i.test(path) ? 'image/png' : /\.webp$/i.test(path) ? 'image/webp' : 'image/jpeg',
    }));
    const res = await askStylist({
      locale: 'de',
      request: { ...defaultRequest(), gender: GENDER, styles: images.length ? [] : ['oldmoney'], maxBudget: 400 },
      message: process.env.LIVE_MESSAGE ?? (images.length ? '' : 'Old Money Outfit in hellblau'),
      ...(images.length ? { images } : {}),
    });
    const summary = {
      seconds: Math.round((Date.now() - started) / 1000),
      photos: PHOTOS,
      photoCheck: photoCheckStats,
      // gemessen: Planen (+ Stil-Recherche) und Foto-Prüfungen; Google-Suchen sind bis 5.000/Monat gratis
      cost: {
        planCents: cents(res.usage?.tokens),
        photoCheckCents: cents(photoCheckStats.tokens),
        totalCents: cents(res.usage?.tokens, photoCheckStats.tokens),
        googleSearches: res.usage?.searches ?? 0,
        channel3Searches: photoCheckStats.searches,
      },
      gender: GENDER,
      mode: res.mode,
      products: res.products,
      notice: res.notice ?? null,
      aiError: res.aiError ?? null,
      reply: res.reply,
      outfits: res.outfits.map((o) => ({
        title: o.title,
        total: o.budget?.total,
        items: o.items.map((p) => ({
          slot: p.slot,
          type: p.type,
          name: p.name.de,
          price: p.price,
          photoOk: !!p.photoOk,
          imageUrl: p.imageUrl,
          url: p.url,
        })),
        shoeOptions: o.options?.shoes?.length ?? 0,
        shoeOptionsChecked: o.options?.shoes?.filter((p) => p.photoOk).length ?? 0,
      })),
    };
    if (process.env.OUT) {
      writeFileSync(process.env.OUT, JSON.stringify(summary, null, 2));
      // erste Schuhe der Auswahl, fertig als Body für POST /api/photo-check (mit debug)
      const shoes = res.outfits[0]?.options?.shoes?.slice(0, 4) ?? [];
      writeFileSync(process.env.OUT.replace(/\.json$/, '-shoes-body.json'), JSON.stringify({ debug: true, products: shoes }));
    }
    console.log(
      JSON.stringify(
        {
          ...summary,
          outfits: summary.outfits.map((o) => ({
            ...o,
            items: o.items.map((i) => `${i.slot}: ${i.name} ${i.price}€ ok=${i.photoOk}`),
          })),
        },
        null,
        2,
      ),
    );
    expect(res.products).toBe('channel3');
    expect(res.notice ?? '').not.toMatch(/Server nicht erreichbar/);
    expect(res.outfits.length).toBe(3);
  },
  240_000,
);

(LIVE ? it : it.skip)(
  'echter Server: Outfit des Tages mit Paar-Schuhen',
  async () => {
    apiConfig.base = LIVE!.replace(/\/$/, '');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    global.fetch = require('node-fetch') as typeof fetch;
    const o = await liveDailyOutfit({ ...defaultRequest(), gender: 'men' }, 'de', new Date().toISOString().slice(0, 10));
    const summary = o && {
      title: o.title,
      items: o.items.map((p) => ({ slot: p.slot, name: p.name.de, price: p.price, photoOk: !!p.photoOk, imageUrl: p.imageUrl })),
    };
    if (process.env.OUT) writeFileSync(process.env.OUT.replace(/\.json$/, '-daily.json'), JSON.stringify(summary, null, 2));
    console.log(JSON.stringify(summary, null, 2));
    expect(o?.items.some((p) => p.slot === 'shoes' && p.photoOk)).toBe(true);
  },
  240_000,
);

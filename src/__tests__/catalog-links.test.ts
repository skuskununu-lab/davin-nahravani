/**
 * Jedes Demo-Teil ist ein echtes Modell einer echten Marke, und der Link führt
 * direkt zur Produktseite (oder springt per Google "Auf gut Glück" zum ersten Treffer).
 * Schreibt außerdem docs/link-check/links.json für scripts/catalog/resolve-links.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';

import { CATALOG, productKey, productSearch } from '@/data/catalog';
import { PRODUCT_URLS } from '@/data/productUrls';

describe('Produkt-Links', () => {
  it('jeder Link ist eine Produktseite oder springt per "Auf gut Glück" zum ersten Treffer', () => {
    CATALOG.forEach((p) => {
      if (PRODUCT_URLS[productKey(p.brand, p.name.de, p.gender)]) return;
      expect(p.url).toMatch(/^https:\/\/www\.google\.com\/search\?btnI=1&q=site%3A/);
      expect(decodeURIComponent(p.url)).toContain(p.brand);
      expect(decodeURIComponent(p.url)).toContain(p.name.de);
    });
  });

  it('Liste für die Link-Prüfung schreiben', () => {
    const seen = new Map<string, { key: string; query: string; url: string }>();
    CATALOG.forEach((p) => {
      const key = productKey(p.brand, p.name.de, p.gender);
      seen.set(key, { key, query: productSearch(p.brand, p.name.de, p.shop, p.gender), url: p.url });
    });
    const file = path.join(__dirname, '..', '..', 'docs', 'link-check', 'links.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify([...seen.values()], null, 1) + '\n');
    expect(seen.size).toBeGreaterThan(50);
  });
});

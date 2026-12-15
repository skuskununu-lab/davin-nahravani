/**
 * Jedes Demo-Teil ist ein echtes Modell einer echten Marke, und der Link
 * springt direkt zum ersten Treffer auf der Seite der Marke (keine Google-Liste).
 * Schreibt außerdem docs/link-check/links.json für scripts/catalog/check-links.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';

import { CATALOG } from '@/data/catalog';

describe('Produkt-Links', () => {
  it('kein Teil hat eine erfundene Marke oder einen Google-Link', () => {
    CATALOG.forEach((p) => {
      expect(p.url).toMatch(/^https:\/\/duckduckgo\.com\/\?q=%5C%20site%3A/);
      expect(p.url).not.toMatch(/google/);
      expect(decodeURIComponent(p.url)).toContain(p.brand);
      expect(decodeURIComponent(p.url)).toContain(p.name.de);
    });
  });

  it('Liste für die Link-Prüfung schreiben', () => {
    const seen = new Map<string, { brand: string; model: string; gender: string; url: string }>();
    CATALOG.forEach((p) => seen.set(p.url, { brand: p.brand, model: p.name.de, gender: p.gender, url: p.url }));
    const file = path.join(__dirname, '..', '..', 'docs', 'link-check', 'links.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify([...seen.values()], null, 1) + '\n');
    expect(seen.size).toBeGreaterThan(50);
  });
});

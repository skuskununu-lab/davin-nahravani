/**
 * Jedes Demo-Teil ist ein echtes Modell einer echten Marke. Der Link ist eine
 * normale Google-Suche nach Marke + Artikelname (ohne "site:" o. Ä.).
 * Schreibt docs/link-check/links.json, damit man die Suchen von Hand prüfen kann.
 */
import fs from 'node:fs';
import path from 'node:path';

import { CATALOG, productQuery } from '@/data/catalog';

describe('Produkt-Links', () => {
  it('jeder Link sucht bei Google genau nach Marke + Artikelname', () => {
    CATALOG.forEach((p) => {
      expect(p.url).toBe(`https://www.google.com/search?q=${encodeURIComponent(`${p.brand} ${p.name.de}`)}`);
      expect(p.url).not.toContain('site%3A');
    });
  });

  it('Liste für die Link-Prüfung schreiben', () => {
    const queries = [...new Set(CATALOG.map((p) => productQuery(p.brand, p.name.de)))].sort();
    const file = path.join(__dirname, '..', '..', 'docs', 'link-check', 'links.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(queries, null, 1) + '\n');
    expect(queries.length).toBeGreaterThan(50);
  });
});

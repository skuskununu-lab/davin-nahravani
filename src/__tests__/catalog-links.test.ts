/**
 * Jedes Demo-Teil ist ein echtes Modell einer echten Marke, und "Zum Shop"
 * führt direkt auf die Produktseite (keine Suche).
 * Schreibt docs/link-check/links.json für scripts/catalog/check-links.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';

import { CATALOG } from '@/data/catalog';

describe('Produkt-Links', () => {
  it('jeder Link führt direkt in einen Shop, nicht zu einer Suche', () => {
    CATALOG.forEach((p) => {
      expect(p.url).toMatch(/^https:\/\//);
      expect(p.url).not.toContain('google.');
    });
  });

  it('Liste für die Link-Prüfung schreiben', () => {
    const links = new Map<string, string>();
    CATALOG.forEach((p) => links.set(`${p.brand} ${p.name.de}`, p.url));
    const list = [...links].sort().map(([name, url]) => ({ name, url }));
    const file = path.join(__dirname, '..', '..', 'docs', 'link-check', 'links.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(list, null, 1) + '\n');
    expect(list.length).toBeGreaterThan(50);
  });
});

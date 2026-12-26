#!/usr/bin/env node
/**
 * Schreibt src/data/livePrices.ts aus den Ergebnissen von browse.mjs (report.json).
 * So zeigt die App den echten Preis aus dem Shop – bei Angeboten den Angebotspreis
 * und durchgestrichen den alten Preis.
 *
 *   node scripts/catalog/prices.mjs ~/shop-prices/report.json [weitere report.json …]
 */
import fs from 'node:fs';

const files = process.argv.slice(2);
if (!files.length) {
  console.error('Bitte mindestens eine report.json angeben.');
  process.exit(1);
}
const prices = {};
for (const file of files) {
  for (const e of Object.values(JSON.parse(fs.readFileSync(file, 'utf8')))) {
    if (!e.ok || !e.price || (e.currency && e.currency !== 'EUR')) continue;
    const name = e.name.replace(/ #\d+$/, '');
    const entry = { price: Math.round(e.price * 100) / 100, checked: e.checked ?? '' };
    if (e.was && e.was > e.price) entry.was = Math.round(e.was * 100) / 100;
    prices[`${name}|${e.url}`] = entry;
  }
}
const rows = Object.entries(prices)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([key, v]) => `  ${JSON.stringify(key)}: ${JSON.stringify(v).replace(/"(\w+)":/g, '$1: ')},`);
fs.writeFileSync(
  'src/data/livePrices.ts',
  `/**
 * Echte Preise aus den Shops (geprüft mit scripts/catalog/browse.mjs, erzeugt mit scripts/catalog/prices.mjs).
 * Schlüssel = "Marke Modell|Link". was = alter Preis, wenn der Shop das Teil reduziert hat.
 * Nicht von Hand ändern.
 */
export interface LivePrice {
  price: number;
  was?: number;
  checked: string;
}

export const LIVE_PRICES: Record<string, LivePrice> = {
${rows.join('\n')}
};
`,
);
console.log(`${rows.length} Preise → src/data/livePrices.ts`);

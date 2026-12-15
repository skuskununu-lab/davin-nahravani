/**
 * Geprüfte direkte Produktseiten (Schlüssel: "Marke|Modell|women/men/unisex").
 * Erzeugt auf dem Mac: node scripts/catalog/resolve-links.mjs → docs/link-check/resolved.json
 * Fehlt ein Eintrag, nimmt die App die Google-Suche "Auf gut Glück".
 */
export const PRODUCT_URLS: Record<string, string> = {};

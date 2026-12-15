/**
 * Freigestellte Produktfotos der verlinkten Artikel (flach ausgelegt, von der Shopseite).
 * Nur für den Prototyp – vor dem App-Store-Start durch Bilder aus Partnerprogrammen ersetzen.
 * Erzeugt mit scripts/packshots/build.mjs – nicht von Hand ändern.
 * Schlüssel = Marke + Modell als slug, aspect = Höhe / Breite, color = Farbe auf dem Foto
 */
export const PACKSHOTS: Record<string, { source: number; aspect: number; color: string }> = {};

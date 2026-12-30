/**
 * Stil-Recherche merken: „Neu mischen“ und weitere Anfragen mit denselben Fotos und Worten brauchen die
 * Recherche (Fotos lesen + Google-Suche, ca. 5–10 s) nicht noch einmal. Gilt nur für denselben Tag
 * (Trends ändern sich). Davin 23:45: schneller, Qualität gleich.
 */
export interface StyleResearch {
  key: string;
  text: string;
}

/** Fingerabdruck aus Geschlecht, Worten, Fotos und Datum */
export async function researchKey(
  gender: string,
  message: string,
  images: { base64?: string }[],
  day = new Date().toISOString().slice(0, 10),
): Promise<string> {
  const data = new TextEncoder().encode([day, gender, message, ...images.map((i) => i.base64 ?? '')].join('\u0000'));
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Recherche vom Handy wiederverwenden, wenn sie zu genau diesen Fotos/Worten gehört, sonst neu recherchieren */
export async function cachedResearch(
  known: StyleResearch | StyleResearch[] | undefined,
  key: string,
  run: () => Promise<string>,
): Promise<StyleResearch | null> {
  const text = knownNote(known, key) || (await run());
  return text ? { key, text } : null;
}

/** Fingerabdruck nur aus den Fotos: was darauf zu sehen ist, ändert sich nie (Worte und Tag zählen nicht) */
export const photosKey = (images: { base64?: string }[]): Promise<string> => researchKey('', 'photos', images, '');

/** Notiz vom Handy zu genau diesem Schlüssel */
export const knownNote = (known: StyleResearch | StyleResearch[] | undefined, key: string): string =>
  [known ?? []].flat().find((k) => k.key === key)?.text ?? '';

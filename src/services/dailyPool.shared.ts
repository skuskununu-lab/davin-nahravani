/**
 * Gemeinsamer Vorrat für „Outfit des Tages“ (Davin 20.12.): Ein Outfit, das ein Handy für
 * Damen/Herren + Wetter gebaut hat, können andere Handys am selben Tag mitbenutzen → weniger
 * Produktsuchen und Foto-Prüfungen (Kosten). Nur Shop-Teile, nichts Persönliches.
 * Diese Datei läuft auf dem Handy und auf dem Server (nur types.ts als Abhängigkeit).
 */
import { defaultRequest, type Outfit, type Product } from '@/services/types';

export const POOL_MAX = 30;
export const POOL_TTL_DAYS = 10;
export const POOL_MAX_BYTES = 40_000;
const BUCKET = /^(cold|cool|mild|warm|x)(-wet)?$/;

export const poolKey = (gender: string, bucket: string) => `dailypool:${gender}:${bucket}`;

export function validPoolKey(gender: unknown, bucket: unknown): boolean {
  return (gender === 'women' || gender === 'men') && typeof bucket === 'string' && BUCKET.test(bucket);
}

const https = (u: unknown) => typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/.test(u) && u.length < 2000;

/**
 * Nur teilen, was niemandem gehört: echte Shop-Teile mit https-Bild und -Link, keine eigenen Fotos,
 * keine Wunsch-Notizen. Aus der Anfrage bleiben nur Für wen, Stil, Anlass und Wetter.
 */
export function shareableOutfit(o: Outfit): Outfit | null {
  if (!o?.items?.length || o.items.length > 8) return null;
  const items: Product[] = [];
  for (const p of o.items) {
    if (p.source !== 'channel3' && p.source !== 'affiliate') return null;
    if (!https(p.url) || (p.imageUrl !== undefined && !https(p.imageUrl))) return null;
    items.push(p);
  }
  const r = o.request;
  const shared: Outfit = {
    id: String(o.id).slice(0, 80),
    title: String(o.title ?? '').slice(0, 120),
    description: String(o.description ?? '').slice(0, 400),
    items,
    createdAt: Number(o.createdAt) || 0,
    generatedBy: o.generatedBy,
    request: {
      ...defaultRequest(),
      gender: r.gender,
      styles: (r.styles ?? []).slice(0, 3),
      occasion: r.occasion ?? null,
      temperature: r.temperature ?? null,
      rain: !!r.rain,
      maxBudget: r.maxBudget ?? null,
    },
  };
  return JSON.stringify(shared).length <= POOL_MAX_BYTES ? shared : null;
}

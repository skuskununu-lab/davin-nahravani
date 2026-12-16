/**
 * „Outfit des Tages“ auf der Startseite: aus der Live-Suche (echte Teile, flach, Schuhe nur als geprüftes Paar).
 * Wird einmal pro Tag gebaut und auf dem Handy gespeichert – kostet nur wenige Suchen.
 */
import { trendPlan } from '@/services/ai/plan';
import { fulfillPlans } from '@/services/products/fulfill';
import { remoteProvider } from '@/services/products/remote';
import type { Locale, Outfit, OutfitRequest } from '@/services/types';
import { loadJson, saveJson } from '@/state/storage';

// v3: Schuhe nur von vorne (Regel 6j) – ältere gespeicherte Outfits des Tages nicht mehr zeigen
const key = (day: string, gender: string) => `ob.daily.v3.${day}.${gender}`;

export async function liveDailyOutfit(request: OutfitRequest, locale: Locale, day: string): Promise<Outfit | null> {
  const cached = await loadJson<Outfit | null>(key(day, request.gender), null);
  if (cached) return cached;
  const seed = Number(day.replace(/-/g, '')) + (request.gender === 'men' ? 7 : 0);
  try {
    const plans = trendPlan(request, { locale, seed, count: 1 }).slice(0, 1);
    const [outfit] = await fulfillPlans(plans, {
      request,
      provider: remoteProvider(),
      locale,
      generatedBy: 'demo',
      usePlanText: true,
      extraShoes: false,
    });
    // nur mit echtem Paar-Foto bei den Schuhen (Regeln 6e, 6i)
    if (!outfit || !outfit.items.some((p) => p.slot === 'shoes' && p.photoOk)) return null;
    await saveJson(key(day, request.gender), outfit);
    return outfit;
  } catch {
    return null;
  }
}

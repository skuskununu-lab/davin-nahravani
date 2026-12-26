/**
 * Alle Produktquellen an einer Stelle – NUR auf dem Server. Die erste mit Treffern gewinnt, die nächste ist die Reserve.
 * Neue Quelle (z. B. Rakuten, eBay): einen Eintrag mit eigenem Anfang der Teile-Nummern anhängen, sonst ändert sich nichts.
 */
import { hasPhotoCheck, pickPhotos } from '@/services/ai/photoCheck.server';

import { channel3Config, channel3FromEnv, FRESH_ID, refreshProducts, type FreshState } from './channel3.server';
import { refreshShopify, SHOPIFY_ID, shopifyConfig, shopifyProvider } from './shopify.server';
import { strictPhoto, type ProductProvider } from './types';

interface Source {
  /** null = kein Schlüssel eingetragen */
  provider(): ProductProvider | null;
  /** Nummern der Teile dieser Quelle */
  ids: RegExp;
  /** Preis, Bestand und Größen kostenlos nachsehen; null = kein Schlüssel eingetragen */
  refresh(ids: string[]): Promise<FreshState[]> | null;
}

const SOURCES: Record<string, Source> = {
  shopify: {
    provider: () => {
      const config = shopifyConfig();
      return config && shopifyProvider(config);
    },
    ids: SHOPIFY_ID,
    refresh: (ids) => {
      const config = shopifyConfig();
      return config && refreshShopify(ids, config);
    },
  },
  channel3: {
    provider: channel3FromEnv,
    ids: FRESH_ID,
    refresh: (ids) => {
      const config = channel3Config();
      return config && refreshProducts(ids, config);
    },
  },
};

/** eingerichtete Quellen, beste zuerst */
export const activeSources = (): string[] => Object.keys(SOURCES).filter((name) => SOURCES[name].provider());

export function liveProducts(): ProductProvider | null {
  const providers = Object.values(SOURCES).flatMap((s) => s.provider() ?? []);
  if (!providers.length) return null;
  return {
    id: 'channel3',
    async search(query) {
      let problem: unknown;
      let answered = false;
      for (const provider of providers) {
        try {
          const found = await provider.search(query);
          if (found.length) return found;
          answered = true;
        } catch (error) {
          console.warn('[products] source failed:', error);
          problem ??= error;
        }
      }
      if (!answered) throw problem;
      return [];
    },
    // Mit Gemini-Schlüssel: Shop-Fotos prüfen (nur das Teil, ausgelegt, Schuhe als Paar)
    ...(hasPhotoCheck()
      ? {
          pickPhotos: async (products) => {
            const found = await pickPhotos(products);
            return found && new Map([...found].map(([id, url]) => [id, strictPhoto(url)]));
          },
        }
      : {}),
  };
}

export const knownId = (id: unknown): id is string =>
  typeof id === 'string' && Object.values(SOURCES).some((s) => s.ids.test(id));

/** aktueller Stand, Reihenfolge wie gefragt; Quelle nicht eingerichtet → „unknown“ (die App ändert dann nichts) */
export async function refreshLive(ids: string[]): Promise<FreshState[]> {
  const found = await Promise.all(
    Object.values(SOURCES).map((s) => {
      const mine = ids.filter((id) => s.ids.test(id));
      return mine.length ? s.refresh(mine) : null;
    }),
  );
  const states = new Map(found.flatMap((list) => list ?? []).map((f) => [f.id, f]));
  return ids.map((id) => states.get(id) ?? { id, status: 'unknown' });
}

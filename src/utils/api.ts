/**
 * Volle Adresse für Server-Routen (z. B. Bilder von /api/cutout).
 * `fetch('/api/…')` klappt in der App auch so, aber Bilder brauchen die volle Adresse.
 *  - Web: gleiche Seite → relativer Pfad reicht
 *  - Handy (Entwicklung): Adresse des Mac, von dem die App geladen wurde
 *  - Später (eigene App-Version): EXPO_PUBLIC_API_URL in .env setzen
 */
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { canCutout } from '@/data/photos';
import type { Product, WardrobeItem } from '@/services/types';

export function apiUrl(path: string): string {
  const env = process.env.EXPO_PUBLIC_API_URL;
  if (env) return env.replace(/\/$/, '') + path;
  if (Platform.OS === 'web') return path;
  const host = Constants.expoConfig?.hostUri;
  if (!host) return path;
  const secure = /\.exp\.direct|ngrok|\.dev$/.test(host.split(':')[0]);
  return `${secure ? 'https' : 'http'}://${host}${path}`;
}

/**
 * Freigestelltes Bild eines Teils (transparenter Hintergrund) für die Outfit-Übersicht.
 *  - Shop-Fotos von Channel3 sind schon freigestellt → direkt
 *  - Demo-Fotos (Unsplash) schneidet der Server aus → /api/cutout
 *  - Eigene Teile: das Bild, das beim Hinzufügen freigestellt wurde (wardrobe-add.tsx)
 *  - sonst → null, dann zeigt die App das normale Foto
 */
export function cutoutUri(product: Product): string | null {
  const url = product.imageUrl;
  if (!url) return null;
  if (product.source === 'own') return (product as WardrobeItem).cutout ?? null;
  if (product.source === 'channel3' || product.source === 'affiliate') return url;
  if (url.startsWith('https://images.unsplash.com/') && canCutout(url))
    return apiUrl(`/api/cutout?src=${encodeURIComponent(url)}`);
  return null;
}

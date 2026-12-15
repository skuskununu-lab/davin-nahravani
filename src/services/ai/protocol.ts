/**
 * Was App und Server (API-Route /api/stylist) austauschen.
 */
import type { Locale, Outfit, OutfitRequest, TasteProfile } from '@/services/types';

export interface StylistRequestBody {
  locale: Locale;
  request: OutfitRequest;
  /** neue Chat-Nachricht (leer = einfach Outfits zur Anfrage bauen) */
  message?: string;
  /** bisheriger Chatverlauf, nur Text */
  history?: { role: 'user' | 'assistant'; text: string }[];
  /** bis zu 3 Referenzfotos als Base64 */
  images?: { base64: string; mimeType: string }[];
  taste?: TasteProfile;
  seed?: number;
}

export interface StylistResponseBody {
  mode: 'claude' | 'demo';
  reply: string;
  request: OutfitRequest;
  outfits: Outfit[];
  /** z. B. wenn die KI nicht erreichbar war und die Demo-KI eingesprungen ist */
  notice?: string;
}

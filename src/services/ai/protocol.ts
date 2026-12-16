/**
 * Was App und Server (API-Route /api/stylist) austauschen.
 */
import type { Fit, Locale, Outfit, OutfitRequest, Product, TasteProfile } from '@/services/types';

/** Ein eigenes Teil, wie es an den Server geht (Foto als kleines JPEG in Base64). */
export type OwnItemPayload = Omit<Product, 'imageUrl'> & {
  fit?: Fit;
  note?: string;
  imageBase64?: string;
};

export interface StylistRequestBody {
  locale: Locale;
  request: OutfitRequest;
  /** neue Chat-Nachricht (leer = einfach Outfits zur Anfrage bauen) */
  message?: string;
  /** bisheriger Chatverlauf, nur Text */
  history?: { role: 'user' | 'assistant'; text: string }[];
  /** bis zu 3 Referenzfotos als Base64 */
  images?: { base64: string; mimeType: string }[];
  /** eigene Teile, die in die Outfits sollen */
  ownItems?: OwnItemPayload[];
  /** erst Rückfragen stellen statt sofort Outfits zu bauen (z. B. beim eigenen Teil) */
  askFirst?: boolean;
  taste?: TasteProfile;
  seed?: number;
}

export interface StylistResponseBody {
  mode: 'claude' | 'gemini' | 'demo';
  /** woher die Produkte kommen */
  products?: 'channel3' | 'demo';
  reply: string;
  request: OutfitRequest;
  outfits: Outfit[];
  /** Antwort-Vorschläge zum Antippen (z. B. bei Rückfragen) */
  suggestions?: string[];
  /** z. B. wenn die KI nicht erreichbar war und die Demo-KI eingesprungen ist */
  notice?: string;
  /** nur zur Fehlersuche: warum die echte KI nicht geantwortet hat (wird in der App nicht angezeigt) */
  aiError?: string;
  /** nur zur Fehlersuche: warum die Foto-Prüfung nicht lief */
  photoError?: string;
  /** nur zur Fehlersuche: Produktsuchen, die nicht geklappt haben */
  searchErrors?: string[];
  /** nur zur Fehlersuche: warum die Produktsuche ausgefallen ist */
  productError?: string;
  /** nur zur Fehlersuche: Abrufe nach draußen in dieser Anfrage (EAS-Grenze ca. 50) */
  subrequests?: number;
}

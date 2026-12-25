/**
 * Was App und Server (API-Route /api/stylist) austauschen.
 */
import type { SeenLook } from '@/data/styleReading';
import type { QuotaState } from '@/services/limits';
import type { Fit, Locale, Outfit, OutfitRequest, Product, TasteProfile } from '@/services/types';

import type { OutfitPlan } from './plan';
import type { StyleResearch } from './research';

/** Ein eigenes Teil, wie es an den Server geht (Foto als kleines JPEG in Base64). */
export type OwnItemPayload = Omit<Product, 'imageUrl'> & {
  fit?: Fit;
  note?: string;
  imageBase64?: string;
};

export interface AiUsage {
  tokens: Record<string, { in: number; out: number }>;
  searches: number;
}

export interface StylistRequestBody {
  locale: Locale;
  request: OutfitRequest;
  /** neue Chat-Nachricht (leer = einfach Outfits zur Anfrage bauen) */
  message?: string;
  /** bisheriger Chatverlauf, nur Text */
  history?: { role: 'user' | 'assistant'; text: string }[];
  /** Referenzfotos als Base64 (höchstens MAX_REF_PHOTOS) */
  images?: { base64: string; mimeType: string }[];
  /** eigene Teile, die in die Outfits sollen */
  ownItems?: OwnItemPayload[];
  /** Schalter „Meinen Kleiderschrank einbeziehen“: Teile, aus denen die KI wählen darf (ohne Fotos, s. ownPieces.ts) */
  wardrobe?: OwnItemPayload[];
  /** erst Rückfragen stellen statt sofort Outfits zu bauen (z. B. beim eigenen Teil) */
  askFirst?: boolean;
  taste?: TasteProfile;
  seed?: number;
  /**
   * Der Server plant nur, die App sucht die Teile danach selbst (je Teil eine eigene Server-Anfrage).
   * Grund: EAS Hosting erlaubt pro Server-Anfrage nur 10 Abrufe nach draußen.
   */
  deferProducts?: boolean;
  /** die App kann die Antwort stückweise lesen (siehe PlannedLook); der Server darf trotzdem in einem Stück antworten */
  stream?: boolean;
  /** letzte Stil-Recherchen (benutzt wird nur eine zu genau diesen Fotos/Worten); ältere Apps schicken nur eine */
  research?: StyleResearch | StyleResearch[];
  /** Budget wurde schon mit „Ja“ um bis zu 10 % erhöht → nicht noch einmal fragen */
  budgetRaised?: boolean;
}

/**
 * Zeile der stückweisen Antwort (NDJSON): ein Outfit ist fertig geplant, die KI schreibt noch am nächsten.
 * Die App sucht seine Teile schon. Die letzte Zeile ist immer die ganze, gewohnte Antwort.
 */
export interface PlannedLook {
  look: OutfitPlan;
  request: OutfitRequest;
}

/** Fertige Pläne, deren Teile die App selbst sucht (siehe deferProducts) */
export interface DeferredOutfits {
  plans: OutfitPlan[];
  usePlanText: boolean;
  /** Antwort der echten KI (der Budget-Hinweis kommt danach dazu) */
  replyBase?: string;
  /** Demo-KI: was sie aus der Nachricht verstanden hat (für ihren Antworttext) */
  understood?: string[];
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
  /** nur zur Fehlersuche: Abrufe nach draußen in dieser Anfrage (EAS-Grenze: 10) */
  subrequests?: number;
  /** nur zur Kostenmessung: KI-Bausteine pro Modell und Google-Suchen dieser Anfrage */
  usage?: AiUsage;
  /** Pläne ohne Teile – die App sucht die Teile selbst */
  deferred?: DeferredOutfits;
  /** Stil-Recherche dieser Anfrage (die App schickt sie beim nächsten Mal mit) */
  research?: StyleResearch;
  /** was die KI eben auf den Referenzfotos gelesen hat: die App schickt es bei denselben Fotos wieder mit */
  reading?: StyleResearch;
  /** auf den Referenzfotos erkannte Stile (nur Namen aus der Stil-Sammlung), für ältere Apps */
  seenStyles?: string[];
  /** Stile, Schnitte, Stoffe, Muster und Farben auf den Referenzfotos: die App merkt sie sich im Stil-Profil, nie das Foto */
  seenLook?: SeenLook;
  /** Tageslimit nach dieser Anfrage (Anzeige „noch X übrig“) */
  quota?: QuotaState;
  /** Anfrage lief nicht, weil das Tageslimit erreicht ist */
  limitReached?: boolean;
  /**
   * Kein Outfit passt ins Budget (Davin 21.12.): die App fragt „Darf ich dein Budget um bis zu 10 % erhöhen?“.
   * outfits = schon gefundene Outfits bis höchstens `raised` (nach „Ja“ sofort da, ohne neue Kosten); leer = neu suchen.
   */
  budgetAsk?: BudgetAsk;
}

export interface BudgetAsk {
  max: number;
  raised: number;
  outfits: Outfit[];
}

/**
 * Limit in der App: nur anzeigen und vorher prüfen (spart unnötige Anfragen).
 * Entscheiden tut immer der Server (quota.server.ts), die Zahlen stehen in limits.ts.
 */
import { useSyncExternalStore } from 'react';

import { getApi, postApi } from '@/services/api';
import { quotaMonth, type QuotaKind, type QuotaMap, type QuotaState } from '@/services/limits';

export type { QuotaKind, QuotaMap, QuotaState } from '@/services/limits';

function isState(v: unknown): v is QuotaState {
  const s = v as QuotaState;
  return !!s && (s.kind === 'outfits' || s.kind === 'model') && Number.isFinite(s.limit) && Number.isFinite(s.remaining);
}

/** Stand vom Server holen (null = nicht erreichbar → nichts anzeigen, nichts sperren) */
export async function fetchQuota(): Promise<QuotaMap | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  try {
    const res = await getApi('/api/quota', controller.signal);
    if (!res.ok) return null;
    const data = (await res.json()) as { quota?: Partial<QuotaMap> };
    const q = data.quota;
    return q && isState(q.outfits) && isState(q.model) ? (q as QuotaMap) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Antwort 429 vom Server: war es das Limit? Dann dessen Stand */
export async function quotaFromResponse(res: Response): Promise<QuotaState | null> {
  if (res.status !== 429) return null;
  try {
    const data = (await res.clone().json()) as { error?: { reason?: string }; quota?: unknown };
    return data.error?.reason === 'quota' && isState(data.quota) ? data.quota : null;
  } catch {
    return null;
  }
}

export function readQuota(v: unknown): QuotaState | null {
  return isState(v) ? v : null;
}

/** Limit erreicht? (unbekannt = nicht sperren) */
export const usedUp = (q: QuotaView | null, kind: QuotaKind) => !!q?.[kind] && q[kind]!.remaining <= 0;

/* ---------- gemeinsamer Stand in der App (Startseite, Chat, Am Model und Schrank sehen dasselbe) ---------- */

/** was die App gerade weiß – eine Art kann noch fehlen (z. B. Server beim Start nicht erreichbar) */
export type QuotaView = Partial<QuotaMap>;
type Listener = () => void;
let current: QuotaView | null = null;
let hit: QuotaKind | null = null;
let month = quotaMonth();
const listeners = new Set<Listener>();
/** fester Schnappschuss für React (neues Objekt nur bei Änderung – sonst merkt sich der React Compiler den alten Stand) */
let snap: { quota: QuotaView | null; hit: QuotaKind | null } = { quota: null, hit: null };
const emit = () => {
  snap = { quota: current, hit };
  listeners.forEach((fn) => fn());
};

export function currentQuota(): QuotaView | null {
  // neuer Monat (am 1. um Mitternacht deutscher Zeit): alter Stand gilt nicht mehr
  if (month !== quotaMonth()) {
    month = quotaMonth();
    current = null;
  }
  return current;
}

/** gerade wegen des Limits abgelehnt? → freundliche Meldung zeigen */
export function quotaHit(): QuotaKind | null {
  return hit;
}

export function subscribeQuota(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** neuer Stand (ganz oder für eine Art) */
export function setQuota(update: QuotaMap | QuotaState | null): void {
  if (!update) return;
  month = quotaMonth();
  current = 'kind' in update ? { ...(current ?? {}), [update.kind]: update } : update;
  emit();
}

/** Meldung „aufgebraucht“ zeigen (kind) oder schließen (null) */
export function showQuotaHit(kind: QuotaKind | null): void {
  hit = kind;
  emit();
}

/** Stand vom Server neu holen (Start der App, neuer Monat, Anmelden/Abmelden) */
export async function refreshQuota(): Promise<QuotaMap | null> {
  const q = await fetchQuota();
  if (q) setQuota(q);
  return q;
}

/** Die Runde hat kein einziges Outfit gebracht: der Server schreibt sie wieder gut (höchstens ein paar Mal im Monat) */
export async function giveBackRound(): Promise<void> {
  try {
    const res = await postApi('/api/quota', {});
    if (res.ok) setQuota(readQuota(((await res.json()) as { quota?: unknown }).quota));
  } catch {
    // nicht erreichbar: dann bleibt sie gezählt
  }
}

/** vor einer KI-Anfrage: Limit schon erreicht? Dann Meldung zeigen und gar nicht erst fragen */
export function blockedByQuota(kind: QuotaKind): boolean {
  if (!usedUp(currentQuota(), kind)) return false;
  showQuotaHit(kind);
  return true;
}

/** Server hat wegen des Limits abgelehnt: Stand merken und Meldung zeigen */
export function quotaRefused(state: QuotaState): void {
  setQuota(state);
  showQuotaHit(state.kind);
}

/** React: aktueller Stand, zeichnet bei jeder Änderung neu */
export function useQuota(): { quota: QuotaView | null; hit: QuotaKind | null } {
  return useSyncExternalStore(subscribeQuota, quotaSnapshot, quotaSnapshot);
}

function quotaSnapshot() {
  // neuer Monat: alten Stand nicht mehr zeigen
  if (snap.quota && currentQuota() === null) snap = { quota: null, hit };
  return snap;
}

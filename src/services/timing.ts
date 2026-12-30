/**
 * Zeitmessung pro Schritt einer Outfit-Anfrage (Davin 21.12.: kostenlos, datenschutzfreundlich, ohne Bremse).
 *
 * Jede Outfit-Anfrage bekommt eine zufällige Nummer („r-…“, nicht mit Gerät oder Person verbunden). Die App
 * schickt sie bei jeder Server-Anfrage mit (Kopfzeile x-ob-trace) – so stehen App- und Server-Zeiten einer
 * Anfrage zusammen in den Server-Logs. Gemessen werden nur Dauer, ok/Fehler und ein kurzer Fehlercode,
 * dazu je KI-Schritt Aufrufe, Tokens und die daraus geschätzten Cent (aiCost.ts).
 *
 * Wohin die Werte gehen (alles ohne zusätzliche Anfrage und ohne Upstash):
 * - die letzten 20 Anfragen bleiben auf dem Handy (ob.timings.v1),
 * - die Zusammenfassung reist mit der ohnehin geplanten Statistik-Sendung mit und landet im Server-Log.
 */
import { loadJson, saveJson } from '@/state/storage';

import { centsFor, type AiTokens } from './ai/aiCost';

export type TimingStep = 'research' | 'plan' | 'search' | 'photo-check' | 'nachsuche' | 'assembly' | 'cutout' | 'look1' | 'all';

export interface TimingEntry {
  step: TimingStep | string;
  ms: number;
  ok: boolean;
  /** kurzer technischer Grund (z. B. „timeout“, „HTTP 429“, „abgebrochen“) */
  note?: string;
}

/** n = Aufrufe, in/out = Tokens laut Google, ct = geschätzte US-Cent (null = Preis unbekannt) */
export interface AiUse {
  n: number;
  in: number;
  out: number;
  ct: number | null;
}

export interface Trace {
  id: string;
  started: number;
  /** nach den ersten Suchen: weitere Suchen zählen als „Nachsuche“ */
  phase: 'search' | 'nachsuche';
  steps: TimingEntry[];
  /** KI-Verbrauch je Schritt (Plan, Prüfung Kleidung, Prüfung Schuhe) */
  ai: Record<string, AiUse>;
  /** so viele Outfits kamen heraus (für die Kosten pro Outfit) */
  looks?: number;
  finished: boolean;
  finishedAt?: number;
  aborted?: boolean;
}

const KEY = 'ob.timings.v1';
const KEEP = 20;
/** Freistellungen laufen nach der Anzeige weiter: so lange werden sie noch der Anfrage zugerechnet */
const CUTOUT_WINDOW_MS = 30_000;

let current: Trace | null = null;
let summaries: TraceSummary[] = [];

/** neue Outfit-Anfrage – eine noch laufende gilt dann als abgebrochen */
export function newTrace(): Trace {
  if (current && !current.finished) {
    current.aborted = true;
    finishTrace(current);
  }
  current = {
    id: `r-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
    started: Date.now(),
    phase: 'search',
    steps: [],
    ai: {},
    finished: false,
  };
  return current;
}

/** die zuletzt gestartete Anfrage (für Freistellungen, die erst nach der Anzeige laufen) */
export function currentTrace(): Trace | null {
  return current && Date.now() - current.started < 5 * 60_000 ? current : null;
}

export function addStep(
  trace: Trace | null | undefined,
  step: TimingStep | string,
  ms: number,
  ok: boolean,
  note?: string,
): void {
  if (!trace) return;
  trace.steps.push(note ? { step, ms: Math.round(ms), ok, note } : { step, ms: Math.round(ms), ok });
}

/** KI-Aufrufe einer Server-Antwort zum Schritt dazuzählen */
export function addAi(trace: Trace | null | undefined, step: string, calls: AiTokens[] | undefined): void {
  if (!trace || !Array.isArray(calls) || !calls.length) return;
  const e = (trace.ai[step] ??= { n: 0, in: 0, out: 0, ct: 0 });
  const ct = centsFor(calls);
  e.n += calls.length;
  calls.forEach((c) => {
    e.in += c.in;
    e.out += c.out;
  });
  e.ct = e.ct === null || ct === null ? null : e.ct + ct;
}

/** Zeitpunkt seit Beginn der Anfrage (Look 1 sichtbar, alle sichtbar) */
export function markSince(trace: Trace | null | undefined, step: TimingStep): void {
  if (!trace) return;
  addStep(trace, step, Date.now() - trace.started, true);
}

/** Dauer eines Schritts messen; Fehler werden mitgeschrieben und weitergereicht */
export async function measure<T>(trace: Trace | null | undefined, step: TimingStep | string, run: () => Promise<T>): Promise<T> {
  if (!trace) return run();
  const started = Date.now();
  try {
    const out = await run();
    addStep(trace, step, Date.now() - started, true);
    return out;
  } catch (error) {
    addStep(trace, step, Date.now() - started, false, reasonOf(error));
    throw error;
  }
}

export function reasonOf(error: unknown): string {
  if (error instanceof Error) {
    if (error.name === 'AbortError' || error.name === 'TimeoutError') return 'timeout';
    const http = /HTTP (\d{3})/.exec(error.message);
    if (http) return `HTTP ${http[1]}`;
    const reason = (error as { reason?: string }).reason;
    if (reason) return reason;
    return error.name;
  }
  return 'error';
}

/** Freistellung eines Bildes (läuft im Bild-Baustein, auch noch kurz nach der Anzeige) */
export function noteCutout(ms: number, ok: boolean, step = 'cutout'): void {
  const trace = current;
  if (!trace) return;
  const now = Date.now();
  if (trace.finishedAt ? now - trace.finishedAt > CUTOUT_WINDOW_MS : now - trace.started > 5 * 60_000) return;
  addStep(trace, step, ms, ok, ok ? undefined : 'fehlgeschlagen');
}

/** Look 1 ist mit allen Bildern zu sehen (look1 = seine Teile stehen fest, die Bilder kommen erst danach) */
export function noteShown(): void {
  if (current) addStep(current, 'shown', Date.now() - current.started, true);
}

/** kompakte Zusammenfassung: pro Schritt Anzahl, Summe, längste Dauer, Fehler */
export interface TraceSummary {
  id: string;
  at: string;
  aborted?: boolean;
  look1?: number;
  all?: number;
  steps: Record<string, { n: number; ms: number; max: number; fail: number; notes?: string[] }>;
  /** KI je Schritt und zusammen (`all`), looks = fertige Outfits */
  ai?: Record<string, AiUse>;
  looks?: number;
}

export function summarize(trace: Trace): TraceSummary {
  const steps: TraceSummary['steps'] = {};
  trace.steps.forEach((s) => {
    if (s.step === 'look1' || s.step === 'all') return;
    const e = (steps[s.step] ??= { n: 0, ms: 0, max: 0, fail: 0 });
    e.n += 1;
    e.ms += s.ms;
    e.max = Math.max(e.max, s.ms);
    if (!s.ok) {
      e.fail += 1;
      if (s.note && !(e.notes ??= []).includes(s.note) && e.notes.length < 3) e.notes.push(s.note);
    }
  });
  return {
    id: trace.id,
    at: new Date(trace.started).toISOString().slice(0, 16),
    ...(trace.aborted ? { aborted: true } : {}),
    // nur ein Look (oder Outfit 1 nicht vorab): Look 1 ist zusammen mit allen da
    look1: (trace.steps.find((s) => s.step === 'look1') ?? trace.steps.find((s) => s.step === 'all'))?.ms,
    all: trace.steps.find((s) => s.step === 'all')?.ms,
    steps,
    ...(Object.keys(trace.ai).length ? { ai: aiSum(trace.ai) } : {}),
    ...(trace.looks !== undefined ? { looks: trace.looks } : {}),
  };
}

function aiSum(ai: Record<string, AiUse>): Record<string, AiUse> {
  const round = (ct: number | null) => (ct === null ? null : Math.round(ct * 1000) / 1000);
  const uses = Object.values(ai);
  const sum = (k: 'n' | 'in' | 'out') => uses.reduce((n, u) => n + u[k], 0);
  const ct = uses.some((u) => u.ct === null) ? null : uses.reduce((n, u) => n + (u.ct ?? 0), 0);
  return {
    ...Object.fromEntries(Object.entries(ai).map(([step, u]) => [step, { ...u, ct: round(u.ct) }])),
    all: { n: sum('n'), in: sum('in'), out: sum('out'), ct: round(ct) },
  };
}

/**
 * Anfrage abschließen: Freistellungen laufen noch kurz weiter, darum wird die Zusammenfassung
 * erst nach CUTOUT_WINDOW_MS gespeichert. Bremst nichts (kein Warten).
 */
export function finishTrace(trace: Trace | null | undefined): void {
  if (!trace || trace.finished) return;
  trace.finished = true;
  trace.finishedAt = Date.now();
  if (process.env.NODE_ENV === 'test') {
    keep(trace);
    return;
  }
  open += 1;
  setTimeout(
    () => {
      open -= 1;
      keep(trace);
    },
    trace.aborted ? 0 : CUTOUT_WINDOW_MS,
  );
}

/** Anfragen, deren Zusammenfassung noch aussteht (die Statistik wartet kurz darauf: eine Sendung statt zwei) */
let open = 0;
let onKept: (() => void) | null = null;
export function timingBusy(): boolean {
  return open > 0 || !!(current && !current.finished);
}
export function onTimingKept(listener: () => void): void {
  onKept = listener;
}

function keep(trace: Trace) {
  const summary = summarize(trace);
  summaries = [...summaries, summary].slice(-KEEP);
  pendingForStats.push(summary);
  if (pendingForStats.length > 5) pendingForStats.splice(0, pendingForStats.length - 5);
  if (process.env.NODE_ENV !== 'test') console.log('[timing]', JSON.stringify(summary));
  onKept?.();
  void loadJson<TraceSummary[]>(KEY, [])
    .then((saved) => saveJson(KEY, [...(Array.isArray(saved) ? saved : []), summary].slice(-KEEP)))
    .catch(() => undefined);
}

/** Zusammenfassungen, die mit der nächsten Statistik-Sendung mitreisen (höchstens 5) */
const pendingForStats: TraceSummary[] = [];
export function takeTimingsForStats(): TraceSummary[] {
  return pendingForStats.splice(0, pendingForStats.length);
}

/** letzte Messungen auf diesem Gerät (zur Fehlersuche) */
export function recentTimings(): TraceSummary[] {
  return summaries;
}

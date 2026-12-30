/**
 * Eigene Zähler für JEDE Server-Anfrage (Davin 21.12.: Kostenmessung reparieren).
 *
 * Vorher lagen Tokens, Abruf-Zähler und Fehlertexte in gemeinsamen Variablen. EAS Hosting bearbeitet mehrere
 * Anfragen gleichzeitig in derselben Server-Instanz (die App schickt z. B. 4 Foto-Pakete auf einmal) – jede
 * Anfrage setzte die Zähler der anderen auf 0 zurück. Jetzt bekommt jede Anfrage ihren eigenen Bereich
 * (AsyncLocalStorage, das nutzt EAS Hosting selbst auch): Werte einer Anfrage landen nie bei einer anderen.
 *
 * Gespeichert wird nur Technisches (Modell, Tokens, Dauer, Fehlercode) – keine Personendaten.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

import { deferTask } from 'expo-server';

import { centsFor, type AiTokens } from '@/services/ai/aiCost';
import type { Bill } from '@/services/costs.server';

/** ein einzelner Gemini-Aufruf dieser Anfrage (auch abgebrochene: Google kann sie trotzdem berechnen) */
export interface AiCall extends AiTokens {
  // in und out laut Google (0, wenn keine Antwort kam), out inkl. Nachdenken
  ms: number;
  ok: boolean;
  /** HTTP-Status bei Fehlern, 0 = Zeitlimit/Netz */
  status?: number;
}

/** ein Verarbeitungsschritt mit Dauer (Zeitmessung, Aufgabe 2) */
export interface StepTime {
  step: string;
  ms: number;
  ok: boolean;
  /** kurzer technischer Grund, wenn der Schritt fehlschlug oder abgebrochen wurde */
  note?: string;
}

export interface RequestScope {
  /** zufällige Nummer der Outfit-Anfrage aus der App (Kopfzeile x-ob-trace), verbindet App- und Server-Zeiten */
  trace?: string;
  /** Abrufe nach draußen in DIESER Anfrage (EAS Hosting erlaubt 10) */
  subrequests: number;
  /** Tokens pro Modell (Summe der Aufrufe unten) */
  tokens: Record<string, { in: number; out: number }>;
  /** Google-Suchen der Stil-Recherche */
  searches: number;
  /** Channel3-Suchen (nach dem Gratis-Kontingent bezahlt) */
  channel3: number;
  calls: AiCall[];
  photo: { error: string | null; model?: string; raw?: unknown };
  searchErrors: string[];
  steps: StepTime[];
  /** stückweise Antwort: ist fertig, wenn alles geschrieben ist (erst dann stimmen die Messwerte) */
  open?: Promise<unknown>;
  /** was für diese Anfrage schon in der Notbremse vorgemerkt ist (costs.server.ts) */
  bill?: Bill;
  /** läuft nach der Antwort, wenn alle Messwerte feststehen (Kosten speichern, costs.server.ts) */
  after?: (s: RequestScope) => Promise<unknown>;
}

export function newScope(): RequestScope {
  return { subrequests: 0, tokens: {}, searches: 0, channel3: 0, calls: [], photo: { error: null }, searchErrors: [], steps: [] };
}

const store = new AsyncLocalStorage<RequestScope>();
/** außerhalb einer Server-Anfrage (Tests, Skripte): ein gemeinsamer Ersatz-Bereich wie früher */
let fallback = newScope();

/** Bereich der laufenden Anfrage */
export function scope(): RequestScope {
  return store.getStore() ?? fallback;
}

/** nur außerhalb einer Anfrage nötig (Tests): Ersatz-Bereich leeren. In einer Anfrage: deren Bereich leeren. */
export function resetScope(): void {
  const current = store.getStore();
  if (current) Object.assign(current, newScope());
  else fallback = newScope();
}

/** Kopfzeile mit der Nummer der Outfit-Anfrage (nur Buchstaben/Ziffern, nichts Persönliches) */
export const TRACE_HEADER = 'x-ob-trace';
const TRACE_PATTERN = /^r-[a-z0-9]{6,24}$/;

/**
 * Server-Route in einem eigenen Bereich ausführen: `export const POST = scoped(handlePost)`.
 * Am Ende eine Zeile ins Server-Log (expo.dev → Hosting → Logs), wenn die App eine Anfrage-Nummer mitschickt
 * oder Gemini lief: Weg (ohne ?…), Dauer, Schritte, KI-Aufrufe, Abrufe. Kein Gerät, keine IP, keine Inhalte.
 */
export function scoped<A extends unknown[], R>(handler: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
  return (...args: A) => {
    const s = newScope();
    const request = args[0] instanceof Request ? args[0] : null;
    const trace = request?.headers.get(TRACE_HEADER) ?? '';
    if (TRACE_PATTERN.test(trace)) s.trace = trace;
    const started = Date.now();
    return store.run(s, async () => {
      let status: number | 'error' = 'error';
      try {
        const out = await handler(...args);
        if (out instanceof Response) status = out.status;
        return out;
      } finally {
        const log = () => {
          if (request && (s.trace || s.calls.length)) logTiming(s, request, status, Date.now() - started);
        };
        if (s.open) void s.open.then(log);
        else log();
        const { open, after } = s;
        if (after) afterAnswer(() => store.run(s, async () => (await open, after(s))));
      }
    });
  };
}

/** Arbeit nach der Antwort: die App wartet nicht darauf, der Server hält so lange durch */
function afterAnswer(task: () => Promise<unknown>): void {
  try {
    deferTask(task);
  } catch {
    // außerhalb des Servers (Tests)
    void task();
  }
}

/** Antwort stückweise schicken: jedes send() ist eine Zeile JSON, das Ergebnis von run ist die letzte */
export function streamed(run: (send: (line: unknown) => void) => Promise<unknown>): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      let gone = false;
      const send = (line: unknown) => {
        if (gone) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
        } catch {
          gone = true; // die App hört nicht mehr zu
        }
      };
      scope().open = run(send).then(
        (last) => {
          send(last);
          if (!gone) controller.close();
        },
        (error) => controller.error(error),
      );
    },
  });
  // no-transform: unterwegs nicht zusammenpacken, sonst kommt doch alles auf einmal an
  return new Response(body, { headers: { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store, no-transform' } });
}

function logTiming(s: RequestScope, request: Request, status: number | 'error', ms: number): void {
  let route = '';
  try {
    route = new URL(request.url).pathname;
  } catch {
    route = '?';
  }
  console.log(
    `[timing] ${JSON.stringify({
      trace: s.trace ?? null,
      route,
      status,
      ms,
      steps: s.steps,
      ai: s.calls.map((c) => [c.model, c.in, c.out, c.ms, c.ok ? 'ok' : (c.status ?? 0)]),
      // US-Cent dieser Anfrage ohne Google-Suchen; null = für ein Modell fehlt der Preis (aiCost.ts)
      ct: centsFor(s.calls),
      ...(s.searches ? { google: s.searches } : {}),
      sub: s.subrequests,
    })}`,
  );
}

/** Gemini-Aufruf mitschreiben */
export function recordAiCall(call: AiCall): void {
  const s = scope();
  s.calls.push(call);
  const t = (s.tokens[call.model] ??= { in: 0, out: 0 });
  t.in += call.in;
  t.out += call.out;
}

/** Dauer eines Schritts messen (auch wenn er fehlschlägt); gibt das Ergebnis des Schritts zurück */
export async function timed<T>(step: string, run: () => Promise<T>): Promise<T> {
  const started = Date.now();
  try {
    const out = await run();
    scope().steps.push({ step, ms: Date.now() - started, ok: true });
    return out;
  } catch (error) {
    scope().steps.push({ step, ms: Date.now() - started, ok: false, note: shortReason(error) });
    throw error;
  }
}

/** kurzer, technischer Grund ohne Schlüssel oder Inhalte */
export function shortReason(error: unknown): string {
  const status = (error as { status?: number })?.status;
  if (typeof status === 'number') return `HTTP ${status}`;
  if (error instanceof Error) return error.name === 'TimeoutError' || error.name === 'AbortError' ? 'timeout' : error.name;
  return 'error';
}

/** Messwerte für die Antwort an die App (nur Zahlen, Modellnamen und Fehlercodes) */
export function usageReport(s: RequestScope = scope()) {
  return {
    tokens: s.tokens,
    searches: s.searches,
    calls: s.calls.map((c) => ({ ...c })),
    subrequests: s.subrequests,
    steps: s.steps.map((t) => ({ ...t })),
  };
}

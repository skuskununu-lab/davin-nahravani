/**
 * Kostenlose echte KI: Google Gemini (Free Tier) – läuft NUR auf dem Server.
 * Schlüssel: GEMINI_API_KEY (kostenlos auf aistudio.google.com), nie in der App.
 *
 * Gleicher Ablauf wie bei Claude (claude-stylist.server.ts), gleiche Regeln und gleiches Style-Wissen:
 *  1. Mit Fotos oder Nachricht: Style erkennen und mit Google-Suche nachsehen, was darin gerade angesagt ist
 *     (gemini-3.5-flash-lite; ist die Google-Suche im Gratis-Kontingent nicht erlaubt, nur aus Fotos und Worten).
 *  2. 3 Outfits planen, Antwort als festes JSON (gemini-3.8-flash).
 *  3. Echte Teile suchen und streng prüfen (finishPlan).
 */
import { recordAiCall, scope, timed } from '@/services/requestScope.server';
import { takeSubrequest } from '@/services/subrequests.server';
import { z } from 'zod';

import type { ProductProvider } from '@/services/products/types';
import { normalizeRequest } from '@/services/types';

import {
  buildSystemPrompt,
  buildUserText,
  finishPlan,
  formOnly,
  OutfitsPlan,
  RESEARCH_PROMPT,
  researchWords,
  StylistPlan,
  styleMessage,
  type AnyPlan,
} from './claude-stylist.server';
import type { StylistRequestBody, StylistResponseBody } from './protocol';
import { cachedResearch, researchKey, type StyleResearch } from './research';

const API = 'https://generativelanguage.googleapis.com/v1beta/models';
const PLAN_MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
// gemini-2.5-flash gibt es für neue Nutzer nicht mehr (HTTP 404) → Google empfiehlt gemini-3.5-flash-lite
const FALLBACK_MODEL = process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.5-flash-lite';
const RESEARCH_MODEL = process.env.GEMINI_RESEARCH_MODEL || 'gemini-3.5-flash-lite';

export function hasGeminiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

export class GeminiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

type Part = { text: string } | { inline_data: { mime_type: string; data: string } };

// Zeitlimits, damit die App nie ewig lädt (danach: ohne Recherche weiter bzw. nächster Versuch)
// Davin (16.12. 22:48): Outfits in Sekunden, nie mehrere Minuten → feste Zeitgrenzen für jeden Schritt
const RESEARCH_TIMEOUT_MS = 10_000;
const PLAN_TIMEOUT_MS = 25_000;
/** alle Plan-Versuche zusammen höchstens so lange */
const PLAN_BUDGET_MS = 35_000;

/** Weniger "Nachdenken" = viel schneller. Gemini 2.5 nimmt ein Budget, Gemini 3 eine Stufe. */
export function thinking(model: string, budget25: number): Record<string, unknown> {
  if (model.startsWith('gemini-2.5')) return { thinkingBudget: budget25 };
  return { thinkingLevel: model.includes('lite') ? 'minimal' : 'low' };
}

/**
 * Verbrauch messen statt schätzen (Davin: ~200 Anfragen für 10 $ → ca. 5 ct pro Anfrage).
 * Jeder Gemini-Aufruf wird in den Bereich DIESER Server-Anfrage geschrieben (requestScope.server.ts),
 * auch abgebrochene – gleichzeitige Anfragen vermischen sich nicht mehr.
 */
export function aiUsageNow(): { tokens: Record<string, { in: number; out: number }>; searches: number } {
  const s = scope();
  return { tokens: s.tokens, searches: s.searches };
}
/** nur für Tests und den Anfang einer Anfrage */
export function resetAiUsage(): void {
  const s = scope();
  s.tokens = {};
  s.searches = 0;
  s.calls = [];
}

export async function generate(model: string, body: Record<string, unknown>, timeoutMs = PLAN_TIMEOUT_MS): Promise<string> {
  if (!takeSubrequest('ai')) throw new GeminiError(503, 'subrequest budget used up');
  const started = Date.now();
  let res: Response;
  try {
    res = await fetch(`${API}/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY ?? '' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    // abgebrochen (Zeitlimit) oder Netz weg: Google kann den Aufruf trotzdem berechnen → mitschreiben
    recordAiCall({ model, in: 0, out: 0, ms: Date.now() - started, ok: false, status: 0 });
    throw error;
  }
  if (!res.ok) {
    recordAiCall({ model, in: 0, out: 0, ms: Date.now() - started, ok: false, status: res.status });
    throw new GeminiError(res.status, `Gemini ${model} HTTP ${res.status}: ${(await res.text()).slice(0, 600)}`);
  }
  const data = (await res.json()) as {
    candidates?: {
      content?: { parts?: { text?: string; thought?: boolean }[] };
      finishReason?: string;
      groundingMetadata?: { webSearchQueries?: string[] };
    }[];
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
  };
  const u = data.usageMetadata;
  recordAiCall({
    model,
    in: u?.promptTokenCount ?? 0,
    out: (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0),
    ms: Date.now() - started,
    ok: true,
  });
  scope().searches += data.candidates?.[0]?.groundingMetadata?.webSearchQueries?.length ?? 0;
  const parts = data.candidates?.[0]?.content?.parts ?? [];
  return parts
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text)
    .join('')
    .trim();
}

type PlanShape = typeof StylistPlan | typeof OutfitsPlan;

/** JSON-Schema der Antwort für Gemini (ohne Felder, die Gemini nicht kennt). */
function planSchema(shape: PlanShape): unknown {
  const strip = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(strip);
    if (node && typeof node === 'object') {
      const out: Record<string, unknown> = {};
      Object.entries(node).forEach(([k, v]) => {
        if (k === '$schema' || k === 'additionalProperties') return;
        out[k] = strip(v);
      });
      return out;
    }
    return node;
  };
  return strip(z.toJSONSchema(shape));
}

/** Gemini-Antwort lesen: manchmal mit ```json … ``` drumherum. */
export function parsePlan(text: string, shape: PlanShape = StylistPlan): AnyPlan | null {
  const raw = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try {
    const parsed = shape.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

async function plan(system: string, parts: Part[], shape: PlanShape): Promise<AnyPlan> {
  const base = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts }],
  };
  const started = Date.now();
  const left = () => PLAN_BUDGET_MS - (Date.now() - started);
  const withSchema = (model: string) =>
    generate(
      model,
      {
        ...base,
        generationConfig: {
          responseMimeType: 'application/json',
          responseJsonSchema: planSchema(shape),
          thinkingConfig: thinking(model, 512),
        },
      },
      Math.min(PLAN_TIMEOUT_MS, left()),
    );
  // ohne Schema-Zwang: nur JSON verlangen und selbst prüfen (falls das Modell das Schema nicht annimmt)
  const jsonOnly = (model: string) =>
    generate(
      model,
      {
        ...base,
        contents: [
          {
            role: 'user',
            parts: [...parts, { text: `Answer ONLY with JSON matching this JSON schema:\n${JSON.stringify(planSchema(shape))}` }],
          },
        ],
        generationConfig: { responseMimeType: 'application/json', thinkingConfig: thinking(model, 512) },
      },
      Math.min(PLAN_TIMEOUT_MS, left()),
    );

  const attempts = [
    { model: PLAN_MODEL, run: () => withSchema(PLAN_MODEL) },
    { model: PLAN_MODEL, run: () => jsonOnly(PLAN_MODEL) },
    { model: FALLBACK_MODEL, run: () => withSchema(FALLBACK_MODEL) },
    { model: FALLBACK_MODEL, run: () => jsonOnly(FALLBACK_MODEL) },
  ];
  let lastError: unknown = null;
  const reasons: string[] = [];
  let busyModel: string | null = null;
  for (const attempt of attempts) {
    // Modell überlastet / Kontingent leer / zu langsam → gleich zum anderen Modell (eigenes Kontingent)
    if (attempt.model === busyModel) continue;
    // Zeit fast um: lieber aufhören (die App zeigt dann die Demo-Outfits) als minutenlang warten
    if (left() < 4_000) break;
    try {
      const out = parsePlan(await attempt.run(), shape);
      if (out) return out;
      lastError = new Error('Gemini answer did not match the plan format');
      reasons.push(`${attempt.model}: wrong format`);
    } catch (error) {
      lastError = error;
      reasons.push(`${attempt.model}: ${error instanceof Error ? error.message : String(error)}`);
      // Schlüssel falsch → weitere Versuche bringen nichts
      if (error instanceof GeminiError && (error.status === 401 || error.status === 403)) break;
      // Modell weg / überlastet / Kontingent leer / zu langsam → dieses Modell nicht nochmal
      if (!(error instanceof GeminiError) || [404, 429].includes(error.status) || error.status >= 500) busyModel = attempt.model;
    }
  }
  // alle Gründe mitgeben (zur Fehlersuche), Status des letzten Fehlers bleibt erhalten
  if (lastError instanceof GeminiError) throw new GeminiError(lastError.status, reasons.join(' | '));
  throw new Error(reasons.join(' | '));
}

async function researchStyle(images: Part[], gender: string, message: string): Promise<string> {
  const ask = (withSearch: boolean) =>
    generate(
      RESEARCH_MODEL,
      {
        systemInstruction: { parts: [{ text: RESEARCH_PROMPT }] },
        contents: [{ role: 'user', parts: [...images, { text: `For: ${gender}. User's words: ${message || '–'}` }] }],
        ...(withSearch ? { tools: [{ google_search: {} }] } : {}),
        generationConfig: { thinkingConfig: thinking(RESEARCH_MODEL, 0) },
      },
      RESEARCH_TIMEOUT_MS,
    );
  try {
    return await ask(true);
  } catch (error) {
    // Google-Suche im Gratis-Kontingent nicht erlaubt? Dann den Style nur aus Fotos und Worten lesen.
    if (error instanceof GeminiError && [400, 403, 429].includes(error.status)) return ask(false);
    throw error;
  }
}

export async function geminiStylist(body: StylistRequestBody, provider: ProductProvider): Promise<StylistResponseBody> {
  const locale = body.locale ?? 'de';
  const baseRequest = normalizeRequest(body.request);

  const refs: Part[] = [];
  (body.images ?? []).slice(0, 3).forEach((img, i) => {
    if (!img?.base64) return;
    refs.push({ text: `Reference photo ${i + 1}:` });
    refs.push({ inline_data: { mime_type: img.mimeType || 'image/jpeg', data: img.base64 } });
  });
  const parts: Part[] = [...refs];
  (body.ownItems ?? []).slice(0, 3).forEach((p, i) => {
    if (!p.imageBase64) return;
    parts.push({ text: `Photo of own piece ${i + 1} (${p.id}):` });
    parts.push({ inline_data: { mime_type: 'image/jpeg', data: p.imageBase64 } });
  });

  // Schritt 1: Style verstehen + Trends nachsehen (gleiche Fotos/Worte wie eben: Recherche vom Handy nehmen)
  let research: StyleResearch | null = null;
  const said = styleMessage(body);
  if (refs.length || said) {
    const message = researchWords(said, baseRequest, refs.length > 0);
    const key = await researchKey(baseRequest.gender, message, body.images?.slice(0, 3) ?? []);
    research = await cachedResearch(body.research, key, () =>
      timed('research', () => researchStyle(refs, baseRequest.gender, message)).catch((error) => {
        console.warn('[gemini] style research failed', error);
        return '';
      }),
    );
    if (research) parts.push({ text: `Style research for these photos/wishes (use it):\n${research.text}` });
  }
  parts.push({ text: buildUserText(body, baseRequest) });

  // Schritt 2: planen
  const shape = formOnly(body) ? OutfitsPlan : StylistPlan;
  const out = await timed('plan', () => plan(buildSystemPrompt(locale, provider.id), parts, shape));
  const result = await finishPlan(out, body, baseRequest, provider, 'gemini');
  return research ? { ...result, research } : result;
}

/**
 * Kostenlose echte KI: Google Gemini (Free Tier) – läuft NUR auf dem Server.
 * Schlüssel: GEMINI_API_KEY (kostenlos auf aistudio.google.com), nie in der App.
 *
 * Gleicher Ablauf wie bei Claude (claude-stylist.server.ts), gleiche Regeln und gleiches Style-Wissen:
 *  1. Mit Fotos oder Nachricht: Style erkennen und mit Google-Suche nachsehen, was darin gerade angesagt ist
 *     (gemini-2.5-flash – dort ist die Google-Suche im Free Tier enthalten).
 *  2. 3 Outfits planen, Antwort als festes JSON (gemini-3.8-flash).
 *  3. Echte Teile suchen und streng prüfen (finishPlan).
 */
import { z } from 'zod';

import type { ProductProvider } from '@/services/products/types';
import { normalizeRequest } from '@/services/types';

import {
  buildSystemPrompt,
  buildUserText,
  finishPlan,
  RESEARCH_PROMPT,
  StylistPlan,
  type StylistPlanOutput,
} from './claude-stylist.server';
import type { StylistRequestBody, StylistResponseBody } from './protocol';

const API = 'https://generativelanguage.googleapis.com/v1beta/models';
const PLAN_MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
const FALLBACK_MODEL = 'gemini-2.5-flash';
const RESEARCH_MODEL = process.env.GEMINI_RESEARCH_MODEL || 'gemini-2.5-flash';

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
const RESEARCH_TIMEOUT_MS = 20_000;
const PLAN_TIMEOUT_MS = 45_000;

/** Weniger "Nachdenken" = viel schneller. Gemini 2.5 nimmt ein Budget, Gemini 3 eine Stufe. */
function thinking(model: string, budget25: number): Record<string, unknown> {
  return model.startsWith('gemini-2.5') ? { thinkingBudget: budget25 } : { thinkingLevel: 'low' };
}

export async function generate(model: string, body: Record<string, unknown>, timeoutMs = PLAN_TIMEOUT_MS): Promise<string> {
  const res = await fetch(`${API}/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY ?? '' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new GeminiError(res.status, `Gemini ${model} HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  };
  const parts = data.candidates?.[0]?.content?.parts ?? [];
  return parts
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text)
    .join('')
    .trim();
}

/** JSON-Schema der Antwort für Gemini (ohne Felder, die Gemini nicht kennt). */
function planSchema(): unknown {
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
  return strip(z.toJSONSchema(StylistPlan));
}

/** Gemini-Antwort lesen: manchmal mit ```json … ``` drumherum. */
export function parsePlan(text: string): StylistPlanOutput | null {
  const raw = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try {
    const parsed = StylistPlan.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

async function plan(system: string, parts: Part[]): Promise<StylistPlanOutput> {
  const base = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts }],
  };
  const withSchema = (model: string) =>
    generate(model, {
      ...base,
      generationConfig: {
        responseFormat: { text: { mimeType: 'application/json', schema: planSchema() } },
        thinkingConfig: thinking(model, 512),
      },
    });
  // ohne Schema-Zwang: nur JSON verlangen und selbst prüfen (falls das Modell das Schema nicht annimmt)
  const jsonOnly = (model: string) =>
    generate(model, {
      ...base,
      contents: [
        {
          role: 'user',
          parts: [...parts, { text: `Answer ONLY with JSON matching this JSON schema:\n${JSON.stringify(planSchema())}` }],
        },
      ],
      generationConfig: { responseMimeType: 'application/json', thinkingConfig: thinking(model, 512) },
    });

  const attempts = [
    { model: PLAN_MODEL, run: () => withSchema(PLAN_MODEL) },
    { model: PLAN_MODEL, run: () => jsonOnly(PLAN_MODEL) },
    { model: FALLBACK_MODEL, run: () => jsonOnly(FALLBACK_MODEL) },
  ];
  let lastError: unknown = null;
  let busyModel: string | null = null;
  for (const attempt of attempts) {
    // Modell überlastet / Kontingent leer / zu langsam → gleich zum anderen Modell (eigenes Kontingent)
    if (attempt.model === busyModel) continue;
    try {
      const out = parsePlan(await attempt.run());
      if (out) return out;
      lastError = new Error('Gemini answer did not match the plan format');
    } catch (error) {
      lastError = error;
      // Schlüssel falsch → weitere Versuche bringen nichts
      if (error instanceof GeminiError && (error.status === 401 || error.status === 403)) break;
      if (!(error instanceof GeminiError) || error.status === 429 || error.status >= 500) busyModel = attempt.model;
    }
  }
  throw lastError;
}

async function researchStyle(images: Part[], gender: string, message: string): Promise<string> {
  return generate(
    RESEARCH_MODEL,
    {
      systemInstruction: { parts: [{ text: RESEARCH_PROMPT }] },
      contents: [{ role: 'user', parts: [...images, { text: `For: ${gender}. User's words: ${message || '–'}` }] }],
      tools: [{ google_search: {} }],
      generationConfig: { thinkingConfig: thinking(RESEARCH_MODEL, 0) },
    },
    RESEARCH_TIMEOUT_MS,
  );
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

  // Schritt 1: Style verstehen + Trends nachsehen
  if (refs.length || body.message?.trim()) {
    const brief = await researchStyle(refs, baseRequest.gender, body.message?.trim() ?? '').catch((error) => {
      console.warn('[gemini] style research failed', error);
      return '';
    });
    if (brief) parts.push({ text: `Style research for these photos/wishes (use it):\n${brief}` });
  }
  parts.push({ text: buildUserText(body, baseRequest) });

  // Schritt 2: planen
  const out = await plan(buildSystemPrompt(locale, provider.id), parts);
  return finishPlan(out, body, baseRequest, provider, 'gemini');
}

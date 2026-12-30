/**
 * Foto-Prüfung mit „Gemini Decision 2“ (läuft NUR auf dem Server). Davins Ja vom 23.12.2026 nach dem Vergleich mit
 * 70 Fotos: 1 von 38 schlechten Fotos angenommen (vorher 4), 23 von 24 guten (vorher 24), rund ein Viertel der Kosten.
 * Die KI schreibt keinen Text, sie beantwortet feste Fragen zu EINEM Foto mit Wahrscheinlichkeiten.
 * Fragen und Grenzen sind genau die aus dem Vergleich: nur zusammen mit einem neuen Vergleich ändern.
 * Antwortet sie nicht, prüft das bisherige Modell (photoCheck.server.ts).
 */
import { recordAiCall } from '@/services/requestScope.server';
import { takeSubrequest } from '@/services/subrequests.server';
import type { Product } from '@/services/types';

import { GeminiError } from './gemini-stylist.server';

export const DECISION_MODEL = 'gemini-decision-2';
const API = 'https://generativelanguage.googleapis.com/v1beta/decisions';
/** im Vergleich brauchte kein Foto länger als 6 s */
const TIMEOUT_MS = 8_000;

const yes = (instructions: string, t: string, f: string) => ({
  type: 'noul',
  instructions,
  criteria: { true_description: t, false_description: f },
});
const AUDIENCE = {
  type: 'choice',
  instructions: 'Who is the product in the photo made for, judged from its cut, proportions and size and from the title?',
  criteria: {
    men: "Men's wear.",
    women: "Women's wear. Handbags, shoulder bags with a short strap, hobo bags, clutches and purses count as women.",
    kids: "Children's or baby clothes and shoes.",
    unisex: 'Adults of both genders would wear it, or it is unclear.',
  },
};
const PERSON = yes(
  'Is a person, a body part or a mannequin visible in the photo?',
  'Someone or a mannequin wears or holds the item, or skin, hair, hands or legs are visible, also inside a framed picture.',
  'Only the product itself is visible.',
);
const CLOTHES_QUESTIONS = (b: Product) => ({
  kind: yes(
    `Does the photo show a product of this kind: ${b.type} (${b.slot})?`,
    'The main item is this kind of product.',
    'The main item is something else.',
  ),
  person: PERSON,
  whole: yes(
    'Is the whole item visible inside the photo with some background around it?',
    'Every part of the item is there: nothing runs out of the picture and no part is missing or cut away.',
    'A part is cut off by the photo edge, cut away or missing, or it is a close-up detail.',
  ),
  front: yes(
    'Is the item shown from its front side?',
    'The front of the item faces the camera.',
    'It is the back, a pure side view or a detail.',
  ),
  untidy: yes(
    'Is the item folded, rolled, stacked, crumpled, twisted or casually thrown down?',
    'Folded or stacked clothes, or a wrinkled item lying around.',
    'The item is spread out smooth and neat, or keeps its natural shape.',
  ),
  clean: yes(
    'Is this a clean product photo of one single item on a plain background?',
    'One product, well lit, large and easy to recognise, plain background.',
    'Several products, packaging, a mood or outdoor scene, or an item that is tiny, blurred or hard to see.',
  ),
  audience: AUDIENCE,
});
const SHOE_QUESTIONS = {
  kind: yes(
    'Does the photo show shoes?',
    'The main items are shoes.',
    'The main item is something else, for example gloves or socks.',
  ),
  person: PERSON,
  pair: yes(
    'Does the photo show exactly two complete shoes, both clearly visible next to each other?',
    'Both shoes of the pair are complete and neither is mostly hidden behind the other.',
    'Only one shoe, a part of a shoe, more than two shoes, or one shoe is mostly hidden.',
  ),
  above: yes(
    'Does the camera look down on the shoes from above?',
    'You see into the opening, the insole or the whole top of the shoes from toe to heel, like a footprint.',
    'The camera is at about shoe height.',
  ),
  sole: yes(
    'Is the underside (sole) or the back (heel) of a shoe turned to the camera?',
    'A shoe lies on its side, stands upside down or is seen from behind.',
    'Both shoes stand normally with the toes to the front.',
  ),
  toes: yes(
    'Do the toe caps of both shoes point towards the camera, straight or at an angle?',
    'Front view or three-quarter front view.',
    'Toes point left or right as in a side profile, or away from the camera.',
  ),
  turn: {
    type: 'choice',
    instructions: 'How far are the shoes turned away from a straight front view, where the toe caps point exactly at the camera?',
    criteria: {
      a_front: '0 to 10 degrees: toe caps point straight at the camera, the shoes look short.',
      b_slight: '10 to 30 degrees: almost from the front, only a little of one side is visible.',
      c_three_quarter: '30 to 50 degrees: three-quarter view, toe and one side are both clearly visible.',
      d_mostly_side: '50 to 80 degrees: mostly the long side of the shoe is visible.',
      e_side: '80 degrees or more: pure side profile, or seen from behind.',
    },
  },
  clean: yes(
    'Is this a clean product photo on a plain background where the shoes are easy to recognise?',
    'Well lit, large, plain background.',
    'Mood or outdoor scene, dark, tiny, blurred, cropped or hard to see.',
  ),
  audience: AUDIENCE,
};

type Answers = Record<string, { noul?: number; probabilities?: Record<string, number> }>;

export interface PhotoRating {
  /** 'ok' = passt, 'fallback' = Schuhe nur als 3/4-Notlösung, 'turned' = stark gedreht (isTurned), null = passt nicht */
  tier: 'ok' | 'fallback' | 'turned' | null;
  /** Kinderartikel oder das andere Geschlecht: das ändert auch ein anderes Foto nicht */
  wrongAudience: boolean;
  /** Schuhe: ungefähre Drehung weg von „genau von vorne“ in Grad */
  turn: number;
  /** Abstand zur strengsten Grenze: je größer, desto sicherer passt das Foto */
  margin: number;
}

/** Mitte der Winkel-Stufen aus SHOE_QUESTIONS.turn in Grad */
const DEGREES: Record<string, number> = { a_front: 5, b_slight: 20, c_three_quarter: 40, d_mostly_side: 65, e_side: 90 };

/**
 * Grenzen festgelegt vor dem Vergleich vom 23.12.2026 (alle müssen erfüllt sein).
 * 'turned' seit 24.12.2026 (Test mit 400 Fotos, danach Davins Ja): 15 schräge Paare mehr, kein schlechtes Foto mehr.
 * Davin: „aber immer 2 paar zu sehen“ → dort muss die KI sicherer sein, dass beide Schuhe ganz zu sehen sind (0,85).
 */
export function rate(p: Product, a: Answers): PhotoRating {
  const yesTo = (k: string) => a[k].noul!;
  const share = (k: string, option: string) => a[k].probabilities![option] ?? 0;
  const g = p.forGender ?? p.gender;
  const wrong =
    share('audience', 'kids') + (g === 'men' ? share('audience', 'women') : g === 'women' ? share('audience', 'men') : 0);
  const base = [yesTo('kind') - 0.5, 0.3 - yesTo('person'), yesTo('clean') - 0.5, 0.5 - wrong];
  const wrongAudience = wrong >= 0.5;
  if (p.slot !== 'shoes') {
    const margin = Math.min(...base, yesTo('whole') - 0.6, yesTo('front') - 0.5, 0.3 - yesTo('untidy'));
    return { tier: margin > 0 ? 'ok' : null, wrongAudience, turn: 0, margin };
  }
  const pair = Math.min(...base, yesTo('pair') - 0.6, 0.3 - yesTo('above'), 0.3 - yesTo('sole'), yesTo('toes') - 0.6);
  const front = share('turn', 'a_front') + share('turn', 'b_slight');
  const ok = Math.min(pair, front - 0.5);
  const angled = front + share('turn', 'c_three_quarter');
  const fallback = Math.min(pair, angled - 0.5);
  const turned = Math.min(pair, angled - 0.2, yesTo('pair') - 0.85);
  const turn = Math.round(Object.entries(DEGREES).reduce((sum, [k, deg]) => sum + deg * share('turn', k), 0));
  const tier = ok > 0 ? 'ok' : fallback > 0 ? 'fallback' : turned > 0 ? 'turned' : null;
  return { tier, wrongAudience, turn, margin: Math.max(ok, fallback) };
}

/** Ein Foto (base64) beurteilen. Wirft bei jedem Fehler und bei unvollständiger Antwort. */
export async function ratePhoto(p: Product, data: string, mimeType: string): Promise<PhotoRating> {
  if (!takeSubrequest('ai')) throw new GeminiError(503, 'subrequest budget used up');
  const questions: Record<string, unknown> = p.slot === 'shoes' ? SHOE_QUESTIONS : CLOTHES_QUESTIONS(p);
  const started = Date.now();
  const record = (ok: boolean, status?: number, tokens = 0) =>
    recordAiCall({ model: DECISION_MODEL, in: tokens, out: 0, ms: Date.now() - started, ok, status });
  let res: Response;
  try {
    res = await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY ?? '' },
      body: JSON.stringify({
        model: DECISION_MODEL,
        input: [
          { type: 'text', text: `Shop product: ${p.type} (${p.slot}), sold as ${p.gender}. Title: ${p.name.de}` },
          { type: 'image', data, mime_type: mimeType, resolution: 'low' },
        ],
        questions,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    // Zeitlimit oder Netz weg: Google kann den Aufruf trotzdem berechnen → mitschreiben
    record(false, 0);
    throw error;
  }
  if (!res.ok) {
    record(false, res.status);
    throw new GeminiError(res.status, `Gemini ${DECISION_MODEL} HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  const body = (await res.json()) as { answers?: Answers; usage?: { total_input_tokens?: number } };
  record(true, undefined, body.usage?.total_input_tokens);
  const answers = body.answers ?? {};
  // jede Frage muss beantwortet sein: eine fehlende Antwort darf nie als „passt“ zählen
  const open = Object.keys(questions).filter(
    (k) => typeof answers[k]?.noul !== 'number' && typeof answers[k]?.probabilities !== 'object',
  );
  if (open.length) throw new Error(`Gemini ${DECISION_MODEL}: no answer to ${open.join(', ')}`);
  return rate(p, answers);
}

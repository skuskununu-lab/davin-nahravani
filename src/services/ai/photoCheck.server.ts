/**
 * Foto-Prüfung für die Ansicht „Ausgelegt“ (läuft NUR auf dem Server, mit dem kostenlosen Gemini-Schlüssel).
 * Gemini schaut sich die Shop-Fotos jedes Teils an und sucht das eine aus, das nur das Teil zeigt:
 * flach ausgelegt bzw. als sauberes Produktfoto, von vorne, ganz zu sehen – kein Model, nichts gefaltet.
 * Schuhe: immer beide Schuhe auf dem Foto. Passt kein Foto, fliegt das Teil raus (das nächste kommt dran).
 */
import { hasPhotoStore, loadVerdicts, saveVerdicts, type StoredVerdict } from '@/services/photoStore.server';
import { scope, type RequestScope } from '@/services/requestScope.server';
import { subrequestsLeft } from '@/services/subrequests.server';
import {
  CHECKABLE_PHOTO,
  currentPhoto,
  isAngledFallback,
  isTurned,
  markShoe,
  photoId,
  PHOTOS_PER_PRODUCT,
  photoVerdictKey,
  SHOE_PHOTOS,
  strictPhoto,
  TURNED,
  turnOf,
  withoutMark,
  type PhotoData,
  type ShoeLook,
} from '@/services/products/types';
import type { Product } from '@/services/types';

import { generate, thinking } from './gemini-stylist.server';
import { DECISION_MODEL, ratePhoto } from './photoDecision.server';

// Zuerst prüft Gemini Decision 2 (photoDecision.server.ts, Davins Ja 23.12.2026). Die Modelle hier springen ein, wenn es
// nicht antwortet oder die Fotos nicht mitgekommen sind.
// Stärkere Modelle erkennen Blickwinkel (Schuhe von vorne / von oben) zuverlässiger → zuerst.
// Jedes Modell hat im Gratis-Tarif sein eigenes Tageslimit: ist eins aufgebraucht, kommt das nächste dran.
// Die kleinen „lite“-Modelle zuletzt (sie lehnen im Zweifel ab – dann lieber ohne Schuhe als Schuhe von oben).
const MODELS = [
  ...(process.env.GEMINI_PHOTO_MODEL ? [process.env.GEMINI_PHOTO_MODEL] : []),
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3-flash-preview',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
];
/** günstiger (0,50 $ statt 0,75 $ je 1 Mio. Bausteine), reicht für „Model ja/nein, ganz zu sehen“ */
const CLOTHES_MODEL = 'gemini-3-flash-preview';
// Modelle mit aufgebrauchtem Limit (429) oder ohne Zugang (404) eine Weile überspringen
const pausedUntil = new Map<string, number>();
const PAUSE_MS: Record<number, number> = { 429: 10 * 60_000, 404: 60 * 60_000, 403: 60 * 60_000 };

/** nur Fotos vom Bild-Server von Channel3 werden geprüft (gleich für Foto-Prüfung und gemeinsamen Outfit-Vorrat) */
export function checkableGallery(p: Product): Product {
  return { ...p, gallery: (p.gallery ?? []).filter((u) => CHECKABLE_PHOTO.test(u)) };
}

/** Fehler/Modell der Foto-Prüfung in DIESER Anfrage (nur zur Fehlersuche, kommt in die Server-Antwort) */
export function photoCheckDiag(): RequestScope['photo'] {
  return scope().photo;
}
// ein Modell, das länger braucht, ist meist überlastet → nach 15 s das nächste (Davin: keine Minuten warten)
const TIMEOUT_MS = 15_000;

/**
 * Jedes Foto nur einmal prüfen (Kosten, Davin 16.12.: ca. 5 ct pro Anfrage): Ergebnis pro Teil merken,
 * solange dieser Server läuft. Gleiche Teile kommen bei Tauschen, Neu-Mischen und anderen Nutzern immer wieder.
 */
const verdictCache = new Map<string, string | null>();
const CACHE_MAX = 5000;
const cacheKey = photoVerdictKey;
export function clearPhotoCache(): void {
  verdictCache.clear();
}

export const PHOTO_PROMPT = `You check shop photos for an outfit board where every piece is shown on its own, laid out like a flat lay.
For each product you get a few photos. Pick the ONE photo that best shows only the product itself:
- the whole item, seen from the front, laid flat or as a clean product shot on a plain background;
- NO person, no body parts, no mannequin, no model wearing it;
- not folded (folded trousers or sweaters do not count), no back view, no close-up detail, no packaging, no second product;
- neat and smooth: NOT crumpled, crushed, twisted or casually thrown down (wrinkled mood/editorial shots with hard sunlight or shadow patterns on the item do not count);
- the WHOLE item is inside the photo with some background around it: no part of it is cut off by the photo edge (e.g. a trouser leg running out of the picture);
- shoes: the photo must show BOTH shoes of the pair (two shoes), never a single shoe;
- shoes: seen from the front, or slightly angled from the front (three-quarter front view: the toes point towards the camera at an angle, you see the toe and a bit of one side), camera at about shoe height, both shoes side by side and both clearly visible – NEVER from above (top-down, or looking down into the shoe / at the insole), never a pure side profile, never from behind, never only the soles;
- shoes: if several photos fit, pick the one where the shoes are seen MOST from the front (toe caps pointing straight at the camera); a three-quarter view only if there is no more frontal photo;
- the photo must really show the kind of product in brackets: a (shoes) product must be shoes – gloves, socks or anything else is -1.
If none of the photos fits, answer -1 for that product.
For every product also say from which side the chosen photo shows it ("view"): front, top, side, back, angled or other.
Shoes – how to tell the view:
- front = the camera is low, straight in front of the toes; the toe caps point at you and the shoes look SHORT; you can NOT see the whole length from toe to heel.
- top = the camera looks down from above; you see the whole length of each shoe from toe to heel (long, like a footprint) and often the insole or the opening.
- side = pure profile: you see one long side of the shoe from toe to heel and the toes point left or right, not at you.
- angled = three-quarter front: between front and side, the toes point towards the camera at an angle, you see the toe and one side.
Also answer "toeToHeel": true if the whole length of a shoe from toe to heel is visible in the chosen photo (top, side and angled views), else false.
Also answer "fromAbove": true if the camera clearly looks down on the shoes (you see into the opening, the insole or the whole top of the shoe), else false. And "toesToCamera": true if the toe caps point at the camera or at it at an angle (front or three-quarter front), false for side, back or top views.
Also answer "turn": for shoes, how many degrees the shoes are turned away from a straight front view, 0 = toe caps point straight at the camera, 45 = three-quarter, 90 = pure side profile; 0 for all other products.
Also answer "shoeBoxes": for shoes, the bounding box of EACH single shoe visible in the chosen photo as [ymin, xmin, ymax, xmax], normalized to 0-1000; for all other products an empty list.
Also answer "audience": who the product is made for, judged from the photo (cut, proportions, size of the piece) and the title: "kids" for children's or baby clothes and shoes, "women" for women's wear, "men" for men's wear, "unisex" if adults of both genders would wear it or you are not sure. Bags: handbags, shoulder bags with a short strap, hobo bags, clutches, purses and other bags with a feminine shape are "women".
Answer only with JSON.`;

/**
 * Nachmessen statt nur glauben: die KI sagt manchmal „von vorne“, obwohl das Foto von oben ist.
 * Von vorne ist jeder Schuh ungefähr so hoch wie breit (man sieht nur die Spitze);
 * von oben ist er lang (Spitze bis Ferse), von der Seite flach und breit.
 * Erlaubt: genau 2 Schuhe, nebeneinander, jeder nicht viel höher als breit und nicht flach.
 * (Kästen in 0–1000 je Achse; Shop-Fotos sind quadratisch oder hochkant, daher etwas Spielraum.)
 */
export function frontPair(boxes: number[][] | undefined): boolean {
  if (!boxes || boxes.length !== 2) return false;
  const shoes = boxes.map(([y0, x0, y1, x1]) => ({ x0, x1, h: y1 - y0, w: x1 - x0, cy: (y0 + y1) / 2 }));
  if (shoes.some((b) => !(b.w > 0 && b.h > 0))) return false;
  if (shoes.some((b) => b.h / b.w > 1.6 || b.h / b.w < 0.45)) return false;
  const [a, b] = shoes[0].x0 <= shoes[1].x0 ? shoes : [shoes[1], shoes[0]];
  // nebeneinander: kaum Überlappung links/rechts, etwa gleiche Höhe im Bild
  const overlap = Math.max(0, a.x1 - b.x0);
  if (overlap > 0.25 * Math.min(a.w, b.w)) return false;
  return Math.abs(a.cy - b.cy) < 0.35 * Math.max(a.h, b.h);
}

/**
 * Leicht schräg von vorne (Davin, 16.12. 20:49: „Auch schräg von vorne erlauben“): 2 Schuhe, beide gut sichtbar
 * (keiner viel kleiner oder fast verdeckt), nicht übereinander gestapelt. Schräg ist jeder Schuh breiter als hoch,
 * aber nicht flach wie ein Seitenprofil von oben.
 */
export function anglePair(boxes: number[][] | undefined): boolean {
  if (!boxes || boxes.length !== 2) return false;
  const shoes = boxes.map(([y0, x0, y1, x1]) => ({ x0, x1, h: y1 - y0, w: x1 - x0, cy: (y0 + y1) / 2 }));
  if (shoes.some((b) => !(b.w > 0 && b.h > 0))) return false;
  if (shoes.some((b) => b.h / b.w > 1.6 || b.h / b.w < 0.25)) return false;
  const [a, b] = shoes[0].x0 <= shoes[1].x0 ? shoes : [shoes[1], shoes[0]];
  const area = (s: { w: number; h: number }) => s.w * s.h;
  if (Math.min(area(a), area(b)) < 0.35 * Math.max(area(a), area(b))) return false;
  const overlap = Math.max(0, a.x1 - b.x0);
  if (overlap > 0.5 * Math.min(a.w, b.w)) return false;
  return Math.abs(a.cy - b.cy) < 0.6 * Math.max(a.h, b.h);
}

/**
 * Notlösung (Davin, 16.12. 22:05: „wenn es uns wirklich einschränkt, dann kannst du auch diese Bilder nehmen“):
 * 3/4-Ansicht, ein Schuh steht halb vor dem anderen. Beide Schuhe müssen trotzdem gut zu sehen sein
 * (keiner fast verdeckt), nie von oben, nie reine Seite.
 */
export function angledFallbackPair(boxes: number[][] | undefined): boolean {
  if (!boxes || boxes.length !== 2) return false;
  const shoes = boxes.map(([y0, x0, y1, x1]) => ({ x0, x1, h: y1 - y0, w: x1 - x0, cy: (y0 + y1) / 2 }));
  if (shoes.some((b) => !(b.w > 0 && b.h > 0))) return false;
  if (shoes.some((b) => b.h / b.w > 1.6 || b.h / b.w < 0.25)) return false;
  const [a, b] = shoes[0].x0 <= shoes[1].x0 ? shoes : [shoes[1], shoes[0]];
  const area = (s: { w: number; h: number }) => s.w * s.h;
  if (Math.min(area(a), area(b)) < 0.35 * Math.max(area(a), area(b))) return false;
  // nicht genau hintereinander: der hintere Schuh muss seitlich noch ein gutes Stück herausschauen
  const overlap = Math.max(0, Math.min(a.x1, b.x1) - b.x0);
  if (overlap > 0.9 * Math.min(a.w, b.w)) return false;
  return Math.abs(a.cy - b.cy) < 0.8 * Math.max(a.h, b.h);
}

/** Drehung weg von „genau von vorne“: bis hier gilt es als von vorne / leicht schräg, bis TURN_FALLBACK als Notlösung */
const TURN_OK = 30;
const TURN_FALLBACK = 50;

/** Schuh-Foto erlaubt? Paar von vorne oder leicht schräg von vorne, nie von oben, nie von der Seite (Regeln 6b/6e/6j/6k) */
export function shoeViewOk(r: {
  view?: string;
  toeToHeel?: boolean;
  fromAbove?: boolean;
  toesToCamera?: boolean;
  shoeBoxes?: number[][];
  turn?: number;
}): boolean {
  if (r.fromAbove === true || r.toesToCamera === false) return false;
  // deutlich gedreht (Davin 22:05: so ein 3/4-Foto ist „zu weit von der Seite“) → höchstens Notlösung
  if (typeof r.turn === 'number' && r.turn > TURN_OK) return false;
  if (r.view === 'front') return r.toeToHeel === false && frontPair(r.shoeBoxes);
  if (r.view === 'angled') return r.fromAbove === false && r.toesToCamera === true && anglePair(r.shoeBoxes);
  return false;
}

/** Wie gut passt das Schuh-Foto? 'ok' = von vorne / leicht schräg, 'fallback' = nur Notlösung (3/4), null = nie */
export function shoeTier(r: Parameters<typeof shoeViewOk>[0]): 'ok' | 'fallback' | null {
  if (shoeViewOk(r)) return 'ok';
  // mehr als ca. 50° gedreht ist schon fast die Seite (Regel 6j: nie von der Seite), auch nicht als Notlösung
  if (typeof r.turn === 'number' && r.turn > TURN_FALLBACK) return null;
  if (r.view === 'angled' && r.fromAbove === false && r.toesToCamera === true && angledFallbackPair(r.shoeBoxes))
    return 'fallback';
  return null;
}

export function hasPhotoCheck(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

/**
 * Ergebnis pro Produkt-ID: das passende Foto (URL) oder null (kein Foto passt).
 * Fehlt ein Produkt im Ergebnis, wurde es nicht geprüft. Klappt die Prüfung gar nicht → null.
 * data = vom Gerät mitgeschickte Fotos (photoData.ts); ohne sie holt Google die Fotos über ihre Adresse.
 * step = Schuhe in zwei Anfragen prüfen (Davin 22.12.: klare Paare sind sofort da, die weiteren Fotos lädt das Handy
 * nur bei unklaren Schuhen). Gleiche Regeln wie in einer Anfrage: ein unklarer Schuh gilt erst nach dem zweiten Blick.
 */
export async function pickPhotos(
  products: Product[],
  data?: PhotoData,
  step?: ShoeStep,
): Promise<Map<string, string | null> | null> {
  if (!hasPhotoCheck() || !products.length) return null;
  const cached = new Map<string, string | null>();
  products.forEach(
    (p) => verdictCache.has(cacheKey(p)) && cached.set(p.id, currentPhoto(p, verdictCache.get(cacheKey(p)) ?? null)),
  );
  const remember = (p: Product, url: string | null) => {
    if (verdictCache.size >= CACHE_MAX) verdictCache.delete(verdictCache.keys().next().value as string);
    verdictCache.set(cacheKey(p), url);
    cached.set(p.id, url);
  };
  // dauerhaft gespeicherte Prüfungen (für alle Nutzer): diese Teile kosten kein Gemini mehr
  const open = products.filter((p) => !cached.has(p.id));
  const prints = await photoPrints(open, data);
  const stored = await loadVerdicts(open.filter((p) => Object.keys(prints.get(p.id) ?? {}).length).map(cacheKey));
  open.forEach((p) => {
    const verdict = stored.get(cacheKey(p));
    if (verdict && stillValid(p, verdict, prints.get(p.id) ?? {})) remember(p, currentPhoto(p, verdict.url));
  });
  const fresh = open.filter((p) => !cached.has(p.id));
  if (!fresh.length) return cached;
  const found = await checkPhotos(fresh, data, step);
  if (!found) return cached.size ? cached : null;
  const toSave: [string, StoredVerdict][] = [];
  const model = photoCheckDiag().model;
  fresh.forEach((p) => {
    if (!found.has(p.id)) return;
    const url = found.get(p.id) ?? null;
    remember(p, url);
    const seen = prints.get(p.id) ?? {};
    if (model && Object.keys(seen).length) toSave.push([cacheKey(p), { url, model, at: Date.now(), prints: seen }]);
  });
  await saveVerdicts(toSave);
  cached.forEach((url, id) => found.set(id, url));
  return found;
}

/** Fingerabdrücke der mitgeschickten Fotos je Teil (nur nötig, wenn es den gemeinsamen Speicher gibt) */
async function photoPrints(products: Product[], data?: PhotoData): Promise<Map<string, StoredVerdict['prints']>> {
  const out = new Map<string, StoredVerdict['prints']>();
  if (!data || !hasPhotoStore()) return out;
  await Promise.all(
    products.map(async (p) => {
      const prints: StoredVerdict['prints'] = {};
      for (const [i, url] of galleryOf(p).slice(0, SHOE_PHOTOS).entries()) {
        if (!imageType(data[url])) continue;
        const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data[url]));
        prints[i] = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
      }
      out.set(p.id, prints);
    }),
  );
  return out;
}

/**
 * Darf ein gespeichertes Ergebnis gelten? Nur wenn dasselbe Bild geprüft wurde (nicht nur dieselbe Adresse), das
 * freigegebene Foto zu diesem Teil gehört und das Modell noch im Einsatz ist. Im Zweifel wird neu geprüft.
 */
function stillValid(p: Product, v: StoredVerdict, prints: StoredVerdict['prints']): boolean {
  const seen = Object.keys(prints).map(Number);
  const same = (i: number) => prints[i] !== undefined && prints[i] === v.prints[i];
  if (![DECISION_MODEL, ...MODELS].includes(v.model) || seen.some((i) => v.prints[i] !== undefined && !same(i))) return false;
  const approved = v.url && photoId(v.url);
  return approved ? same(galleryOf(p).findIndex((u) => photoId(u) === approved)) : seen.some(same);
}

/**
 * Schuhe: Fotos der Reihe nach (Davin 21.12. abends, S3): zuerst nur das beste Foto jedes Schuhs. Ist es klar
 * (Paar von vorne / kaum gedreht), fertig. Sonst werden die weiteren Fotos dieses Schuhs angesehen.
 * Spart bei den meisten Schuhen 3 von 4 Fotos; die Regeln (Paar, von vorne, nie Seite/oben) bleiben gleich streng.
 */
const CLEAR_TURN = 20;

type Entry = { product: Product; photos: string[] };
export interface ShoeStep {
  look: ShoeLook;
  /** 'first' füllt es: Schuhe, die den zweiten Blick brauchen · 'rest' liest es (Ergebnis des ersten Fotos je Schuh) */
  unclear: Record<string, string | null>;
}
export type Verdict = { url: string | null; tier: 'ok' | 'fallback' | 'turned' | null; turn: number; final: boolean };

const galleryOf = (p: Product) => (p.gallery?.length ? p.gallery : p.imageUrl ? [p.imageUrl] : []);

/** Bildart am Anfang der Daten erkennen; alles andere wird nicht an die KI geschickt */
function imageType(base64: unknown): string | null {
  if (typeof base64 !== 'string') return null;
  if (base64.startsWith('UklGR')) return 'image/webp';
  if (base64.startsWith('/9j/')) return 'image/jpeg';
  return base64.startsWith('iVBORw0KGgo') ? 'image/png' : null;
}

/** Ergebnis des ersten Fotos aus der vorigen Anfrage; es muss wirklich das erste Foto dieses Schuhs sein */
function firstVerdict(p: Product, url: string | null | undefined): Verdict {
  if (!url || withoutMark(url) !== galleryOf(p)[0]) return { url: null, tier: null, turn: 90, final: false };
  const tier = isTurned(url) ? 'turned' : isAngledFallback(url) ? 'fallback' : 'ok';
  return { url, tier, turn: turnOf(url), final: false };
}

async function checkPhotos(products: Product[], data?: PhotoData, step?: ShoeStep): Promise<Map<string, string | null> | null> {
  // mitgeschickte Fotos: nur diese ansehen (eine gesperrte Adresse ließe sonst das ganze Paket scheitern)
  const usable = (photos: string[]) => (data ? photos.filter((u) => imageType(data[u])) : photos);
  // die App wartet höchstens 30 s auf die Antwort
  const deadline = Date.now() + 27_000;
  if (step?.look === 'rest') {
    const rest = products.map((p) => ({ product: p, photos: usable(galleryOf(p).slice(1, SHOE_PHOTOS)) }));
    const looked = rest.filter((e) => e.photos.length);
    const two = looked.length ? await judge(looked, deadline, 4, data) : new Map<string, Verdict>();
    if (!two) return null;
    const out = new Map<string, string | null>();
    rest.forEach(({ product, photos }) => {
      const a = firstVerdict(product, step.unclear[product.id]);
      const b = two.get(product.id);
      if (photos.length && !b) return; // keine Antwort zu diesem Teil → bleibt ungeprüft
      const { url } = b ? better(a, b) : a;
      // „kein Foto passt“ nur merken, wenn wirklich alle Fotos angesehen wurden
      if (strictPhoto(url) || photos.length === galleryOf(product).slice(1, SHOE_PHOTOS).length) out.set(product.id, url);
    });
    return out;
  }
  const first: Entry[] = products
    .map((p) => ({ product: p, photos: usable(galleryOf(p).slice(0, p.slot === 'shoes' ? 1 : PHOTOS_PER_PRODUCT)) }))
    // Foto nicht mitgekommen → Teil bleibt ungeprüft (nicht „passt nicht“ speichern)
    .filter((e) => e.photos.length || !galleryOf(e.product).length);
  const one = await judge(first, deadline, 4, data, step?.look);
  if (!one) return null;
  const out = new Map<string, string | null>();
  const unclear: Entry[] = [];
  first.forEach(({ product }) => {
    const v = one.get(product.id);
    if (!v) return; // keine Antwort zu diesem Teil → bleibt ungeprüft
    // im ersten von zwei Schritten sind die weiteren Fotos noch nicht mitgekommen
    const rest = step ? galleryOf(product).slice(1, SHOE_PHOTOS) : usable(galleryOf(product).slice(1, SHOE_PHOTOS));
    if (product.slot !== 'shoes' || v.final || !rest.length) out.set(product.id, v.url);
    else if (step) step.unclear[product.id] = v.url;
    else unclear.push({ product, photos: rest });
  });
  // weitere Fotos nur, wenn noch genug Zeit ist; sonst bleiben diese Schuhe ungeprüft (nicht „passt nicht“ speichern)
  if (unclear.length && deadline - Date.now() > 8_000) {
    const two = await judge(unclear, deadline, 2, data);
    if (two)
      unclear.forEach(({ product }) => {
        const a = one.get(product.id)!;
        const b = two.get(product.id);
        out.set(product.id, b ? better(a, b).url : a.url);
      });
  }
  // „kein Foto passt“ nur merken, wenn wirklich alle Fotos angesehen wurden
  products.forEach((p) => {
    const all = galleryOf(p).slice(0, p.slot === 'shoes' ? SHOE_PHOTOS : PHOTOS_PER_PRODUCT);
    // (im ersten von zwei Schritten steht null nur bei Kinder- oder falschen Damen/Herren-Schuhen: das bleibt so)
    const none = out.has(p.id) && !strictPhoto(out.get(p.id)!);
    if (none && usable(all).length < all.length && !(step && p.slot === 'shoes')) out.delete(p.id);
  });
  return out;
}

/** besseres Schuh-Foto: von vorne / leicht schräg, dann die 3/4-Notlösung, dann stark gedreht; darin das weniger gedrehte */
export function better(a: Verdict, b: Verdict): Verdict {
  const rank = (v: Verdict) => (v.tier ? ['ok', 'fallback', 'turned'].indexOf(v.tier) : 3);
  const diff = rank(a) - rank(b) || a.turn - b.turn;
  return diff <= 0 ? a : b;
}

const BOOL = { type: 'boolean' };
const CLOTHES_FIELDS = {
  product: { type: 'integer' },
  photo: { type: 'integer' },
  view: { type: 'string', enum: ['front', 'top', 'side', 'back', 'angled', 'other'] },
  audience: { type: 'string', enum: ['men', 'women', 'kids', 'unisex'] },
};
const { audience, ...SEEN } = CLOTHES_FIELDS;
const SHOE_FIELDS = {
  ...SEEN,
  toeToHeel: BOOL,
  shoeBoxes: { type: 'array', items: { type: 'array', items: { type: 'integer' } } },
  audience,
  fromAbove: BOOL,
  toesToCamera: BOOL,
  turn: { type: 'integer' },
};

/** so viele Abrufe bleiben für das bisherige Modell (und das Speichern) übrig */
const KEEP_SUBREQUESTS = 2;

/** Diese Teile und Fotos beurteilen: erst Decision 2, was dort offen bleibt das bisherige Modell. null = Prüfung lief nicht. */
async function judge(
  loaded: Entry[],
  deadline: number,
  maxModels: number,
  data?: PhotoData,
  look?: ShoeLook,
): Promise<Map<string, Verdict> | null> {
  const out = data ? await decide(loaded, data) : new Map<string, Verdict>();
  const open = loaded.filter((e) => !out.has(e.product.id));
  if (!open.length) return out;
  // Das bisherige Modell kostet je Schuh rund das Fünffache. Die App schickt seit Decision 2 doppelt so viele Schuhe:
  // hier nur die Hälfte ansehen, die anderen bleiben ungeprüft und kommen dran, wenn noch Paare fehlen → Kosten wie vorher
  const todo = look === 'first' ? open.slice(0, Math.ceil(open.length / 2)) : open;
  const rest = await judgeTogether(todo, deadline, maxModels, data);
  rest?.forEach((v, id) => out.set(id, v));
  return rest || out.size ? out : null;
}

/** Decision 2: ein Aufruf je Foto, alle gleichzeitig. Teile, die im Ergebnis fehlen, sind nicht beurteilt. */
async function decide(loaded: Entry[], data: PhotoData): Promise<Map<string, Verdict>> {
  const out = new Map<string, Verdict>();
  const count = loaded.reduce((n, e) => n + e.photos.length, 0);
  if (!count || count > subrequestsLeft() - KEEP_SUBREQUESTS || (pausedUntil.get(DECISION_MODEL) ?? 0) > Date.now()) return out;
  await Promise.all(
    loaded.map(async ({ product, photos }) => {
      const shoes = product.slot === 'shoes';
      const rated = await Promise.all(
        photos.map(async (photo) => {
          try {
            return { photo, ...(await ratePhoto(product, data[photo], imageType(data[photo])!)) };
          } catch (error) {
            const status = (error as { status?: number }).status;
            if (status && PAUSE_MS[status]) pausedUntil.set(DECISION_MODEL, Date.now() + PAUSE_MS[status]);
            photoCheckDiag().error = `${photoCheckDiag().error ?? ''} | ${error instanceof Error ? error.message.slice(0, 300) : String(error)}`;
            return null;
          }
        }),
      );
      const seen = rated.filter((r) => r !== null);
      const verdicts = seen
        .filter((r) => r.tier)
        // Kleidung: das Foto, das am sichersten passt
        .sort((a, b) => b.margin - a.margin)
        .map((r): Verdict => ({
          url: shoes ? markShoe(r.photo, r.tier !== 'ok', r.turn + (r.tier === 'turned' ? TURNED : 0)) : r.photo,
          tier: r.tier,
          turn: r.turn,
          final: !shoes || (r.tier === 'ok' && r.turn <= CLEAR_TURN),
        }));
      const best = verdicts.length ? (shoes ? verdicts.reduce(better) : verdicts[0]) : null;
      const wrong = seen.some((r) => r.wrongAudience);
      if (best && best.tier !== 'turned') out.set(product.id, best);
      // „kein Foto passt“ (oder nur ein stark gedrehtes) gilt nur, wenn die KI alle Fotos beurteilt hat
      else if (seen.length === photos.length)
        out.set(product.id, best && !wrong ? best : { url: null, tier: null, turn: 90, final: !shoes || wrong });
    }),
  );
  if (out.size) photoCheckDiag().model = DECISION_MODEL;
  return out;
}

/** Eine Gemini-Anfrage an das bisherige Modell für alle diese Teile zusammen. null = Prüfung lief nicht. */
async function judgeTogether(
  loaded: Entry[],
  deadline: number,
  maxModels: number,
  data?: PhotoData,
): Promise<Map<string, Verdict> | null> {
  type Part =
    | { text: string }
    | { file_data: { mime_type: string; file_uri: string } }
    | { inline_data: { mime_type: string; data: string } };
  const parts: Part[] = [];
  loaded.forEach(({ product, photos }, i) => {
    if (!photos.length) return;
    parts.push({ text: `Product ${i} – ${product.type} (${product.slot}), sold as ${product.gender}: ${product.name.de}` });
    photos.forEach((url, j) => {
      parts.push({ text: `Product ${i}, photo ${j}:` });
      const type = data && imageType(data[url]);
      parts.push(
        type ? { inline_data: { mime_type: type, data: data[url] } } : { file_data: { mime_type: 'image/webp', file_uri: url } },
      );
    });
  });
  if (!parts.length) {
    photoCheckDiag().error = `no photos (${loaded.length} products)`;
    return null;
  }

  // Kleidung: nur die Felder abfragen, die wir auswerten (Davin 22.12.: weniger Antwort-Bausteine = schneller und
  // günstiger). Die Schuh-Felder wurden bei Kleidung nie gelesen; das Foto wählt die KI weiter zuerst.
  const fields = loaded.some((e) => e.product.slot === 'shoes') ? SHOE_FIELDS : CLOTHES_FIELDS;
  const request = (model: string, timeoutMs: number) =>
    generate(
      model,
      {
        systemInstruction: { parts: [{ text: PHOTO_PROMPT }] },
        contents: [{ role: 'user', parts }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseJsonSchema: {
            type: 'object',
            properties: {
              results: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: fields,
                  required: Object.keys(fields),
                },
              },
            },
            required: ['results'],
          },
          // Kleidung (Model ja/nein, ganz zu sehen) braucht kaum Nachdenken → spart Antwort-Bausteine;
          // Schuhe (Blickwinkel) behalten das normale Nachdenken. 3.8-flash kennt „minimal“ nicht (Fehler 400) → „low“
          thinkingConfig:
            model === 'gemini-3.8-flash' || loaded.every((e) => e.product.slot === 'shoes')
              ? thinking(model, 0)
              : { thinkingLevel: 'minimal' },
          // Volle Auflösung kostet 1120 Bausteine je Foto, niedrige 280 – für „nur das Teil, kein Model,
          // Paar von vorne“ reicht die niedrige (4× billiger und schneller; Davin: ca. 5 ct pro Anfrage)
          mediaResolution: 'MEDIA_RESOLUTION_LOW',
        },
      },
      timeoutMs,
    );
  try {
    // Limit aufgebraucht / überlastet? Nächstes Modell (max. 4 Versuche: der Server hat nur wenige Abrufe pro Anfrage)
    let text: string | null = null;
    let lastError: unknown = null;
    const now = Date.now();
    // Kleidung (Model ja/nein) schafft auch das günstigere Modell sicher (Lauf u) → zuerst; Schuhe (Blickwinkel) das stärkste
    const order = loaded.some((e) => e.product.slot === 'shoes') ? MODELS : [CLOTHES_MODEL, ...MODELS];
    for (const model of order.filter((m, i) => order.indexOf(m) === i && (pausedUntil.get(m) ?? 0) <= now).slice(0, maxModels)) {
      const left = deadline - Date.now();
      if (left < 5_000) break;
      try {
        text = await request(model, Math.min(TIMEOUT_MS, left));
        photoCheckDiag().model = model;
        break;
      } catch (error) {
        lastError = error;
        const status = (error as { status?: number }).status;
        if (status && PAUSE_MS[status]) pausedUntil.set(model, Date.now() + PAUSE_MS[status]);
        photoCheckDiag().error = `${photoCheckDiag().error ?? ''} | ${error instanceof Error ? error.message.slice(0, 300) : String(error)}`;
      }
    }
    if (text === null) throw lastError ?? new Error('no photo-check model available');
    const raw = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
    const parsed = JSON.parse(raw) as {
      results?: {
        product?: number;
        photo?: number;
        view?: string;
        toeToHeel?: boolean;
        shoeBoxes?: number[][];
        audience?: string;
        fromAbove?: boolean;
        toesToCamera?: boolean;
        turn?: number;
      }[];
    };
    photoCheckDiag().raw = parsed.results;
    const out = new Map<string, Verdict>();
    (parsed.results ?? []).forEach((r) => {
      const entry = typeof r.product === 'number' ? loaded[r.product] : undefined;
      if (!entry || !entry.photos.length) return;
      const photo = typeof r.photo === 'number' && r.photo >= 0 ? entry.photos[r.photo] : undefined;
      // Schuhe nur von vorne oder leicht schräg von vorne (Regeln 6j/6k): von oben oder von der Seite passt das Foto nicht
      const tier = entry.product.slot === 'shoes' ? shoeTier(r) : 'ok';
      const wrongView = tier === null;
      // keine Kinderartikel (Regel 6h) und nie Damen/Herren mischen: die KI sieht es am Schnitt, auch wenn der Titel schweigt
      // forGender = für welches Outfit gesucht wurde (Shops nennen z. B. Damentaschen oft „unisex“)
      const g = entry.product.forGender ?? entry.product.gender;
      const wrongAudience =
        r.audience === 'kids' || (g === 'men' && r.audience === 'women') || (g === 'women' && r.audience === 'men');
      // 3/4-Notlösung markieren: die Outfits nehmen sie nur, wenn kein Paar von vorne da ist
      // und jedes Schuh-Foto mit seiner Drehung: je weiter von vorne, desto weiter vorne in der Auswahl (Regel 6l)
      const url = photo && entry.product.slot === 'shoes' ? markShoe(photo, tier === 'fallback', r.turn) : photo;
      const ok = !wrongView && !wrongAudience && !!url;
      const turn = typeof r.turn === 'number' ? r.turn : 90;
      out.set(entry.product.id, {
        url: ok ? url! : null,
        tier: ok ? (entry.product.slot === 'shoes' ? tier : 'ok') : null,
        turn: ok ? turn : 90,
        // klar: Kleidung immer; Schuhe, wenn das Paar von vorne kaum gedreht ist oder der Schuh gar nicht passt
        // (Kinder / anderes Geschlecht – das ändert auch ein anderes Foto nicht)
        final: entry.product.slot !== 'shoes' || wrongAudience || (ok && tier === 'ok' && turn <= CLEAR_TURN),
      });
    });
    // Teile ganz ohne Foto → „passt nicht“
    loaded.forEach(({ product, photos }) => {
      if (!photos.length) out.set(product.id, { url: null, tier: null, turn: 90, final: true });
    });
    return out;
  } catch (error) {
    console.warn('[photo-check] failed, showing photos unchecked', error);
    photoCheckDiag().error = `${photoCheckDiag().error ?? ''} | ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`;
    return null;
  }
}

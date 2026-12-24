/**
 * Stil-Regeln für echte Shop-Teile (Davin 22.12., Phase 7): kostenlos, ohne KI-Aufruf, direkt auf dem Handy.
 * Die KI plant das Outfit; hier wird aus den Treffern, deren Foto geprüft ist, die Kombination gewählt, die am besten
 * zusammenpasst: Farben, Muster, wie schick die Teile sind, Leder, Wetter, Budget, Geschmack.
 */
import { colorIdFromHex } from '@/data/catalog';
import { GARMENTS } from '@/data/garments';
import type { GarmentType, OutfitRequest, Product, Slot, TasteProfile } from '@/services/types';
import { colorsClash, colorsTonal, hexToHsl, isNeutralHex } from '@/utils/colorHarmony';
import { remember } from '@/utils/remember';

import { CLOTHES_MAX, SLOT_SHARE } from './budget';
import { inSize, type SizeWish } from './sizes';
import { colorsInText, showsColor } from './userRules';

const DRESSY =
  /anzug|\bsuit|tailor|smoking|tuxedo|business|bügelfrei|non.?iron|bundfalte|plissiert|pleated|seide|\bsilk|satin|kaschmir|cashmere|merino|lackleder|patent|doppelreih|double.?breasted|chesterfield/i;
const CASUAL =
  /jogg|sweat(?!er)|cargo|destroyed|distressed|ripped|zerrissen|graphic|slogan|logo|hoodie|kapuze|fleece|utility|baggy|parachute|running|\blauf|trail|track|training|\bgym|sport|\bcamo|nylon|trucker|chunky|platform|plateau|tactical|\btrek|wander|hiking|outdoor|regenjacke|\brain ?jacket|wasserdicht|waterproof|softshell|hardshell|funktions(?:jacke|hose)|kordelzug|tunnelzug|drawstring|gummibund|elasticated|schlupfhose/i;
const PATTERN =
  /karo|kariert|\bcheck|plaid|tartan|gestreift|streifen|strip(?:e|ed)|geblümt|blumen|floral|muster|pattern|print\b|bedruckt|leopard|zebra|animal|paisley|fair.?isle|argyle|hahnentritt|houndstooth|\bcamo|batik|tie.?dye|gepunktet|polka/i;
const LOUD = /graphic|slogan|logo|statement|all.?over|neon|metallic|pailletten|sequin|glitzer|glitter/i;
const WARMER = /wattiert|gefüttert|\blined|padded|puffer|stepp|daune|\bdown\b|thermo|fleece|heavy|grobstrick|\bwool|shearling|teddy|sherpa/i;
const LIGHTER = /leinen|linen|leicht|light(?:weight)?\b|sommer|summer|kurzarm|short.?sleeve|\bmesh|seersucker/i;
/** diese Arten sind meist aus Leder: Schwarz und Braun mischt ein Stylist hier nicht */
const LEATHER_TYPES: GarmentType[] = ['loafers', 'boots', 'heels', 'bag'];

export interface StyleFeatures {
  /** 1 = sehr lässig … 5 = sehr schick */
  formality: number;
  /** 1 = sehr leicht … 5 = sehr warm */
  warmth: number;
  pattern: boolean;
  /** auffällig: großer Aufdruck, Logo, Neon … */
  loud: boolean;
  leather: 'black' | 'brown' | null;
}

/** So hat die KI das Outfit geplant (Bereich → Teil): mutige Stile aus Fotos und Worten sind dann kein Stilbruch */
export type Planned = Partial<Record<Slot, Wanted>>;

const clamp = (v: number) => Math.max(1, Math.min(5, v));
const hits = (re: RegExp, text: string) => Number(re.test(text));

const featuresOf = (type: GarmentType, text: string, hex = ''): StyleFeatures => features(`${type}|${hex}|${text}`);

const features = remember((key): StyleFeatures => {
  const [type, hex] = key.split('|') as [GarmentType, string];
  const text = key.slice(type.length + hex.length + 2);
  const base = GARMENTS[type];
  let leather: StyleFeatures['leather'] = null;
  const c = hex ? hexToHsl(hex) : null;
  if (c && (LEATHER_TYPES.includes(type) || (base.slot === 'accessory' && /leder|leather/i.test(text)))) {
    if (c.l < 0.2) leather = 'black';
    else if (c.h >= 10 && c.h <= 45 && c.s > 0.18 && c.l < 0.6) leather = 'brown';
  }
  return {
    formality: clamp(base.formality + hits(DRESSY, text) - hits(CASUAL, text)),
    warmth: clamp(base.warmth + hits(WARMER, text) - hits(LIGHTER, text)),
    pattern: PATTERN.test(text),
    loud: LOUD.test(text),
    leather,
  };
});

/** Der Shop liefert nur Name, Farbe und Stoff – daraus werden die Merkmale abgelesen. */
export function styleFeatures(p: Pick<Product, 'type' | 'name' | 'colorHex' | 'fabrics'>): StyleFeatures {
  return featuresOf(p.type, `${p.name.de} ${p.name.en} ${(p.fabrics ?? []).join(' ')}`, p.colorHex);
}

/** wie schick ein Teil ist: Shop-Teile bringen keinen echten Wert mit (immer 3), darum aus Art und Name ablesen */
export function formalityOf(p: Product): number {
  return p.source === 'channel3' ? styleFeatures(p).formality : p.formality;
}

/** Merkmale für den Vergleich zweier Teile: color = geplante Farbe, wenn das Teil sie hat; plan = wie schick es geplant war */
type PairFeatures = StyleFeatures & { color?: string; plan?: number };

/**
 * Bei einem Stil aus Fotos oder Worten gehören Muster-Mix, Farbblöcke und „Bandshirt zur Anzughose“ oft dazu (Davin
 * 24.12.: „Auch ausgefallene Stile muss die kennen“). Was die KI für ein Teil geplant hat, kostet es darum nichts mehr;
 * wie gut es zum Plan passt, zählt schon in pieceScore.
 */
function pairFeatures(p: Product, planned?: Planned): PairFeatures {
  const f = styleFeatures(p);
  const wanted = planned?.[p.slot];
  if (!wanted) return f;
  const plan = featuresOf(wanted.type, wanted.query);
  const colors = colorsInText(wanted.query);
  const color = colors.length && showsColor(p, colors) ? colors.join() : undefined;
  return { ...f, pattern: f.pattern && !plan.pattern, loud: f.loud && !plan.loud, plan: plan.formality, color };
}

/** Unterschied „schick zu lässig“ zweier Teile; einen Kontrast, den die KI selbst geplant hat, zählt er nicht mit */
function formalityBreak(a: PairFeatures, b: PairFeatures): number {
  const gap = Math.abs(a.formality - b.formality);
  const planned = Math.abs((a.plan ?? 0) - (b.plan ?? 0));
  return a.plan && b.plan && planned >= 2 ? gap - planned : gap;
}

/** genau diese zwei verschiedenen Farben hat die KI zusammen geplant */
const plannedColors = (a: PairFeatures, b: PairFeatures) => !!a.color && !!b.color && a.color !== b.color;

/** Wie gut passen zwei Teile zusammen? 0 = neutral, negativ = Stilbruch */
function pairPoints(a: Product, b: Product, fa: PairFeatures, fb: PairFeatures): number {
  let s = 0;
  const planned = plannedColors(fa, fb);
  if (!planned) {
    if (colorsClash(a.colorHex, b.colorHex)) s -= 4;
    else if (!isNeutralHex(a.colorHex) && !isNeutralHex(b.colorHex)) s += colorsTonal(a.colorHex, b.colorHex) ? 0.3 : -0.6;
  }
  if (fa.pattern && fb.pattern) s -= 2;
  if (fa.loud && fb.loud) s -= 1.5;
  if (fa.leather && fb.leather && fa.leather !== fb.leather && !planned) s -= 2.5;
  const gap = formalityBreak(fa, fb);
  if (gap >= 3) s -= 3;
  else if (gap === 2) s -= 0.3;
  // dicker Mantel zur kurzen Hose
  const shorts = a.type === 'shorts' || b.type === 'shorts';
  if (shorts && Math.max(a.slot === 'outer' ? fa.warmth : 0, b.slot === 'outer' ? fb.warmth : 0) >= 4) s -= 3;
  return s;
}

/** Was der Plan der KI für dieses Teil vorsieht (Art + Suchtext) */
export interface Wanted {
  type: GarmentType;
  query: string;
  /** Wunschpreis aus dem Budget (s. slotAim) */
  aimPrice?: number | null;
}

/** Wünsche der Person, die bei der Auswahl der Teile zählen */
type ScoreRequest = Pick<OutfitRequest, 'temperature'> & SizeWish;

/** Wie weit ist das Teil von „so schick wie geplant“ weg? 0 = genau wie geplant */
export function formalityGap(p: Product, wanted: Wanted): number {
  return Math.abs(styleFeatures(p).formality - featuresOf(wanted.type, wanted.query).formality);
}

const SHORTS = /\bshorts?\b(?![ -]?(?:sleeve|coat|jacket|mantel|jacke))|bermuda|kurze hose/i;
const wordList = (text: string) => text.toLowerCase().split(/[^a-zäöüß]+/);
/** kurze Stoffnamen, die einen Stil ausmachen */
const SHORT_WORD = /^(?:samt|cord|lack|netz|tüll|fell|camo|denim)$/;
/** Wörter aus dem Plan, die das Teil genauer beschreiben („Chelsea“, „Penny“, „Bundfalten“) */
const wordsOf = (query: string) =>
  wordList(query).filter(
    (w) => SHORT_WORD.test(w) || (w.length >= 5 && !/^(?:herren|damen|schwarz|braun|beige|creme|weiß|marine)/.test(w)),
  );
/** kurze Wörter nur am Wortanfang („lack“ steckt sonst in „black“) */
const inTitle = (title: string, w: string) =>
  SHORT_WORD.test(w) ? wordList(title).some((t) => t.startsWith(w)) : title.includes(w.slice(0, 7));

/**
 * Geschmack: was in den Einstellungen als Lieblings-Farbe oder -Marke steht, zählt voll (kam bis 24.12. nur bei der KI an,
 * nicht bei der Auswahl der Teile), Gelerntes je nachdem, wie oft es vorkam.
 */
function likes(p: Product, prefs: OutfitRequest['preferences'], taste: TasteProfile | null | undefined): number {
  const color = colorIdFromHex(p.colorHex) ?? '';
  const brand = p.brand.trim().toLowerCase();
  const learned = taste && taste.events >= 3 ? taste : null;
  const cap = (v: number) => Math.max(-1, Math.min(1, v));
  const likesColor = prefs?.likeColors?.includes(color) ? 1 : cap(learned?.colors[color] ?? 0);
  const likesBrand = prefs?.likeBrands?.some((b) => b.trim().toLowerCase() === brand) ? 2 : cap(learned?.brands[p.brand] ?? 0);
  return 0.4 * likesColor + 0.3 * likesBrand;
}

/** so viel zählt eine sicher vorhandene Größe: etwas weniger als „eine Stufe zu lässig“ oder die falsche Farbe */
const SIZE_SURE = 0.8;

/** Wie gut passt ein Treffer zu dem Teil, das die KI geplant hat, und zum Wetter? */
export function pieceScore(
  p: Product,
  wanted: Wanted,
  request: ScoreRequest,
  taste?: TasteProfile | null,
): number {
  const f = styleFeatures(p);
  const plan = featuresOf(wanted.type, wanted.query);
  let s = -formalityGap(p, wanted);
  if (p.type !== wanted.type) s -= 1;
  // die Farbe hat die KI für das ganze Outfit abgestimmt
  const colors = colorsInText(wanted.query);
  if (colors.length && !showsColor(p, colors)) s -= 1.5;
  // Muster oder großer Aufdruck, obwohl die KI ein ruhiges Teil geplant hat
  if (f.pattern && !plan.pattern) s -= 0.7;
  if (f.loud && !plan.loud) s -= 0.7;
  // … und umgekehrt: das geplante Muster fehlt
  if (plan.pattern && !f.pattern) s -= 0.7;
  const title = `${p.name.de} ${p.name.en}`.toLowerCase();
  // die Shop-Suche liefert kurze Hosen auch für „Hose“
  if (wanted.type !== 'shorts' && p.slot === 'bottom' && SHORTS.test(title)) s -= 3;
  s += 0.4 * Math.min(2, wordsOf(wanted.query).filter((w) => inTitle(title, w)).length);
  // nah am Budget (Davin 22.12.): halber oder doppelter Wunschpreis kostet so viel wie ein kleiner Stil-Unterschied
  // (trägt ein Teil fast das ganze Budget, wie die Uhr bei 450.000 €, zählt sein Preis stärker)
  if (wanted.aimPrice) {
    const weight = wanted.aimPrice > CLOTHES_MAX ? 3 : 0.6;
    s -= Math.min(1.5, weight * Math.abs(Math.log2(p.price / wanted.aimPrice)));
  }
  const t = request.temperature;
  if (t !== null && t !== undefined) {
    if (t >= 22 && f.warmth > plan.warmth) s -= 0.7;
    if (t < 12 && f.warmth < plan.warmth) s -= 0.7;
  }
  // sicher in der eigenen Größe da: vor Teilen, zu denen der Shop keine Größen nennt
  if (inSize(p, request)) s += SIZE_SURE;
  return s + likes(p, request.preferences, taste);
}

/**
 * Treffer einer Suche nach Stil ordnen, BEVOR die Fotos geprüft werden: so prüft die KI gleich die Teile, die zum
 * Plan passen (gleich viele Prüfungen). Die Reihenfolge des Shops zählt weiter mit.
 */
export function byStyle(
  list: Product[],
  wanted: Wanted,
  request: ScoreRequest,
  taste?: TasteProfile | null,
): Product[] {
  return list
    .map((p, rank) => ({ p, points: pieceScore(p, wanted, request, taste) - rank * 0.1 }))
    .sort((a, b) => b.points - a.points)
    .map(({ p }) => p);
}

export interface ComboSlot {
  slot: Slot;
  /** Kandidaten mit Einzelpunkten, die besten zuerst */
  list: { p: Product; points: number }[];
  /** darf wegfallen (Mütze, Accessoire), wenn es das Outfit schlechter macht */
  optional: boolean;
}

/** höchstens so viele Kombinationen durchrechnen (bleibt unter ca. 50 ms auf dem Handy) */
const MAX_COMBOS = 3000;
/** ein optionales Teil weglassen kostet so viel → es fällt nur bei einem echten Stilbruch weg */
const DROP_POINTS = -1.2;

/**
 * Preisklasse (Davin 24.12.: „nicht irgendwelche Billigsachen in ultra teuren Outfits“): wievielmal so teuer das teuerste
 * gekaufte Teil im Vergleich zum günstigsten ist, gemessen am üblichen Anteil seines Bereichs. Accessoires zählen nicht.
 */
export function priceSpread(items: Product[]): number {
  const levels = items.filter((p) => p.source !== 'own' && p.slot !== 'accessory').map((p) => p.price / SLOT_SHARE[p.slot]);
  return levels.length ? Math.max(...levels) / Math.min(...levels) : 1;
}

/**
 * Die beste Kombination aus geprüften Teilen. `fixed` = eigene Teile, die immer dabei sind.
 * Budget: Kombinationen im Budget gehen vor; darunter zählt, wie nah sie dran sind (floor).
 */
export function bestCombo(
  slots: ComboSlot[],
  fixed: Product[],
  money: { max?: number | null; floor?: number | null } = {},
  planned?: Planned,
): { items: Product[]; points: number } {
  const lists = slots.map((s) => ({ ...s, list: [...s.list] }));
  const count = () => lists.reduce((n, s) => n * (s.list.length + Number(s.optional)), 1);
  while (count() > MAX_COMBOS) {
    const longest = lists.reduce((a, b) => (b.list.length > a.list.length ? b : a));
    longest.list.pop();
  }
  const all = [...fixed, ...lists.flatMap((s) => s.list.map((c) => c.p))];
  const features = new Map(all.map((p) => [p, pairFeatures(p, planned)]));
  const pairs = new Map<Product, Map<Product, number>>();
  const pair = (a: Product, b: Product) => {
    const row = pairs.get(a) ?? new Map<Product, number>();
    pairs.set(a, row);
    let v = row.get(b);
    if (v === undefined) row.set(b, (v = pairPoints(a, b, features.get(a)!, features.get(b)!)));
    return v;
  };
  let best: { items: Product[]; points: number } = { items: [], points: -Infinity };
  const walk = (i: number, items: Product[], points: number, price: number) => {
    if (i === lists.length) {
      let total = points;
      if (money.max && price > money.max) total -= 6 + 6 * (price / money.max - 1);
      else if (money.floor && price < money.floor) total -= 5 * (1 - price / money.floor);
      // bis zum Vierfachen ist es dieselbe Preisklasse, jede weitere Verdopplung zählt so viel wie ein kleiner Stilfehler
      total -= 3 * Math.max(0, Math.log2(priceSpread(items)) - 2);
      if (total > best.points) best = { items: items.slice(fixed.length), points: total };
      return;
    }
    const { list, optional } = lists[i];
    for (const { p, points: own } of list) {
      if (items.includes(p) || items.some((x) => x.id === p.id)) continue;
      const together = items.reduce((sum, x) => sum + pair(x, p), 0);
      walk(i + 1, [...items, p], points + own + together, price + p.price);
    }
    if (optional || !list.length) walk(i + 1, items, points + (list.length ? DROP_POINTS : 0), price);
  };
  walk(0, [...fixed], 0, 0);
  return best;
}

/** Punkte eines Teils zusammen mit den anderen (zum Sortieren von Ersatz-Teilen, z. B. beim Budget-Anpassen) */
export function fitsWith(p: Product, others: Product[], planned?: Planned): number {
  const f = pairFeatures(p, planned);
  return others.reduce((sum, o) => sum + pairPoints(o, p, pairFeatures(o, planned), f), 0);
}

/** harte Stilbrüche eines Outfits (leer = stimmig); auch für Tests und die Messung alt gegen neu */
export function styleBreaks(items: Product[], planned?: Planned): string[] {
  const f = items.map((p) => pairFeatures(p, planned));
  const out: string[] = [];
  items.forEach((a, i) =>
    items.slice(i + 1).forEach((b, k) => {
      const j = i + 1 + k;
      const together = plannedColors(f[i], f[j]);
      if (!together && colorsClash(a.colorHex, b.colorHex)) out.push('farbe');
      if (!together && f[i].leather && f[j].leather && f[i].leather !== f[j].leather) out.push('leder');
      if (formalityBreak(f[i], f[j]) >= 3) out.push('schick');
    }),
  );
  if (f.filter((x) => x.pattern).length > 1) out.push('muster');
  if (f.filter((x) => x.loud).length > 1) out.push('laut');
  return out;
}

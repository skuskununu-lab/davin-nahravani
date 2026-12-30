/**
 * Stil-Regeln für echte Shop-Teile (Davin 22.12., Phase 7): kostenlos, ohne KI-Aufruf, direkt auf dem Handy.
 * Die KI plant das Outfit; hier wird aus den Treffern, deren Foto geprüft ist, die Kombination gewählt, die am besten
 * zusammenpasst: Farben, Muster, wie schick die Teile sind, Leder, Wetter, Budget, Geschmack.
 */
import { GARMENTS } from '@/data/garments';
import { brandKey, hasEffect, traitsIn, type StyleHint, type TraitId } from '@/data/traits';
import { RAIN_BAD, RAINPROOF } from '@/data/weatherWords';
import type { GarmentType, OutfitRequest, Product, Slot, TasteProfile } from '@/services/types';
import { colorsClash, colorsTonal, hexToHsl, isNeutralHex } from '@/utils/colorHarmony';
import { nichesInText } from '@/services/niches';
import { remember } from '@/utils/remember';

import { CLOTHES_MAX, SLOT_SHARE } from './budget';
import { inSize, type SizeWish } from './sizes';
import { colorIdsOf, colorMatch, colorsInText, showsColor } from './userRules';

const DRESSY =
  /anzug|\bsuit|tailor|smoking|tuxedo|business|bügelfrei|non.?iron|bundfalte|plissiert|pleated|seide|\bsilk|satin|kaschmir|cashmere|merino|lackleder|patent|doppelreih|double.?breasted|chesterfield/i;
const CASUAL =
  /jogg|sweat(?!er)|cargo|chino|destroyed|distressed|ripped|zerrissen|graphic|\bband (?:tee|t-?shirt)|aufdruck|slogan|logo|hoodie|kapuze|fleece|utility|baggy|parachute|running|\blauf|trail|track|training|\bgym|sport|\bcamo|nylon|trucker|chunky|platform|plateau|tactical|\btrek|wander|hiking|outdoor|regenjacke|\brain ?jacket|wasserdicht|waterproof|softshell|hardshell|funktions(?:jacke|hose)|kordelzug|tunnelzug|drawstring|gummibund|elasticated|schlupfhose/i;
const PATTERN =
  /karo|kariert|\bcheck|plaid|tartan|gestreift|streifen|strip(?:e|ed)|geblümt|blumen|floral|muster|pattern|print\b|bedruckt|leopard|zebra|animal|paisley|fair.?isle|argyle|hahnentritt|houndstooth|\bcamo|batik|tie.?dye|gepunktet|polka/i;
const LOUD = /graphic|\bband (?:tee|t-?shirt)|aufdruck|slogan|logo|statement|all.?over|neon|metallic|pailletten|sequin|glitzer|glitter/i;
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
  /** weit oder eng geschnitten; null = normal oder nicht bekannt */
  cut: 'wide' | 'slim' | null;
  /** Trainingsjacke, Jogginghose, Fleece … (Schuhe zählen nicht: Sneaker gehen auch zum Sakko) */
  sporty: boolean;
  /** Sakko, Pumps, Bundfalte, Seide, Kaschmir … */
  fine: boolean;
  denim: boolean;
}

/** So hat die KI das Outfit geplant (Bereich → Teil): mutige Stile aus Fotos und Worten sind dann kein Stilbruch */
export type Planned = Partial<Record<Slot, Wanted>>;

const cutOf = (traits: TraitId[]): StyleFeatures['cut'] =>
  traits.includes('oversized') === traits.includes('slim') ? null : traits.includes('slim') ? 'slim' : 'wide';
const clamp = (v: number) => Math.max(1, Math.min(5, v));

const featuresOf = (type: GarmentType, text: string, hex = '', seen: TraitId[] = []): StyleFeatures =>
  features(`${type}|${hex}|${seen.join(',')}|${text}`);

const features = remember((key): StyleFeatures => {
  const [type, hex, traits] = key.split('|') as [GarmentType, string, string];
  const text = key.slice(type.length + hex.length + traits.length + 3);
  const seen = traits ? (traits.split(',') as TraitId[]) : [];
  const base = GARMENTS[type];
  let leather: StyleFeatures['leather'] = null;
  const c = hex ? hexToHsl(hex) : null;
  if (c && (LEATHER_TYPES.includes(type) || (base.slot === 'accessory' && /leder|leather/i.test(text)))) {
    if (c.l < 0.2) leather = 'black';
    else if (c.h >= 10 && c.h <= 45 && c.s > 0.18 && c.l < 0.6) leather = 'brown';
  }
  const all = [...traitsIn(text), ...seen];
  const dressy = DRESSY.test(text) || hasEffect(seen, 'dressy');
  return {
    formality: clamp(base.formality + Number(dressy) - Number(CASUAL.test(text) || hasEffect(seen, 'casual'))),
    warmth: clamp(
      base.warmth +
        Number(WARMER.test(text) || hasEffect(seen, 'warmer')) -
        Number(LIGHTER.test(text) || hasEffect(seen, 'lighter')),
    ),
    pattern: PATTERN.test(text) || hasEffect(seen, 'pattern'),
    loud: LOUD.test(text) || hasEffect(seen, 'loud'),
    leather,
    cut: cutOf(all),
    sporty: base.slot !== 'shoes' && all.includes('sporty'),
    fine: dressy || type === 'blazer' || type === 'heels',
    denim: base.slot !== 'shoes' && (type === 'jeans' || all.includes('denim')),
  };
});

/** Der Shop liefert Name, Farbe, Stoff und Bild-Beschreibungen – daraus werden die Merkmale abgelesen. */
export function styleFeatures(p: Pick<Product, 'type' | 'name' | 'colorHex' | 'fabrics' | 'seen'>): StyleFeatures {
  return featuresOf(p.type, `${p.name.de} ${p.name.en} ${(p.fabrics ?? []).join(' ')}`, p.colorHex, p.seen);
}

/** Merkmale eines Teils aus Name, Stoff und Bild-Beschreibung */
export const traitsOf = (p: Product): TraitId[] => [
  ...new Set([...traitsIn(`${p.name.de} ${p.name.en} ${(p.fabrics ?? []).join(' ')}`), ...(p.seen ?? [])]),
];

/** macht ein Teil lässiger oder schicker */
const setsMood = (t: TraitId) => t === 'oversized' || hasEffect([t], 'casual') || hasEffect([t], 'dressy');

/** wie schick ein Teil ist: Shop-Teile bringen keinen echten Wert mit (immer 3), darum aus Art und Name ablesen */
export function formalityOf(p: Product): number {
  return p.source === 'channel3' ? styleFeatures(p).formality : p.formality;
}

/**
 * Bei eigenen Teilen gilt, wie schick und warm der Scan sie eingetragen hat (Jogginghose = sportlich, obwohl „Hose“ sonst
 * eher schick ist). Steht dort nur der übliche Wert der Art, sagen Name und Merkmale mehr.
 */
export function wornFeatures(p: Product): StyleFeatures {
  const f = styleFeatures(p);
  if (p.source !== 'own') return f;
  const usual = GARMENTS[p.type];
  return {
    ...f,
    formality: p.formality === usual.formality ? f.formality : p.formality,
    warmth: p.warmth === usual.warmth ? f.warmth : p.warmth,
  };
}

/** Merkmale für den Vergleich zweier Teile: color = geplante Farbe, wenn das Teil sie hat; plan = wie das Teil geplant war */
type PairFeatures = StyleFeatures & { color?: string; plan?: StyleFeatures; calm?: boolean };

/**
 * Bei einem Stil aus Fotos oder Worten gehören Muster-Mix, Farbblöcke und „Bandshirt zur Anzughose“ oft dazu (Davin
 * 24.12.: „Auch ausgefallene Stile muss die kennen“). Was die KI für ein Teil geplant hat, kostet es darum nichts mehr;
 * wie gut es zum Plan passt, zählt schon in pieceScore.
 */
function pairFeatures(p: Product, planned?: Planned): PairFeatures {
  const f = wornFeatures(p);
  // ein eigenes Teil ist genau so geplant, wie es ist: die KI hat das Outfit darum herum gebaut
  if (p.source === 'own' && planned) {
    const calm = Object.values(planned).some((w) => w.calm);
    return { ...f, plan: f, calm, color: calm ? undefined : colorIdsOf(p)[0] };
  }
  const wanted = planned?.[p.slot];
  if (!wanted) return f;
  const plan = featuresOf(wanted.type, wanted.query);
  if (wanted.calm) return { ...f, plan, calm: true };
  const colors = colorsInText(wanted.query);
  const color = colors.length && showsColor(p, colors) ? colors.join() : undefined;
  return { ...f, pattern: f.pattern && !plan.pattern, loud: f.loud && !plan.loud, plan, color };
}

/** Unterschied „schick zu lässig“ zweier Teile; einen Kontrast, den die KI selbst geplant hat, zählt er nicht mit */
function formalityBreak(a: PairFeatures, b: PairFeatures): number {
  const gap = Math.abs(a.formality - b.formality);
  const planned = a.plan && b.plan && !a.calm ? Math.abs(a.plan.formality - b.plan.formality) : 0;
  return planned >= 2 ? gap - planned : gap;
}

/** Trainingsjacke zum Sakko oder zur Seidenbluse: sieht nach Zufall aus, außer die KI hat es genau so geplant */
function sportBreak(a: PairFeatures, b: PairFeatures): boolean {
  const mixes = (x: StyleFeatures, y: StyleFeatures) => (x.sporty && y.fine) || (x.fine && y.sporty);
  return mixes(a, b) && !(a.plan && b.plan && mixes(a.plan, b.plan));
}

/** genau diese zwei verschiedenen Farben hat die KI zusammen geplant */
const plannedColors = (a: PairFeatures, b: PairFeatures) => !!a.color && !!b.color && a.color !== b.color;

/** harte Stilbrüche zwischen zwei Teilen: ein Outfit mit zwei davon wird nicht gezeigt (s. isBroken in fulfill.ts) */
function pairBreaks(a: Product, b: Product, fa: PairFeatures, fb: PairFeatures): string[] {
  // zwei eigene Teile hat die Person selbst so gewählt
  if (a.source === 'own' && b.source === 'own') return [];
  const together = plannedColors(fa, fb);
  const out: string[] = [];
  if (!together && colorsClash(a.colorHex, b.colorHex)) out.push('farbe');
  if (!together && fa.leather && fb.leather && fa.leather !== fb.leather) out.push('leder');
  if (sportBreak(fa, fb)) out.push('sport');
  else if (formalityBreak(fa, fb) >= 3) out.push('schick');
  if (fa.pattern && fb.pattern) out.push('muster');
  if (fa.loud && fb.loud) out.push('laut');
  return out;
}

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
  // ein auffälliges Teil je Outfit reicht
  else if (!(fa.pattern && fb.pattern) && ((fa.pattern && fb.loud) || (fa.loud && fb.pattern))) s -= 1;
  if (fa.leather && fb.leather && fa.leather !== fb.leather && !planned) s -= 2.5;
  const gap = formalityBreak(fa, fb);
  if (gap >= 3) s -= 3;
  else if (sportBreak(fa, fb)) s -= 2;
  else if (gap === 2) s -= 0.3;
  // Schnitte: weit braucht schmal oder normal dazu, eng zu eng genauso (Davin 25.12.: „Passen Schnitte und Proportionen?“)
  const both = (test: (f: StyleFeatures) => unknown) => test(fa) && test(fb) && !(fa.plan && fb.plan && test(fa.plan) && test(fb.plan));
  if ([a.slot, b.slot].sort().join() === 'bottom,top' && (both((f) => f.cut === 'wide') || both((f) => f.cut === 'slim'))) s -= 0.7;
  // Jeansjacke zur Jeans, wenn es nicht so geplant ist
  if (both((f) => f.denim)) s -= 0.7;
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
  /** was der gewählte Stil mag und was nicht (Stil-Sammlung) */
  style?: StyleHint;
  /** der Stil kommt aus Fotos oder eigenen Worten */
  exactStyle?: boolean;
  /** nur Knöpfe getippt: Muster-Mix, beißende Farben und „schick zu lässig“ sind auch dann ein Stilbruch, wenn die KI sie plant */
  calm?: boolean;
}

/** Wünsche der Person, die bei der Auswahl der Teile zählen */
type ScoreRequest = Pick<OutfitRequest, 'temperature'> & Partial<Pick<OutfitRequest, 'rain'>> & SizeWish;

/** Wie weit ist das Teil von „so schick wie geplant“ weg? 0 = genau wie geplant */
export function formalityGap(p: Product, wanted: Wanted): number {
  return Math.abs(styleFeatures(p).formality - featuresOf(wanted.type, wanted.query).formality);
}

const SHORTS = /\bshorts?\b(?![ -]?(?:sleeve|coat|jacket|mantel|jacke))|bermuda|kurze hose/i;
const wordList = (text: string) => text.toLowerCase().split(/[^a-zäöüß]+/);
/** kurze Wörter, die einen Stil ausmachen */
const SHORT_WORD = /^(?:samt|cord|lack|netz|tüll|fell|camo|denim|wool|polo|knit|moto)$/;
/** sagt nur, was für ein Teil es ist: steht in fast jedem Namen */
const KIND_WORD =
  /^(?:herren|damen|women|jackets?|trousers|pants|jeans|shirts?|sweaters?|pullover|jumper|hoodies?|sneakers?|trainers|boots?|shoes?|loafers?|heels|pumps|skirts?|shorts|blazer|watch|jewellery|scarf|beanie)$/;
/** Wörter aus dem Plan, die das Teil genauer beschreiben („Chelsea“, „biker“, „Bundfalten“); Farben zählen extra */
const wordsOf = (query: string) =>
  wordList(query).filter((w) => SHORT_WORD.test(w) || (w.length >= 5 && !KIND_WORD.test(w) && !colorsInText(w).length));
/** kurze Wörter nur am Wortanfang („lack“ steckt sonst in „black“) */
const inTitle = (title: string, w: string) =>
  SHORT_WORD.test(w) ? wordList(title).some((t) => t.startsWith(w)) : title.includes(w.slice(0, 7));

/**
 * Geschmack: was in den Einstellungen als Lieblings-Farbe oder -Marke steht, zählt voll (kam bis 24.12. nur bei der KI an,
 * nicht bei der Auswahl der Teile), Gelerntes je nachdem, wie oft es vorkam.
 */
function likes(
  p: Product,
  prefs: OutfitRequest['preferences'],
  taste: TasteProfile | null | undefined,
  { style, exactStyle }: Pick<Wanted, 'style' | 'exactStyle'>,
): number {
  const color = colorIdsOf(p)[0] ?? '';
  const brand = p.brand.trim().toLowerCase();
  // Fotos und eigene Worte sagen genau, was gewünscht ist: Gelerntes zieht dann nicht in eine andere Richtung (Davin 25.12.)
  const learned = taste && taste.events >= 3 && !exactStyle ? taste : null;
  const cap = (v: number) => Math.max(-1, Math.min(1, v));
  const likesColor = prefs?.likeColors?.includes(color) ? 1 : cap(learned?.colors[color] ?? 0);
  const likesBrand = prefs?.likeBrands?.some((b) => b.trim().toLowerCase() === brand) ? 2 : cap(learned?.brands[p.brand] ?? 0);
  // Lieblings-Richtung (Vintage, Workwear …) laut Name und Marke; ein für diese Runde gewählter Stil geht vor
  const niches = learned && !style ? nichesInText(`${p.name.de} ${p.name.en} ${brand}`) : [];
  const likesNiche = Math.max(0, ...niches.map((n) => cap(learned?.niches?.[n] ?? 0)));
  // Schnitte, Stoffe und Muster aus dem Stil-Profil (weite Hosen, Leder …)
  const likesTrait = Math.max(0, ...traitsOf(p).map((t) => cap(learned?.traits?.[t] ?? 0)));
  return 0.4 * likesColor + 0.3 * likesBrand + 0.3 * likesNiche + 0.3 * likesTrait;
}

/**
 * Passt das Teil zum gewählten Stil? Typisches zählt ein wenig, Unpassendes mehr – aber weniger als die falsche Farbe.
 * Was die KI selbst geplant hat (asked), ist nie unpassend; Muster und Aufdruck bringen ohne Plan keine Punkte.
 */
function stylePoints(p: Product, has: TraitId[], asked: TraitId[], style: StyleHint): number {
  const calm = (t: TraitId) => !hasEffect([t], 'pattern') && !hasEffect([t], 'loud');
  const typical = has.filter((t) => style.typical.includes(t) && calm(t)).length;
  const wrong = has.filter((t) => style.avoid.includes(t) && !asked.includes(t)).length;
  const brand = style.brands.includes(brandKey(p.brand));
  return 0.25 * Math.min(2, typical) + (brand ? 0.3 : 0) - 0.6 * Math.min(2, wrong);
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
  const has = traitsOf(p);
  const gap = formalityGap(p, wanted);
  // Baggy, zerrissen, Satin …: was den Stil aus Fotos oder Worten ausmacht, ist nicht „zu lässig“ oder „zu schick“
  const meant = gap === 1 && wanted.exactStyle && has.some((t) => wanted.style?.typical.includes(t) && setsMood(t));
  let s = meant ? 0 : -gap;
  if (p.type !== wanted.type) s -= 1;
  // die Farbe hat die KI für das ganze Outfit abgestimmt
  const colors = colorsInText(wanted.query);
  if (colors.length) s -= [1.5, 0.4, 0][colorMatch(p, colors)];
  // Muster oder großer Aufdruck, obwohl die KI ein ruhiges Teil geplant hat
  if (f.pattern && !plan.pattern) s -= 0.7;
  if (f.loud && !plan.loud) s -= 0.7;
  // … und umgekehrt: das geplante Muster fehlt
  if (plan.pattern && !f.pattern) s -= 0.7;
  // die Schnitte hat die KI für das ganze Outfit abgestimmt: enge statt weiter Hose macht eine andere Silhouette
  if (plan.cut && f.cut && plan.cut !== f.cut) s -= 1.5;
  else if (plan.cut === 'wide' && !f.cut) s -= 0.3;
  else if (f.cut && /\b(?:straight|regular|gerade)/i.test(wanted.query)) s -= 0.5;
  if (f.sporty && !plan.sporty) s -= 1.5;
  const title = `${p.name.de} ${p.name.en}`.toLowerCase();
  // die Shop-Suche liefert kurze Hosen auch für „Hose“
  if (wanted.type !== 'shorts' && p.slot === 'bottom' && SHORTS.test(title)) s -= 3;
  // geplante Einzelheiten, im Namen wörtlich oder als Merkmal (geplant „Nietenjacke“, im Shop „Studded Jacket“)
  const asked = traitsIn(wanted.query);
  const words = wordsOf(wanted.query).filter((w) => !traitsIn(w).length && inTitle(title, w)).length;
  const details = words + asked.filter((t) => has.includes(t)).length;
  // Stil aus Fotos oder eigenen Worten (Davin 25.12.: „soll schon im gleichen Stil sein“): Nieten, Fransen, Wildleder …
  // machen ihn aus und gehen vor Preis, Größen-Angabe und Shop-Reihenfolge
  s += wanted.exactStyle ? Math.min(3, details) : 0.4 * Math.min(2, details);
  if (wanted.style) s += stylePoints(p, has, asked, wanted.style);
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
  // bei Regen: Schuhe, die ihn vertragen, und eine Jacke, die ihn abhält (Davin 27.12.)
  if (request.rain && (p.slot === 'shoes' || p.slot === 'outer')) {
    if (RAIN_BAD.test(title) && !RAIN_BAD.test(wanted.query)) s -= 1;
    else if (p.slot === 'outer' && RAINPROOF.test(title)) s += 0.5;
  }
  // sicher in der eigenen Größe da: vor Teilen, zu denen der Shop keine Größen nennt
  if (inSize(p, request)) s += SIZE_SURE;
  return s + likes(p, request.preferences, taste, wanted);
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
/** ein harter Stilbruch wiegt so viel wie „über dem Budget“: beides wird nicht gezeigt */
const BREAK_POINTS = 3;
/** Davin 26.12., „das gesamte Outfit bewerten“: jedes Teil, das zum gewünschten Stil fehlt (s. styledPieces) */
const STYLE_MISSING = 2;

/**
 * Preisklasse (Davin 24.12.: „nicht irgendwelche Billigsachen in ultra teuren Outfits“): wievielmal so teuer das teuerste
 * gekaufte Teil im Vergleich zum günstigsten ist, gemessen am üblichen Anteil seines Bereichs. Accessoires zählen nicht.
 */
export function priceSpread(items: Product[]): number {
  const levels = items.filter((p) => p.source !== 'own' && p.slot !== 'accessory').map((p) => p.price / SLOT_SHARE[p.slot]);
  return levels.length ? Math.max(...levels) / Math.min(...levels) : 1;
}

/** so viele verschiedene kräftige Farben hat das Outfit; was die KI in dieser Farbe geplant hat, zählt nicht */
function accents(items: Product[], features: Map<Product, PairFeatures>): number {
  const strong = items.filter((p) => !isNeutralHex(p.colorHex) && !features.get(p)?.color);
  return strong.filter((p, i) => strong.findIndex((o) => colorsTonal(o.colorHex, p.colorHex)) === i).length;
}

/** zeigt das Teil etwas Typisches vom gewünschten Stil (bei Goth Spitze, Samt, Leder …)? */
function showsStyle(p: Product, planned?: Planned): boolean {
  const style = Object.values(planned ?? {}).find((w) => w.style)?.style;
  return !!style && (style.brands.includes(brandKey(p.brand)) || traitsOf(p).some((t) => style.typical.includes(t)));
}

/** So viele Teile sollen den Stil zeigen: zwei, oder so viele, wie die KI so geplant hat */
function styledPieces(planned?: Planned): number {
  const wanted = Object.values(planned ?? {}).filter((w) => traitsIn(w.query).some((t) => w.style?.typical.includes(t)));
  return Math.min(2, wanted.length);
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
  const wantStyled = styledPieces(planned);
  const pairs = new Map<Product, Map<Product, number>>();
  const breakPoints = (a: Product, b: Product) => BREAK_POINTS * pairBreaks(a, b, features.get(a)!, features.get(b)!).length;
  const pair = (a: Product, b: Product) => {
    const row = pairs.get(a) ?? new Map<Product, number>();
    pairs.set(a, row);
    let v = row.get(b);
    if (v === undefined) row.set(b, (v = pairPoints(a, b, features.get(a)!, features.get(b)!) - breakPoints(a, b)));
    return v;
  };
  const styled = new Map(all.map((p) => [p, showsStyle(p, planned)]));
  let best: { items: Product[]; points: number } = { items: [], points: -Infinity };
  const walk = (i: number, items: Product[], points: number, price: number) => {
    if (i === lists.length) {
      let total = points;
      if (money.max && price > money.max) total -= 6 + 6 * (price / money.max - 1);
      else if (money.floor && price < money.floor) total -= 5 * (1 - price / money.floor);
      // bis zum Vierfachen ist es dieselbe Preisklasse, jede weitere Verdopplung zählt so viel wie ein kleiner Stilfehler
      total -= 3 * Math.max(0, Math.log2(priceSpread(items)) - 2);
      total -= 1.5 * Math.max(0, accents(items, features) - 2);
      total -= STYLE_MISSING * Math.max(0, wantStyled - items.filter((p) => styled.get(p)).length);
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

/**
 * Note für das ganze Outfit (Davin 25.12., Phase 5): im Schnitt je Teil, wie gut es zum Plan der KI, zum Wetter und zu den
 * anderen Teilen passt. Um 0 = wie geplant, darunter weicht es ab. Preis, Größe und No-Go-Farben prüft fulfill.ts extra,
 * die gleicht keine Note aus.
 */
export function lookGrade(items: Product[], plan: Planned, temperature: number | null): number {
  const points = items.map((p, i) => {
    const wanted = plan[p.slot];
    return (p.source !== 'own' && wanted ? pieceScore(p, wanted, { temperature }) : 0) + fitsWith(p, items.slice(0, i), plan);
  });
  return points.reduce((a, b) => a + b, 0) / Math.max(1, items.length);
}

/** harte Stilbrüche eines Outfits (leer = stimmig); auch für Tests und die Messung alt gegen neu */
export function styleBreaks(items: Product[], planned?: Planned): string[] {
  const f = items.map((p) => pairFeatures(p, planned));
  return items.flatMap((a, i) => items.slice(i + 1).flatMap((b, k) => pairBreaks(a, b, f[i], f[i + 1 + k])));
}

/**
 * Zwei Teile, die die App selbst kombiniert, auch wenn beide aus dem Schrank sind: Stilbrüche und Punkte (0 = passt gut)
 */
export function fitTogether(a: Product, b: Product): { breaks: string[]; points: number } {
  const [fx, fy] = [pairFeatures(a), pairFeatures(b)];
  const [x, y] = [a, b].map((p) => (p.source === 'own' ? { ...p, source: 'demo' as const } : p));
  return { breaks: pairBreaks(x, y, fx, fy), points: pairPoints(x, y, fx, fy) };
}

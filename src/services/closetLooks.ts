/**
 * Wie viele Outfits ergibt ein Teil mit dem eigenen Schrank? (Davin 26.12., Phase 5 und 6)
 * Läuft nur auf dem Gerät, ohne KI-Aufruf, mit denselben Stil-Regeln wie die Outfit-Suche (products/styleScore.ts).
 *
 * Gezählt wird ein Outfit nur, wenn es vollständig ist (Oberteil, Hose oder Rock, Schuhe) und wirklich zusammenpasst:
 * kein Stilbruch, stimmige Farben, passende Schnitte, ein gemeinsamer Anlass und ein Wetter, bei dem man alles tragen kann.
 * Dasselbe Oberteil mit derselben Hose zählt nur einmal, mit den Schuhen, die am besten passen.
 */
import { fitTogether, wornFeatures } from '@/services/products/styleScore';
import { colorIdsOf, hitsNoGoColor } from '@/services/products/userRules';
import type { Product, Slot, StyleId, Preferences } from '@/services/types';
import { harmonyScore } from '@/utils/colorHarmony';

/** so viele Schönheitsfehler darf ein Outfit zusammen haben (ein harter Stilbruch schließt es immer aus) */
const MIN_POINTS = -1;
/** kein gemeinsamer Stil oder Anlass: für sich noch kein Fehler, mehrere davon schon */
const APART = -0.4;

/** so viel schlechter darf ein Outfit durch eine Jacke, Mütze oder Tasche höchstens werden, damit sie noch dazu passt */
const EXTRA_LOSS = 0.3;

/** nah verwandte Stile passen zusammen: Old Money zu Klassisch, Streetwear zu Sportlich, Minimal zu beidem */
const WORLDS: Record<StyleId, string[]> = {
  ...{ oldmoney: ['smart'], classic: ['smart'], smartcasual: ['smart'], boho: ['smart'], minimal: ['smart', 'street'] },
  ...{ streetwear: ['street'], sporty: ['street'], avantgarde: ['street'] },
};
const worlds = (p: Product) => p.styles.flatMap((s) => WORLDS[s] ?? []);
const share = (a: string[], b: string[]) => !a.length || !b.length || a.some((x) => b.includes(x));

const SPORT = /running|\blauf|\bgym\b|workout|yoga/i;
/** Jogginghose oder Laufshorts tragen nur lässige Teile mit: kein Hemd, kein feiner Pullover, keine Stiefel */
function sportsOnly(a: Product, b: Product): boolean {
  if (a.slot !== 'bottom' || !(wornFeatures(a).sporty || SPORT.test(`${a.name.de} ${a.name.en}`))) return false;
  return wornFeatures(b).formality >= 3 || b.type === 'shirt';
}

/** Punkte zweier Teile zusammen; -Infinity = passt nicht. Jedes Paar wird nur einmal gerechnet. */
const known = new WeakMap<Product, WeakMap<Product, number>>();
function pairOf(a: Product, b: Product): number {
  let row = known.get(a);
  if (!row) known.set(a, (row = new WeakMap()));
  let points = row.get(b);
  if (points === undefined) {
    const { breaks, points: style } = fitTogether(a, b);
    points =
      breaks.length || sportsOnly(a, b) || sportsOnly(b, a)
        ? -Infinity
        : style + (share(worlds(a), worlds(b)) ? 0 : APART) + (share(a.occasions, b.occasions) ? 0 : APART);
    row.set(b, points);
  }
  return points;
}

/** bei welchen Temperaturen (°C) trägt man das Teil? */
function weatherOf(p: Product): [number, number] {
  const { warmth } = wornFeatures(p);
  if (p.type === 'shorts') return [18, 50];
  if (p.type === 'beanie' || p.type === 'scarf') return [-30, 10];
  if (p.slot === 'outer') return warmth >= 5 ? [-30, 10] : warmth === 4 ? [-30, 14] : warmth === 3 ? [0, 20] : [8, 24];
  if (p.slot === 'top') return [-30, warmth >= 5 ? 10 : warmth === 4 ? 16 : warmth === 3 ? 23 : 50];
  if (p.slot === 'bottom' || p.type === 'boots') return [-30, warmth >= 5 ? 10 : warmth === 4 ? 18 : 50];
  return [-30, 50];
}

/** Punkte eines Outfits, oder null, wenn es nicht wirklich zusammenpasst */
function rate(items: Product[]): number | null {
  let points = 0;
  for (let i = 1; i < items.length; i++) for (let k = 0; k < i; k++) points += pairOf(items[k], items[i]);
  if (points <= MIN_POINTS || harmonyScore(items.map((p) => p.colorHex)) < 0) return null;
  const weather = items.map(weatherOf);
  if (Math.max(...weather.map(([from]) => from)) >= Math.min(...weather.map(([, to]) => to))) return null;
  return points;
}

const apart = (a: Product, b: Product) => Math.abs(wornFeatures(a).formality - wornFeatures(b).formality);

/** zwischen gleich guten Teilen: das mit demselben Stil und ähnlich schick, z. B. Laufschuhe zur Jogginghose */
const nearness = (p: Product, items: Product[]) =>
  items.reduce((sum, x) => sum + (p.styles.some((s) => x.styles.includes(s)) ? 1 : 0) - apart(p, x), 0);

/** das Teil, mit dem das Outfit am besten wird (null = keins passt) */
function best(pool: Product[], items: Product[]): Product | null {
  const fits = pool.flatMap((p) => {
    const points = rate([...items, p]);
    return points === null ? [] : [{ p, points, near: nearness(p, items) }];
  });
  return fits.length ? fits.reduce((a, b) => ((b.points - a.points || b.near - a.near) > 0 ? b : a)).p : null;
}

const of = (closet: Product[], slot: Slot) => closet.filter((p) => p.slot === slot);

interface Look {
  items: Product[];
  points: number;
}

/** Oberteil + Hose/Rock + die Schuhe, die am besten dazu passen */
function basics(tops: Product[], bottoms: Product[], shoes: Product[]): Look[] {
  return tops.flatMap((top) =>
    bottoms.flatMap((bottom) => {
      const shoe = rate([top, bottom]) === null ? null : best(shoes, [top, bottom]);
      return shoe ? [{ items: [top, bottom, shoe], points: rate([top, bottom, shoe])! }] : [];
    }),
  );
}

/** zwei gleiche schwarze T-Shirts ergeben kein zweites Outfit */
const sameKind = (p: Product) => [p.type, colorIdsOf(p)[0], ...(p.seen ?? [])].join('/');
const kindOf = (look: Look, slot: Slot) => sameKind(look.items.find((p) => p.slot === slot)!);

/** die stimmigsten zuerst; was gleich gut ist, wechselt sich ab (nicht achtmal dasselbe T-Shirt hintereinander) */
const REPEAT = 0.5;

/** jedes Outfit, bei dem `differs` neu ist, einmal */
function pick(looks: Look[], differs: Slot[]): Product[][] {
  const used = new Map<string, number>();
  const count = (l: Look) => l.items.reduce((sum, p) => sum + (used.get(p.id) ?? 0), 0);
  const keyOf = (l: Look) => differs.map((slot) => kindOf(l, slot)).join('|');
  const out: Product[][] = [];
  let open = [...looks];
  while (open.length) {
    const next = open.reduce((a, b) => (b.points - REPEAT * count(b) > a.points - REPEAT * count(a) ? b : a));
    out.push(next.items);
    next.items.forEach((p) => used.set(p.id, (used.get(p.id) ?? 0) + 1));
    const key = keyOf(next);
    open = open.filter((l) => keyOf(l) !== key);
  }
  return out;
}

const counted = new WeakMap<Product[], Look[]>();
function own(closet: Product[]): Look[] {
  let looks = counted.get(closet);
  if (!looks) counted.set(closet, (looks = basics(of(closet, 'top'), of(closet, 'bottom'), of(closet, 'shoes'))));
  return looks;
}

/** die Outfits, die `countCloset` zählt, die stimmigsten zuerst */
export const closetLooks = (closet: Product[]): Product[][] => pick(own(closet), ['top', 'bottom']);

/** so viele verschiedene Outfits gibt der Schrank allein her: jede stimmige Verbindung aus Oberteil und Hose/Rock einmal */
export const countCloset = (closet: Product[]): number =>
  new Set(own(closet).map((l) => `${kindOf(l, 'top')}|${kindOf(l, 'bottom')}`)).size;

/**
 * Alle neuen Outfits aus diesem Teil und dem Schrank, die stimmigsten zuerst. In jedem steckt ein anderes eigenes
 * Hauptteil: zu einem Oberteil jedes Mal eine andere Hose, sonst jedes Mal ein anderes Oberteil. Neue Schuhe zu zwölf
 * Oberteilen mit sieben Hosen wären sonst rechnerisch 84 Outfits, von denen sich viele kaum unterscheiden.
 */
export function looksWith(piece: Product, closet: Product[]): Product[][] {
  const mine = closet.filter((p) => p.id !== piece.id);
  if (piece.slot === 'top') return pick(basics([piece], of(mine, 'bottom'), of(mine, 'shoes')), ['bottom']);
  if (piece.slot === 'bottom') return pick(basics(of(mine, 'top'), [piece], of(mine, 'shoes')), ['top']);
  if (piece.slot === 'shoes') return pick(basics(of(mine, 'top'), of(mine, 'bottom'), [piece]), ['top']);
  // Jacke, Mütze, Accessoire: gehört zu einem Outfit aus dem Schrank, wenn es dadurch nicht schlechter wird
  const looks = own(closet).flatMap((l) => {
    const points = rate([...l.items, piece]);
    return points === null || points < l.points - EXTRA_LOSS ? [] : [{ items: [...l.items, piece], points }];
  });
  return pick(looks, ['top']);
}

/** was dem Schrank für ein vollständiges Outfit noch fehlt */
export const missingFor = (closet: Product[]): Slot[] =>
  (['top', 'bottom', 'shoes'] as Slot[]).filter((slot) => !closet.some((p) => p.slot === slot));

/** Outfits mit diesem Teil; null = im Schrank fehlt noch etwas, dann gibt es keine Zahl zu zeigen */
export function closetMatch(piece: Product, closet: Product[]): Product[][] | null {
  if (missingFor(closet).some((slot) => slot !== piece.slot)) return null;
  return looksWith(piece, closet);
}

let last: { wardrobe: Product[]; colors: string; types: string; closet: Product[] } | null = null;
/** der Schrank ohne No-Go-Farben und „trage ich nie“; solange sich nichts ändert dieselbe Liste, damit nichts doppelt rechnet */
export function closetFor(wardrobe: Product[], prefs: Preferences): Product[] {
  const colors = prefs.avoidColors.join();
  const types = (prefs.avoidTypes ?? []).join();
  if (last?.wardrobe !== wardrobe || last.colors !== colors || last.types !== types) {
    const closet = wardrobe.filter(
      (p) => !prefs.avoidTypes?.includes(p.type) && !hitsNoGoColor({ ...p, source: 'demo' }, prefs.avoidColors),
    );
    last = { wardrobe, colors, types, closet };
  }
  return last.closet;
}

/** für die Anzeige: ein Accessoire aus dem Schrank dazu, wenn es zu jedem Teil passt */
export function withAccessory(items: Product[], closet: Product[]): Product[] {
  if (items.some((p) => p.slot === 'accessory')) return items;
  const near = of(closet, 'accessory').filter((a) => items.every((p) => apart(a, p) <= 1));
  const extra = best(near, items);
  return extra && rate([...items, extra])! >= rate(items)! ? [...items, extra] : items;
}

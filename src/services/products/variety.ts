/**
 * Abwechslung beim Tauschen (Davin 27.12.: unter den ersten vier Schuhen höchstens einer je Marke und „nicht vier nahezu
 * identische weiße Sneaker mit leicht verändertem Logo“). Zuerst zählt, wie gut ein Teil zum Outfit passt (Punkte aus
 * engine.ts). Erst danach zählt, ob es anders ist als die Teile daneben: ein unpassendes rückt nie nur deshalb nach vorn.
 * Ohne KI und ohne Suche: Marke, Art, Farbe, Material und Form stehen in den Angaben der Shops.
 */
import type { Product } from '@/services/types';
import { remember } from '@/utils/remember';

import { sameArticle, sameBrand, samePiece } from './samePiece';
import { traitsOf } from './styleScore';
import { colorIdsOf } from './userRules';

/** ein Teil mit seinen Punkten (s. pieceScore): 1 Punkt ist etwa eine andere Art oder eine Stufe zu lässig */
export interface Rated {
  p: Product;
  points: number;
  /** Abzug, der nur die Reihenfolge ändert (schon gezeigt, schräg fotografiert), nicht, ob das Teil zum Outfit passt */
  later?: number;
  /** gerade erst geprüft („Weitere Schuhe prüfen“): steht vorn, aber nie als zweites seiner Marke vor einer anderen Marke */
  fresh?: boolean;
}

/** so viele Teile davor zählen: vier nebeneinander sollen verschieden sein */
const NEAR = 3;
const SAME_BRAND = 2.5;
/** gleiche Art, dazu gleiche Farbe, dazu gleiche Form und gleiches Material */
const SAME_TYPE = 0.4;
const SAME_COLOR = 0.6;
const SAME_SHAPE = 0.5;
/** mehr zählt Vielfalt nie: was so viel schlechter passt als das beste übrige Teil, rückt nicht wegen seiner Marke nach vorn */
const VARIETY_MAX = 3;
/** mehr, als alles andere zusammen ausmacht */
const FRESH = 20;
/** dasselbe Modell in einer anderen Farbe steht hinter allen anderen Modellen */
const SAME_MODEL = 2;
/** so viele Plätze werden gemischt, danach zählt nur noch, wie gut ein Teil passt (hält das Handy schnell) */
const MIXED = 40;

/** Formen, an denen man zwei Teile derselben Art auf den ersten Blick unterscheidet */
const SHOE_SHAPES: RegExp[] = [
  /chelsea/,
  /lace.?up|schnür|derby|oxford|brogue|budapester|stringat|lacets/,
  /combat|military|biker|motorrad|engineer/,
  /hiking|trek|wander|mountain/,
  /high.?top|\bhi\b|\bhigh\b|\bmid\b/,
  /runner|running|\brun\b|\blauf|jogger/,
  /retro|vintage|terrace|\bgum\b/,
  /platform|plateau|chunky|\blug/,
  /slip.?on|slipper|espadrille/,
  /penny/,
  /tassel|quaste|bommel/,
  /horsebit|\bbit\b|trense|morsetto/,
  /driver|driving|mo[ck]+as+in/,
  /\bmule|clog/,
  /stiletto|kitten|slingback|ballerina|mary.?jane/,
  /block.?heel|blockabsatz/,
];
const CLOTHES_SHAPES: RegExp[] = [
  /roll.?neck|turtle|rollkragen|mock.?neck|stehkragen/,
  /\bpolo/,
  /v.?neck|v.?ausschnitt/,
  /cardigan|strickjacke/,
  /\bzip|troyer/,
  /short.?sleeve|kurzarm/,
  /bomber|blouson|harrington/,
  /trucker|jeansjacke/,
  /parka/,
  /trench|\bmac\b/,
  /pea.?coat|caban/,
  /duffle/,
  /overshirt|shirt.?jacket|shacket/,
  /straight|gerade/,
  /tapered|carrot|karotte/,
  /chino/,
  /jogg|sweatpant/,
];
const MATERIALS =
  /canvas|mesh|knit|strick|nubu[ck]k?|suede|wildleder|velours|leather|leder|cashmere|kaschmir|merino|\bwool|wolle|cotton|baumwolle|linen|leinen/g;

/** Form, Muster und Material laut Name und Shop-Angaben; leer = nichts Besonderes genannt */
const shapeText = remember((key): string => {
  const [slot, text] = key.toLowerCase().split('|');
  const shapes = (slot === 'shoes' ? SHOE_SHAPES : CLOTHES_SHAPES).map((re, i) => (re.test(text) ? i : -1)).filter((i) => i >= 0);
  return [...shapes, ...new Set(text.match(MATERIALS) ?? [])].join();
});
const shapeOf = (p: Product) =>
  `${shapeText(`${p.slot}|${`${p.name.de} ${p.name.en} ${(p.fabrics ?? []).join(' ')}`.replace(/\|/g, ' ')}`)}|${traitsOf(p).join()}`;

/** nennt der Shop keine Farbe, gilt sie als gleich: Unbekanntes ist keine Abwechslung */
const sameColor = (a: Product, b: Product) => {
  const [x, y] = [colorIdsOf(a)[0], colorIdsOf(b)[0]];
  return !x || !y || x === y;
};

/** Wie ähnlich sehen sich zwei Teile? 0 = andere Art … 1,5 = gleiche Art, Farbe, Form und gleiches Material */
export function lookAlike(a: Product, b: Product): number {
  if (a.type !== b.type) return 0;
  return SAME_TYPE + (sameColor(a, b) ? SAME_COLOR : 0) + (shapeOf(a) === shapeOf(b) ? SAME_SHAPE : 0);
}

const tooClose = (p: Product, q: Product) => Math.min(VARIETY_MAX, (sameBrand(p, q) ? SAME_BRAND : 0) + lookAlike(p, q));

/**
 * Das Beste zuerst, aber abwechslungsreich: vier nebeneinander haben verschiedene Marken, solange genug passende da sind.
 * `beside` = steht schon in der Liste, `now` = das jetzige Teil im Outfit: es kommt selbst nie vor, und seine Marke rückt
 * nach hinten. Dasselbe Teil von einem anderen Shop steht nur einmal da.
 */
export function varied(list: Rated[], beside: Product[] = [], now?: Product): Product[] {
  const there = now ? [now, ...beside] : beside;
  const left = list
    .filter(({ p }) => !there.some((q) => sameArticle(p, q)))
    .map(({ p, points, later = 0, fresh = false }) => ({
      p,
      points,
      fresh,
      later: later + (there.some((q) => samePiece(p, q)) ? SAME_MODEL : 0),
      brandThere: there.some((q) => sameBrand(p, q)),
      close: Math.max(0, ...beside.map((q) => tooClose(p, q))),
    }))
    .sort((a, b) => b.points - a.points);
  const out: Product[] = [];
  while (left.length && out.length < MIXED) {
    const near = out.slice(-NEAR);
    // `left` steht nach Punkten: gemessen am besten, das noch da ist. Sonst käme ein zweites Paar derselben Marke, obwohl
    // eine andere Marke fast genauso gut passt wie dieses (Prüfung am Mac 27.12.: zweimal Khaite, dahinter Fendi)
    const fits = left[0].points - VARIETY_MAX;
    const other = left.filter(({ p, points, fresh }) => (fresh || points >= fits) && !near.some((q) => sameBrand(p, q)));
    const newBrand = other.filter(({ brandThere, fresh }) => fresh || !brandThere);
    const pool = [newBrand, other, left].find((l) => l.length)!;
    const worth = (r: (typeof left)[number]) =>
      r.points +
      (r.fresh ? FRESH : 0) -
      r.later -
      Math.max(r.close, now && sameBrand(r.p, now) ? SAME_BRAND : 0, ...near.map((q) => tooClose(r.p, q)));
    const best = pool.reduce((a, b) => (worth(b) > worth(a) ? b : a));
    left.splice(left.indexOf(best), 1);
    out.push(best.p);
    for (let i = left.length - 1; i >= 0; i--) {
      if (sameArticle(left[i].p, best.p)) left.splice(i, 1);
      else if (samePiece(left[i].p, best.p)) left[i].later += SAME_MODEL;
    }
  }
  return [...out, ...left.map(({ p }) => p)];
}

/** Von jeder Marke erst höchstens `max` Teile, dann der Rest; sonst bleibt die Reihenfolge */
export function mixBrands(list: Product[], max: number, taken: Product[] = []): Product[] {
  const first: Product[] = [];
  const rest: Product[] = [];
  list.forEach((p) => ([...taken, ...first].filter((q) => sameBrand(p, q)).length < max ? first : rest).push(p));
  return [...first, ...rest];
}

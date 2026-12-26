/**
 * Was die Person im Chat haben will, steckt in jedem Outfit (Davin 25.12.: „wenn man mit der KI redet und eine Lederjacke
 * haben möchte, dann schlägt er auch Sachen vor, die nicht den Wünschen entsprechen“). Liest alle Nachrichten der Person,
 * die älteste zuerst: ein Wunsch gilt weiter, bis sie ihn ändert oder ablehnt. Kostenlos, ohne KI.
 */
import { COLORS } from '@/data/catalog';
import { FABRICS, fabricMatch, fabricsInText, type FabricId } from '@/data/fabrics';
import { GARMENTS } from '@/data/garments';
import { hasEffect, traitsIn, type TraitId } from '@/data/traits';
import { shopText } from '@/services/products/shopText';
import { colorMatch, colorsInText } from '@/services/products/userRules';
import type { GarmentType, OutfitRequest, Product, Slot } from '@/services/types';

import type { OutfitPlan, PlanPiece } from './plan';
import type { StylistRequestBody } from './protocol';

export interface Wish {
  slot: Slot;
  /** fehlt bei „Schuhe“: dann ist jede Art recht */
  type?: GarmentType;
  /** genauere Art aus KINDS, z. B. „biker“ */
  kind?: string;
  fabrics: FabricId[];
  colors: string[];
  traits: TraitId[];
  /** Worte der Person, z. B. „schwarze Lederjacke“ */
  said: string;
  /** neu oder geändert in der neuesten Nachricht */
  now?: boolean;
}

/** ein Wort, das ein Teil nennt (auch zusammengesetzt: „Glattlederjacke“); das erste passende zählt */
const HEADS: [RegExp, GarmentType | Slot][] = [
  [/(?:strickjacken?|cardigans?)$/, 'sweater'],
  [/(?:hemdjacken?|overshirts?|shackets?)$/, 'jacket'],
  [/(?:jacken?|jackets?|westen?|vests?|gilets?)$|^(?:parkas?|blousons?|bomber|anoraks?|windbreakers?)$/, 'jacket'],
  [/(?:mantel|mäntel|coats?)$/, 'coat'],
  [/(?:blazers?|sakkos?|jacketts?)$/, 'blazer'],
  [/(?:hood(?:ies?|y)|kapuzenpull\w*)$/, 'hoodie'],
  [/(?:pullover|pullis?|sweaters?|sweatshirts?|jumpers?|turtlenecks?|rollkragen)$/, 'sweater'],
  [/(?:hemd|hemden|blusen?|blouses?)$/, 'shirt'],
  [/(?:t-?shirts?|tees?|poloshirts?|polos?|tanktops?|longsleeves?)$/, 'tshirt'],
  [/(?:shirts?|oberteile?|^tops?)$/, 'top'],
  [/^(?:shorts|bermudas?)$|shorts$/, 'shorts'],
  [/jeans(?:hosen?)?$/, 'jeans'],
  [/(?:hosen?|pants|trousers|chinos?|leggings?|joggers?)$/, 'trousers'],
  [
    /^(?:(?:mini|midi|maxi|falten|leder|jeans|cord|woll|strick|plissee|satin|bleistift|wickel|karo)-?)?rock$|röcken?$|skirts?$/,
    'skirt',
  ],
  [/(?:sneakers?|turnschuhe?n?|trainers)$/, 'sneakers'],
  [/(?:stiefeln?|stiefelette?n?|boots?|booties)$/, 'boots'],
  [/(?:loafers?|mokassins?|slippers?)$/, 'loafers'],
  [/(?:pumps|heels|stilettos?|absatzschuhe?n?)$/, 'heels'],
  [/(?<!hand)schuhe?n?$|shoes?$/, 'shoes'],
  [/(?:^caps?|basecaps?|kappen?)$/, 'cap'],
  [/(?:mützen?|beanies?)$/, 'beanie'],
  [/(?:^bucket|fischerhut)$/, 'bucket'],
  [/(?:taschen?|^bags?|handbags?|rucks[aä]cke?|backpacks?|clutch)$/, 'bag'],
  [/(?:schals?|^scar(?:f|ves))$/, 'scarf'],
  [/(?:gürtel|^belts?)$/, 'belt'],
  [/(?:sonnenbrillen?|sunglasses)$/, 'sunglasses'],
  [/(?:(?<!eti)ketten?|armb[aä]nd(?:er)?|ohrringe?|schmuck|necklaces?|bracelets?|earrings?|jewell?e?ry)$/, 'jewelry'],
  [/(?:uhr|uhren|^watch(?:es)?|wristwatch)$/, 'watch'],
];

interface Kind {
  of: GarmentType[];
  /** so sagt es die Person */
  re: RegExp;
  /** so heißt es in der Suche */
  noun: string;
  /** so heißt es in Produktnamen (fehlt = steht dort oft nicht, dann ist es nur ein Suchwort) */
  is?: RegExp;
}
const KINDS: Record<string, Kind> = {
  biker: { of: ['jacket'], re: /biker|motorrad|perfecto/, noun: 'biker jacket', is: /biker|moto|perfecto|racer|rider/ },
  bomber: {
    of: ['jacket'],
    re: /bomber|blouson|flieger|ma-?1/,
    noun: 'bomber jacket',
    is: /bomber|blouson|flieger|flight|aviator|ma-?1/,
  },
  varsity: { of: ['jacket'], re: /college|varsity|baseball/, noun: 'varsity jacket', is: /college|varsity|baseball|letterman/ },
  puffer: {
    of: ['jacket', 'coat'],
    re: /daunen|puffer|stepp|\bdown\b/,
    noun: 'puffer jacket',
    is: /daunen|puff|stepp|\bdown\b|quilt|padded|wattier/,
  },
  overshirt: {
    of: ['jacket'],
    re: /overshirt|shacket|hemdjacke/,
    noun: 'overshirt',
    is: /over.?shirt|shacket|hemdjacke|shirt jacket|überhemd/,
  },
  parka: { of: ['jacket'], re: /parka/, noun: 'parka', is: /parka/ },
  rain: {
    of: ['jacket'],
    re: /regen|rain|windbreaker|windjacke|anorak/,
    noun: 'rain jacket',
    is: /regen|rain|wind|anorak|shell|water|wasser/,
  },
  vest: { of: ['jacket'], re: /weste|\bvest|gilet/, noun: 'vest', is: /weste|vest|gilet|bodywarmer/ },
  trench: { of: ['coat'], re: /trench/, noun: 'trench coat', is: /trench/ },
  cardigan: { of: ['sweater'], re: /cardigan|strickjacke/, noun: 'cardigan', is: /cardigan|strickjacke/ },
  turtleneck: {
    of: ['sweater'],
    re: /rollkragen|turtle|roll.?neck/,
    noun: 'turtleneck sweater',
    is: /rollkragen|turtle|roll.?neck|polo.?neck/,
  },
  sweatshirt: { of: ['sweater'], re: /sweatshirt/, noun: 'sweatshirt', is: /sweat/ },
  polo: { of: ['tshirt', 'shirt'], re: /polo/, noun: 'polo shirt', is: /polo/ },
  tank: { of: ['tshirt'], re: /tank/, noun: 'tank top', is: /tank|ärmellos|sleeveless|trägertop/ },
  cargo: { of: ['trousers', 'shorts', 'jeans'], re: /cargo/, noun: 'cargo pants', is: /cargo/ },
  jogger: {
    of: ['trousers'],
    re: /jogg|sweatpants|trainingshose|track ?pants/,
    noun: 'sweatpants',
    is: /jogg|sweat|track|training/,
  },
  chino: { of: ['trousers'], re: /chino/, noun: 'chinos', is: /chino/ },
  leggings: { of: ['trousers'], re: /legging/, noun: 'leggings', is: /legging/ },
  dress: { of: ['trousers'], re: /anzughose|stoffhose|bundfaltenhose|dress pants|suit pants/, noun: 'tailored trousers' },
  chelsea: { of: ['boots'], re: /chelsea/, noun: 'Chelsea boots', is: /chelsea/ },
  cowboy: { of: ['boots'], re: /cowboy|western/, noun: 'cowboy boots', is: /cowboy|western/ },
  laceup: { of: ['boots'], re: /schnür|combat|lace.?up/, noun: 'lace-up boots', is: /schnür|combat|lace|military|martens/ },
};

/** Merkmale, die zum Wunsch gehören, und ihr Wort in der Suche. Material und Art stehen schon in fabrics und kind. */
const TRAIT_WORDS: Partial<Record<TraitId, string>> = {
  striped: 'striped',
  checked: 'checked',
  floral: 'floral',
  animal: 'leopard print',
  camo: 'camouflage',
  graphic: 'graphic print',
  studded: 'studded',
  embroidered: 'embroidered',
  fringe: 'fringed',
  ripped: 'ripped',
  flared: 'flared',
  platform: 'platform',
  chunky: 'chunky',
  cable: 'cable knit',
  pleated: 'pleated',
  cropped: 'cropped',
  oversized: 'oversized',
  slim: 'slim fit',
};
/** diese stehen in fast jedem Produktnamen oder in den Merkmalen des Shops: ohne sie ist es das falsche Teil */
const isSure = (id: TraitId) => hasEffect([id], 'pattern') || ['graphic', 'studded', 'ripped', 'flared', 'platform'].includes(id);

const SENTENCE = /(?<=[.!?;\n])\s*/;
const JOINT = /(\s*,\s*|\s+(?:und|aber|sondern|oder|and|but|or)\s+)/;
const NOT = /^(?:kein\w*|ohne|nie|niemals|nicht|weder|hasse|no|never|not|without|hate|don'?t)$/;
/** „nicht so teuer“ lehnt nichts ab */
const NOT_VERY = /\b(?:nicht|not)\s+(?:so|zu|nur|allzu|too|that|only)\b/g;
/** „da ist ja keine Lederjacke dabei“ heißt: sie will eine */
const MISSING =
  /\b(?:fehlt|fehlen|dabei|drin|sehe|gezeigt|gefunden|missing)\b|\bwo\s+(?:ist|sind|bleibt)\b|\b(?:ist|sind|war|waren|hat|hatte|haben|is|are|was|were|has|see)\b.*\b(?:kein\w*|no|not)\b/;
const REFUSES = /\b(?:soll\w*|will|möchte|darf|bitte|brauch\w*|want|should|please|need)\b/;
/** „die Lederjacke gefällt mir nicht“, „Jacke weg“ */
const DISLIKED =
  /\bnicht\s+mehr\b|\b(?:gefäll\w*|mag|passt|passen|will|möchte|like|want)\b.*\b(?:nicht|not)\b|\b(?:weg|raus|entfern\w*|hässlich|ugly|remove)\b/;
const INSTEAD = /^(?:statt|anstatt|anstelle|instead)$/;
const OWNED = /^(?:mein|dies|eigen|unser)(?:e|en|em|er|es)?$|^(?:my|these|this|own)$/;
const HAS = /\b(?:ich|i)\s+(?:habe?|besitze|trage|have|own|wear)\b(?!.*\b(?:gern\w*|like|love)\b)/;
/** Frage zu einem Teil, kein Wunsch: „Passt eine Lederjacke dazu?“ */
const ADVICE = /\b(?:pass(?:t|en)|hältst|findest|würde|wäre|goes?|match|think|would)\b/;
const RESET =
  /\b(?:ganz|komplett|etwas|was|something|completely)\s+(?:was\s+|etwas\s+)?(?:ander|neu|else|different|new)|\bvergiss\b|\bvon vorne\b|\bstart over\b|\bforget\b/;
/** gilt fürs ganze Outfit, nicht für das gewünschte Teil */
const WHOLE = /\b(?:alles|outfits?|komplett|ganze\w*|rest|sonst|insgesamt|farben|everything|whole|all|colou?rs)\b/;
const ALSO = /\b(?:auch|oder|egal|also|too|or|fine)\b/;
/** hier endet, was zu einem Teil gehört */
const EDGE =
  /^(?:mit|in|im|zu|zum|zur|für|von|aus|auf|an|am|eine?[nrms]?|de[rnms]|die|das|dazu|ohne|statt|anstatt|lieber|eher|gerne?|bitte|möchte|will|hätte|brauche|suche|ich|mir|auch|noch|nur|als|mal|with|an?|the|for|to|of|want|like|need|some|please|rather|instead|wear|outfits?|looks?)$/;
const CUT_AFTER = /^(?:mit|zu|zum|zur|für|die|der|das|damit|with|for|to|that|which)$/;

// („mit weißen Sneakern“)
const headOf = (word: string) => HEADS.find(([re]) => re.test(word) || re.test(word.replace(/n$/, '')))?.[1];
const unique = <T>(list: T[]) => [...new Set(list)];

/** Farben, Stoffe und Merkmale, die ein Stück Text nennt */
function detailsIn(text: string): Pick<Wish, 'fabrics' | 'colors' | 'traits'> {
  const denim = /jeans-?(?=jacke|hemd|weste|rock|mantel)/.test(text);
  return {
    // („Sweatshirt“ ist eine Art, kein Stoff)
    fabrics: unique([...fabricsInText(text).filter((f) => f !== 'sweat'), ...(denim ? (['denim'] as const) : [])]),
    colors: colorsInText(text.replace(/\bjeans\b/g, ' ')),
    traits: traitsIn(text).filter((id) => TRAIT_WORDS[id]),
  };
}
const saysSomething = (d: Pick<Wish, 'fabrics' | 'colors' | 'traits'>) =>
  !!(d.fabrics.length || d.colors.length || d.traits.length);

const SLOTS: string[] = ['outer', 'top', 'bottom', 'shoes', 'head', 'accessory'];

/** Welche Teile will die Person? `said` = alle ihre Nachrichten, die älteste zuerst. Je Bereich gilt der letzte Wunsch. */
export function wishesIn(said: string[]): Wish[] {
  let wishes: Wish[] = [];
  let last: Wish | undefined;
  const put = (wish: Wish) => {
    wishes = [...wishes.filter((w) => w.slot !== wish.slot), wish];
    last = wish;
  };
  const drop = (slot: Slot, type?: GarmentType) => {
    wishes = wishes.filter((w) => w.slot !== slot || (type && w.type && w.type !== type));
    if (last && !wishes.includes(last)) last = undefined;
  };
  for (const message of said) {
    // so, wie die Person es geschrieben hat („schwarze Lederjacke“)
    const written = (phrase: string) => {
      const at = message.toLowerCase().indexOf(phrase);
      return at < 0 ? phrase : message.slice(at, at + phrase.length);
    };
    const text = message.toLowerCase().replace(/\d\s*uhr\b|wie\s?viel\s+uhr/g, ' ');
    if (RESET.test(text)) [wishes, last] = [[], undefined];
    for (const sentence of text.split(SENTENCE)) {
      const parts = sentence.split(JOINT);
      let refusedBefore = false;
      const slotsHere = new Set<Slot>();
      for (let i = 0; i < parts.length; i += 2) {
        const joint = parts[i - 1]?.trim();
        const clause = parts[i].replace(NOT_VERY, ' ');
        const words = clause
          .split(/\s+/)
          .map((w) => w.replace(/^[^a-zäöüß0-9]+|[^a-zäöüß0-9]+$/g, ''))
          .filter(Boolean);
        const found = words.flatMap((w, at) => {
          const head = headOf(w);
          // „punk rock“ ist Musik, „Jacke mit großen Taschen“ keine Tasche
          if (!head || (w === 'rock' && /^(?:punk|hard|indie|glam|folk)$/.test(words[at - 1] ?? ''))) return [];
          if (/taschen$/.test(w) && words.slice(0, at).some(headOf)) return [];
          return [{ at, head }];
        });
        const alone = words.filter((w) => !EDGE.test(w)).length <= 1;
        const missing = MISSING.test(clause) && !REFUSES.test(clause);
        if (!found.length) {
          const d = detailsIn(clause);
          if (last && saysSomething(d) && !WHOLE.test(clause)) {
            if (words.some((w) => NOT.test(w))) {
              put({
                ...last,
                colors: last.colors.filter((c) => !d.colors.includes(c)),
                traits: last.traits.filter((x) => !d.traits.includes(x)),
              });
            } else if (words.length <= 8) put(merge(last, d, ALSO.test(clause)));
          }
          continue;
        }
        let refused = false;
        found.forEach(({ at, head }, n) => {
          const from = n ? found[n - 1].at + 1 : 0;
          let start = at;
          while (
            start > from &&
            at - start < 4 &&
            !EDGE.test(words[start - 1]) &&
            !NOT.test(words[start - 1]) &&
            !OWNED.test(words[start - 1])
          )
            start--;
          const before = words.slice(from, at);
          const next = found[n + 1]?.at ?? words.length;
          const rest = words.slice(at + 1, Math.min(next, at + 7));
          const cut = rest.findIndex((w) => CUT_AFTER.test(w));
          const after = found[n + 1] && !/^(?:aus|in|from|of)$/.test(rest[0] ?? '') ? [] : cut < 0 ? rest : rest.slice(0, cut);
          const phrase = words.slice(start, at + 1).join(' ');
          const slot = SLOTS.includes(head) ? (head as Slot) : GARMENTS[head as GarmentType].slot;
          let type = SLOTS.includes(head) ? undefined : (head as GarmentType);
          if (type === 'trousers' && /^kurze/.test(words[at - 1] ?? '')) type = 'shorts';

          if (before.some((w) => INSTEAD.test(w)) && at - before.findIndex((w) => INSTEAD.test(w)) - from <= 4)
            return drop(slot, type);
          const inherits = refusedBefore && !n && (joint === 'oder' || joint === 'or' || alone);
          const no = (before.some((w) => NOT.test(w)) || DISLIKED.test(clause) || inherits) && !missing;
          if (no) {
            refused = true;
            return drop(slot, type);
          }
          if (before.slice(-3).some((w) => OWNED.test(w)) || HAS.test(clause)) return;
          if (sentence.includes('?') && ADVICE.test(sentence)) return;
          // „Lederjacke oder Jeansjacke“: die erste zählt
          if ((joint === 'oder' || joint === 'or') && slotsHere.has(slot)) return;

          const details = detailsIn(`${phrase} ${after.join(' ')}`);
          const kind = type && Object.keys(KINDS).find((k) => KINDS[k].of.includes(type) && KINDS[k].re.test(phrase));
          const known = wishes.find((w) => w.slot === slot);
          const general =
            !kind &&
            (!type ||
              ((head === 'jacket' || head === 'trousers') && /^(?:jacken?|jackets?|hosen?|pants|trousers)$/.test(words[at])));
          if (general) {
            // „die Jacke ist zu dunkel“, „andere Schuhe“: kein neuer Wunsch; „die Jacke lieber in Braun“ ändert den alten
            if (known && saysSomething(details)) return put(merge(known, details, ALSO.test(clause)));
            const vague =
              !type ||
              /^(?:de[rnms]|die|das|the)$/.test(words[start - 1] ?? '') ||
              /\b(?:ander|neu|other|another|different|new)/.test(phrase);
            if (known || (vague && !saysSomething(details))) return;
          }
          const wish: Wish = { slot, ...(type && { type }), ...(kind && { kind }), ...details, said: written(phrase) };
          // dieselbe Art noch einmal genannt: was vorher dazu gesagt wurde, gilt weiter
          const same =
            known &&
            known.type === type &&
            (!kind || known.kind === kind) &&
            details.fabrics.every((f) => known.fabrics.includes(f));
          put(
            same
              ? { ...merge(known, details, false), said: phrase.length > known.said.length ? written(phrase) : known.said }
              : wish,
          );
          slotsHere.add(slot);
        });
        refusedBefore = refused;
      }
    }
  }
  return wishes;
}

/** Wünsche aus „Weitere Wünsche“ und dem ganzen Chat, die zu dieser Anfrage passen. No-Go-Farben gehen immer vor. */
export function chatWishes(body: Pick<StylistRequestBody, 'message' | 'history'>, request: OutfitRequest): Wish[] {
  const said = [request.extra ?? '', ...(body.history ?? []).filter((m) => m.role === 'user').map((m) => m.text)];
  const before = wishesIn(said).map((w) => JSON.stringify(w));
  return wishesIn([...said, body.message ?? ''])
    .filter((w) => !w.type || GARMENTS[w.type].audiences.includes(request.gender))
    .map((w) => ({
      ...w,
      ...(!before.includes(JSON.stringify(w)) && { now: true }),
      colors: w.colors.filter((c) => !request.preferences?.avoidColors?.includes(c)),
    }));
}

/** neue Angaben zu einem Wunsch: sie ersetzen die alten, mit „auch“ kommen sie dazu */
function merge(wish: Wish, d: Pick<Wish, 'fabrics' | 'colors' | 'traits'>, also: boolean): Wish {
  const pick = <T>(old: T[], now: T[]) => (!now.length ? old : also ? unique([...old, ...now]) : now);
  return {
    ...wish,
    fabrics: pick(wish.fabrics, d.fabrics),
    colors: pick(wish.colors, d.colors),
    traits: unique([...wish.traits, ...d.traits]),
  };
}

/** Rau- und Kunstleder nur, wenn die Person es sagt: wer „Lederjacke“ schreibt, meint glattes, echtes Leder */
const NOT_SMOOTH: FabricId[] = ['suede', 'nubuck', 'fauxleather'];
/** steht das im Material und kein Leder im Namen, ist nur der Besatz aus Leder („Bomber Jacket“ aus Kaschmir mit Lederkante) */
const OUTSIDE: FabricId[] = ['cashmere', 'wool', 'mohair', 'vicuna', 'tweed', 'denim', 'corduroy'];
function madeOf(own: FabricId[], wanted: FabricId[], name = ''): boolean {
  if (!wanted.length) return true;
  const trim =
    wanted.includes('leather') &&
    !fabricsInText(name).includes('leather') &&
    own.some((f) => OUTSIDE.includes(f) && !wanted.includes(f));
  if (trim) return false;
  const other = own.filter((f) => NOT_SMOOTH.includes(f) && !wanted.includes(f));
  if (wanted.some((f) => f === 'leather' || NOT_SMOOTH.includes(f)) && other.length) return false;
  return fabricMatch(own, wanted) === 2;
}

/** Was am Produkt anders ist als gewünscht, das Wichtigste zählt am meisten (0 = genau so) */
function misses(p: Product, wish: Wish): number {
  const name = `${p.name.de} ${p.name.en}`;
  const is = wish.kind ? KINDS[wish.kind]?.is : undefined;
  const fabrics = unique([...p.fabrics, ...fabricsInText(name), ...(p.type === 'jeans' ? (['denim'] as const) : [])]);
  const traits = [...traitsIn(name), ...(p.seen ?? [])];
  return (
    (madeOf(fabrics, wish.fabrics, name) ? 0 : 4) +
    (is && !is.test(name.toLowerCase()) ? 2 : 0) +
    (wish.colors.length && !colorMatch(p, wish.colors) ? 2 : 0) +
    wish.traits.filter((id) => isSure(id) && !traits.includes(id)).length
  );
}

/** Ist das Produkt so, wie die Person es will? */
export const meets = (p: Product, wish: Wish): boolean => (!wish.type || p.type === wish.type) && !misses(p, wish);

/** so viele bleiben mindestens, damit eins davon ein gutes Foto hat */
const ENOUGH = 6;
/** Genau so gibt es das Teil gerade nicht: aus diesen Treffern die ähnlichsten derselben Art */
export function closest(list: Product[], wish: Wish): Product[] {
  const rated = list
    .filter((p) => !wish.type || p.type === wish.type)
    .map((p) => ({ p, off: misses(p, wish) }))
    .sort((a, b) => a.off - b.off);
  const limit = rated[Math.min(ENOUGH, rated.length) - 1]?.off ?? 0;
  return rated.filter((r) => r.off <= limit).map((r) => r.p);
}

/** Suchtext für genau dieses Teil, z. B. „men's black leather biker jacket“ */
export function wishText(wish: Wish, gender: OutfitRequest['gender'], type = wish.type): string {
  const noun = (wish.kind && KINDS[wish.kind]?.noun) || (type ? GARMENTS[type].name.en.toLowerCase().split(' / ')[0] : wish.slot);
  const wide = wish.slot === 'bottom' ? 'wide leg' : 'oversized';
  return shopText(
    gender,
    [
      ...wish.colors.map((c) => COLORS[c]?.name.en.toLowerCase()),
      ...wish.traits.map((id) => (id === 'oversized' ? wide : TRAIT_WORDS[id])),
      ...wish.fabrics.filter((f) => f !== 'denim' || type !== 'jeans').map((f) => FABRICS[f].name.en.toLowerCase()),
      noun,
    ]
      .filter(Boolean)
      .join(' '),
  );
}

/** Steht das gewünschte Teil schon so im Plan der KI? Dann bleibt ihr Suchtext (er passt zum Rest des Outfits). */
function plannedRight(piece: PlanPiece, wish: Wish): boolean {
  if (wish.type && piece.type !== wish.type) return false;
  const text = piece.query.toLowerCase();
  const kind = wish.kind ? KINDS[wish.kind] : undefined;
  if (kind && !(kind.is ?? kind.re).test(text) && !text.includes(kind.noun.toLowerCase())) return false;
  const denim = piece.type === 'jeans' ? (['denim'] as const) : [];
  if (!madeOf([...fabricsInText(text), ...denim], wish.fabrics)) return false;
  if (wish.colors.length && !colorsInText(text).some((c) => wish.colors.includes(c))) return false;
  return wish.traits.filter(isSure).every((id) => traitsIn(text).includes(id));
}

/** die Wünsche, die in den Plänen stecken */
export const wishesOf = (plans: OutfitPlan[]): Wish[] =>
  plans
    .flatMap((plan) => plan.pieces.flatMap((p) => p.must ?? []))
    .filter((w, i, all) => all.findIndex((x) => x.slot === w.slot) === i);

/** Jedes gewünschte Teil kommt in jedes Outfit, auch wenn die KI es vergessen oder anders geplant hat */
export function withWishes(
  plans: OutfitPlan[],
  wishes: Wish[],
  request: OutfitRequest,
  wardrobe: Product[] = [],
  /** Teile der Outfits, über die gesprochen wird: was die KI davon behält, bleibt, außer der Wunsch ist neu */
  shown: Product[] = [],
): OutfitPlan[] {
  if (!wishes.length) return plans;
  return plans.map((plan) => {
    const pieces = [...plan.pieces];
    wishes.forEach((must) => {
      const at = pieces.findIndex((p) => p.slot === must.slot);
      const old = pieces[at];
      const own = old?.ownItemId && wardrobe.find((p) => p.id === old.ownItemId);
      if (own && meets(own, must)) return;
      const kept = old?.ownItemId && shown.find((p) => p.id === old.ownItemId);
      if (kept && (!must.now || meets(kept, must))) return;
      // „weiße Schuhe“ ohne Art: die Art aus dem Plan bleibt
      const type = must.type ?? old?.type;
      if (!type) return;
      const right = old && !old.ownItemId && plannedRight(old, must);
      const piece: PlanPiece = {
        ...(right ? old : { slot: must.slot, type, query: wishText(must, request.gender, type) }),
        maxPrice: null,
        ...(must.slot === 'accessory' && { wished: true }),
        must,
      };
      if (at < 0) pieces.push(piece);
      else pieces[at] = piece;
    });
    return { ...plan, pieces };
  });
}

/**
 * Feste Regeln, die aus einer Chat-Nachricht herausgelesen werden.
 *
 * Diese Regeln gelten IMMER – mit und ohne echte KI. So kann die KI
 * z. B. nie ein Damen-Outfit schicken, wenn du "Herren" schreibst, und
 * nie über dein Budget gehen, wenn du "300 €" schreibst.
 */
import type { Audience, ClothingSize, GarmentType, Product } from '@/services/types';

export type BudgetIntent = { kind: 'amount'; amount: number; perItem: boolean } | { kind: 'clear' };

const PER_ITEM = /\b(pro|je)\s+(teil|stück|stueck|artikel|item|kleidungsstück)\b|\bper\s+(item|piece)\b|\beach\b/i;
const NO_BUDGET =
  /(egal\s+was\s+es\s+kostet|kein(e|en)?\s+(budget|preislimit|limit)|preis\s+(ist\s+)?egal|budget\s+(ist\s+)?egal|no\s+budget|price\s+doesn'?t\s+matter)/i;

/** "1.500" / "1 500" / "1500,00" → 1500 */
function toNumber(raw: string): number {
  const cleaned = raw.replace(/[\s.](?=\d{3}\b)/g, '').replace(/[,.]\d{1,2}$/, '');
  return parseInt(cleaned.replace(/[^\d]/g, ''), 10);
}

const NUM = String.raw`(\d{1,3}(?:[.\s]\d{3})+|\d+)(?:[,.]\d{1,2})?`;
const WITH_CURRENCY_AFTER = new RegExp(`${NUM}\\s*(?:€|euro?s?\\b|eur\\b|,-)`, 'i');
const WITH_CURRENCY_BEFORE = new RegExp(`(?:€|eur\\b|euro\\b)\\s*${NUM}`, 'i');
const WITH_KEYWORD = new RegExp(
  `(?:budget|maximal|max\\.?|höchstens|hoechstens|bis\\s+zu|bis|unter|weniger\\s+als|under|up\\s+to)\\s*(?:von\\s+|of\\s+)?(?:ca\\.?\\s*)?${NUM}(?!\\s*(?:°|grad|degrees?|c\\b|%|jahre|years|cm|kg|teile|uhr|min))`,
  'i',
);

/** Liest ein Budget wie "300 €", "max. 300", "unter 1.000 Euro" oder "Budget egal". */
export function parseBudget(text: string): BudgetIntent | null {
  if (!text) return null;
  if (NO_BUDGET.test(text)) return { kind: 'clear' };
  const perItem = PER_ITEM.test(text);
  for (const re of [WITH_CURRENCY_AFTER, WITH_CURRENCY_BEFORE]) {
    const m = text.match(re);
    if (m) {
      const amount = toNumber(m[1]);
      if (amount > 0) return { kind: 'amount', amount, perItem };
    }
  }
  const m = text.match(WITH_KEYWORD);
  if (m) {
    const amount = toNumber(m[1]);
    // Kleine Zahlen nach "bis"/"unter" sind eher Temperaturen o. Ä.
    if (amount >= 30) return { kind: 'amount', amount, perItem };
  }
  return null;
}

const MEN =
  /(herren\w*|männer\w*|maenner\w*|\bmann\b|männlich|\bmen'?s?\b|\bman\b|\bmale\b|\bfor\s+him\b|\bfür\s+ihn\b|\bmeinen\s+freund\b|\bboyfriend\b)/gi;
const WOMEN =
  /(damen\w*|\bfrauen\w*|\bfrau\b|weiblich|\bwomen'?s?\b|\bwoman\b|\bfemale\b|\bfor\s+her\b|\bmeine\s+freundin\b|\bgirlfriend\b)/gi;

/** Für wen? Wird beides genannt, zählt das zuletzt Genannte. */
export function detectAudience(text: string): Audience | null {
  if (!text) return null;
  const last = (re: RegExp) => {
    let idx = -1;
    for (const m of text.matchAll(re)) idx = Math.max(idx, m.index ?? -1);
    return idx;
  };
  const men = last(MEN);
  const women = last(WOMEN);
  if (men < 0 && women < 0) return null;
  return men > women ? 'men' : 'women';
}

/** Teile, die in einem Herren-Outfit nie vorkommen dürfen. */
const WOMEN_ONLY_TYPES: GarmentType[] = ['heels', 'skirt'];
const WOMEN_WORDS =
  /\b(damen|women'?s?|woman|ladies|high\s*heels?|heels|pumps|stiletto\w*|slingback\w*|rock|röcke|skirt|kleid|dress(?!\s*(?:shirt|shoes?|pants|trousers|boots?|hemd))|bluse|blouse|bh|bra|bikini|mädchen|girls?)\b/i;
const MEN_WORDS = /\b(herren|men'?s|männer|for\s+men|jungen|boys?)\b/i;

/** Passt ein Teil zu einem Damen- bzw. Herren-Outfit? Eigene Teile passen immer. */
export function fitsAudience(
  product: Pick<Product, 'gender' | 'type' | 'source'> & {
    name?: Product['name'];
  },
  audience: Audience,
): boolean {
  if (product.source === 'own') return true;
  if (product.gender !== 'unisex' && product.gender !== audience) return false;
  if (audience === 'men' && WOMEN_ONLY_TYPES.includes(product.type)) return false;
  const title = product.name ? `${product.name.de} ${product.name.en}` : '';
  if (title) {
    if (audience === 'men' && WOMEN_WORDS.test(title)) return false;
    if (audience === 'women' && MEN_WORDS.test(title) && !WOMEN_WORDS.test(title)) return false;
  }
  return true;
}

/** "ich bin 45", "45 Jahre", "45 years old" → 45 */
export function parseAge(text: string): number | null {
  if (!text) return null;
  const m =
    text.match(/\b(\d{2})\s*(?:jahre?\b|jährig|j\.(?:\s|$)|years?\s*old|yo\b|y\/o)/i) ??
    text.match(/\b(?:ich\s+bin|i'?m|i\s+am|bin)\s+(\d{2})\b(?!\s*(?:€|eur|euro|°|grad|cm|kg))/i) ??
    text.match(/\b(?:alter|age)\s*:?\s*(\d{2})\b/i);
  if (!m) return null;
  const age = parseInt(m[1], 10);
  return age >= 10 && age <= 100 ? age : null;
}

const SIZE_WORD = '(3xl|xxxl|xxl|xl|xs|s|m|l)';
/** "Größe M", "size XL", "in L" → "M" / "XL" / "L" */
export function parseSize(text: string): ClothingSize | null {
  if (!text) return null;
  const m = text.match(new RegExp(`\\b(?:größe|groesse|gr\\.|size|konfektionsgröße)\\s*:?\\s*${SIZE_WORD}\\b`, 'i'));
  if (!m) return null;
  const v = m[1].toUpperCase();
  return (v === 'XXXL' ? '3XL' : v) as ClothingSize;
}

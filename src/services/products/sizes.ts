/**
 * Größen (Davin 24.12.: „immer nur die Artikel, die auch in den Größen vorhanden sind, die man haben möchte“).
 * Channel3 nennt je Produkt die Größen des Shops, in der kostenlosen Produkt-Abfrage auch, welche gerade lieferbar sind.
 * Jeder Shop schreibt sie anders (M, 38, W32 L32, „US 9 (EU 42)“) → hier werden daraus die Größen der App.
 * Nennt der Shop keine oder lesen wir sie nicht sicher, behaupten wir nichts.
 */
import { CLOTHING_SIZES } from '@/data/age';
import { sizeForBrand, type AppSizes, type ClothingSize, type OutfitRequest, type Product } from '@/services/types';

/** Bezeichnung im Shop und ob diese Größe kaufbar ist */
export type ShopSize = [label: string, ok: boolean];

interface Variants {
  options?: { name?: string; values?: { label?: string; exists?: boolean; available?: string | null }[] | null }[] | null;
}

const SIZE_OPTION = /gr(ö|oe)(ß|ss)e|size|\btaille(nweite)?\b|\bwaist\b|\btalla\b|\btaglia\b|\bmaat\b/i;
const GONE = ['SoldOut', 'OutOfStock', 'Discontinued'];
const MAX_SIZES = 90;

/** Größen aus der Shop-Antwort; undefined = der Shop nennt keine */
export function shopSizes(variants: Variants | null | undefined): ShopSize[] | undefined {
  const values = variants?.options?.find((o) => SIZE_OPTION.test(o?.name ?? ''))?.values ?? [];
  const list = values
    .filter((v) => typeof v?.label === 'string' && v.label.trim())
    .map((v): ShopSize => [v.label!.trim().slice(0, 40), v.exists !== false && !GONE.includes(v.available ?? '')]);
  return list.length ? list.slice(0, MAX_SIZES) : undefined;
}

/** Körpergrößen in cm: so sind nur Kinderteile ausgezeichnet (98, 104, 110 …) */
const KIDS_CM = Array.from({ length: 22 }, (_, i) => 50 + i * 6);
export function kidsSizes(sizes: ShopSize[] | undefined): boolean {
  const cm = (sizes ?? []).map(([label]) => /^(\d{2,3})(\s*cm)?$/i.exec(label)?.[1]);
  return cm.length >= 3 && cm.every((n) => !!n && KIDS_CM.includes(Number(n))) && cm.some((n) => Number(n) >= 86);
}

const ONE_SIZE = /\bone[ -]?size\b|\beinheitsgr|\buniversal|\bonesize\b|^(os|o\/s|tu|uni)$/i;
const WORDS: [RegExp, string][] = [
  [/\b(x|extra)[ -]?small\b/g, 'xs'],
  [/\b(xx|extra[ -]extra)[ -]?large\b/g, 'xxl'],
  [/\b(x|extra)[ -]?large\b/g, 'xl'],
  [/\bsmall\b/g, 's'],
  [/\bmedium\b/g, 'm'],
  [/\blarge\b/g, 'l'],
];
/** S, M, XL, 2XL … als eigenes Wort – nicht das L in „L32“ (Beinlänge) */
const LETTER = /(?<![a-zäöüß0-9])(\d?x{0,5}[sl]|m)(?![a-zäöüß0-9])/g;

function letters(label: string): string[] {
  const text = WORDS.reduce((t, [word, short]) => t.replace(word, short), label.toLowerCase());
  return [...text.matchAll(LETTER)].map(([, l]) => {
    const times = /^(\d)x([sl])$/.exec(l);
    const plain = (times ? 'x'.repeat(Number(times[1])) + times[2] : l).toUpperCase();
    return plain === 'XXXL' ? '3XL' : plain;
  });
}

type Chart = Record<ClothingSize, number[]>;
// Zahlen-Größen fallen je Marke etwas anders aus: jede Zahl gehört zu allen App-Größen, für die Shops sie üblich verkaufen
const MEN_EU: Chart = { XS: [42, 44], S: [44, 46], M: [48, 50], L: [50, 52], XL: [54, 56], XXL: [56, 58], '3XL': [58, 60, 62, 64] };
const WOMEN_EU: Chart = { XS: [32, 34], S: [36], M: [38, 40], L: [40, 42], XL: [42, 44], XXL: [44, 46, 48], '3XL': [48, 50, 52, 54] };
const MEN_WAIST: Chart = { XS: [26, 27, 28], S: [28, 29, 30], M: [31, 32, 33], L: [33, 34], XL: [35, 36], XXL: [38], '3XL': [40, 42, 44] };
const WOMEN_WAIST: Chart = { XS: [23, 24, 25], S: [26, 27], M: [28, 29], L: [30, 31], XL: [32, 33], XXL: [34, 35, 36], '3XL': [38, 40, 42] };
const COLLAR: Chart = { XS: [36], S: [37, 38], M: [39, 40], L: [41, 42], XL: [43, 44], XXL: [45, 46], '3XL': [47, 48] };

/** die passende Tabelle für die bloßen Zahlen eines Teils; null = nicht sicher lesbar */
function chartFor(p: Pick<Product, 'slot' | 'gender'>, numbers: number[]): Chart | null {
  const low = Math.min(...numbers);
  const high = Math.max(...numbers);
  if (p.gender === 'women') return p.slot === 'bottom' && low < 32 ? WOMEN_WAIST : low >= 30 ? WOMEN_EU : null;
  if (p.gender !== 'men') return null;
  if (high >= 50) return MEN_EU;
  if (p.slot === 'top') return low >= 36 ? COLLAR : null;
  // Hosen: 28–40 ist der Bund in Zoll; 36, 38 … 48 zählt Pull&Bear, Zara & Co. anders (42 = W32) → nicht sicher
  return p.slot === 'bottom' && low <= 33 ? MEN_WAIST : null;
}

const inChart = (chart: Chart, numbers: number[]): string[] => CLOTHING_SIZES.filter((s) => numbers.some((n) => chart[s].includes(n)));

/** Bund in Zoll: „W32 L32“, bei Hosen auch „32/34“ */
const WAIST = /\bw\s?(\d{2})(?!\d)/i;
const WAIST_LENGTH = /^(\d{2})\s?[/x]\s?\d{2}$/i;
/** „48“, „EU 48“, „Chest 48“, „48/50“ */
const NUMBERS = /^(?:eu|chest|gr\.?)?\s*(\d{2,3})(?:\s?[/-]\s?(\d{2,3}))?$/i;
const EU_SHOE = /\beu\s*(\d{2}(?:[.,]\d+)?)|(\d{2}(?:[.,]\d+)?)\s*eu\b/i;
const PLAIN_SHOE = /^(\d{2}(?:[.,]\d+)?)(?:\s+([12])\/([23]))?$/;

/** Schuhgröße (EU) in ganzen Größen; 42,5 passt zu 42 und 43 */
function shoeSizes(label: string): string[] {
  const eu = EU_SHOE.exec(label);
  const plain = eu ? null : PLAIN_SHOE.exec(label);
  const raw = eu?.[1] ?? eu?.[2] ?? plain?.[1];
  if (!raw) return [];
  const n = Number(raw.replace(',', '.')) + (plain?.[2] ? Number(plain[2]) / Number(plain[3]) : 0);
  if (n < 34 || n > 52) return [];
  return [...new Set([Math.round(n - 0.01), Math.round(n)])].map(String);
}

/** Größen der App, die dieses Teil hat; undefined = nicht bekannt */
export function appSizes(p: Pick<Product, 'slot' | 'gender'>, sizes: ShopSize[] | undefined): AppSizes | undefined {
  if (!sizes || p.slot === 'accessory' || p.slot === 'head') return undefined;
  const waistOf = (label: string) => WAIST.exec(label)?.[1] ?? (p.slot === 'bottom' ? WAIST_LENGTH.exec(label)?.[1] : undefined);
  const numbersOf = (label: string) => (NUMBERS.exec(label)?.slice(1) ?? []).filter(Boolean).map(Number);
  const plain = sizes.flatMap(([label]) => (waistOf(label) ? [] : numbersOf(label)));
  const chart = plain.length ? chartFor(p, plain) : null;
  const waistChart = p.gender === 'women' ? WOMEN_WAIST : p.gender === 'men' ? MEN_WAIST : null;
  let read = false;
  const has = new Map<string, boolean>();
  sizes.forEach(([label, ok]) => {
    let mine: string[];
    if (p.slot === 'shoes') mine = shoeSizes(label);
    else if (ONE_SIZE.test(label)) mine = CLOTHING_SIZES;
    else {
      const waist = waistOf(label);
      const numbers = numbersOf(label);
      if (waist) mine = waistChart ? inChart(waistChart, [Number(waist)]) : [];
      else if (numbers.length) mine = chart ? inChart(chart, numbers) : [];
      else mine = letters(label);
    }
    if (mine.length) read = true;
    // eine von mehreren passenden Zahlen lieferbar → die Größe gibt es
    mine.forEach((s) => has.set(s, has.get(s) || ok));
  });
  if (!read) return undefined;
  const pick = (want: boolean) => [...has].filter(([, ok]) => ok === want).map(([s]) => s);
  return { in: pick(true), out: pick(false) };
}

export type SizeWish = Pick<OutfitRequest, 'size' | 'shoeSize' | 'preferences'>;

/** gewünschte Größe für dieses Teil; null = egal (oder ein Teil ohne Größe) */
export function wishedSize(p: Pick<Product, 'slot' | 'brand'>, wish: SizeWish): string | null {
  if (p.slot === 'accessory' || p.slot === 'head') return null;
  if (p.slot === 'shoes') return wish.shoeSize ? String(wish.shoeSize) : null;
  return sizeForBrand(p.brand, wish.preferences ?? {}, wish.size);
}

/** Gibt es das Teil in der gewünschten Größe? null = keine Größe gewünscht oder der Shop nennt keine lesbaren Größen */
export function inSize(p: Pick<Product, 'slot' | 'brand' | 'sizes'>, wish: SizeWish): boolean | null {
  const want = wishedSize(p, wish);
  return want && p.sizes ? p.sizes.in.includes(want) : null;
}

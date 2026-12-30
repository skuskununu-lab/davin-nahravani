/**
 * Was die KI auf den Stilbildern sieht und was die Person dazu schreibt, in Merkmale für die Auswahl der Teile und das
 * Stil-Profil übersetzen (Davin 25.12., Phase 2). Vorher zählten nur Stile aus der Sammlung: bei allen anderen ging
 * verloren, was auf dem Bild war. Kostenlos, ohne KI.
 */
import { colorsInText } from '@/services/products/userRules';

import { hintOf, shortName, stylesNamed, type StyleEntry } from './styleLibrary';
import { traitsIn, type StyleHint, type TraitId } from './traits';

/** ein Stilbild in Worten: „Goth with streetwear: black lace top, wide trousers …“ */
interface SeenPhoto {
  /** Hauptstil und Einflüsse, so wie die KI sie nennt */
  name: string;
  text: string;
}

/** Trennt die Bilder („… | …“ oder „Photo 1: … Photo 2: …“) und den Stil-Namen vom Rest */
export function photosIn(seen: string): SeenPhoto[] {
  return seen
    .split(/\||\n|\bphoto\s*\d+\s*[:.–-]*/i)
    .map((part) => part.replace(/^[\s*#.;,-]+/, '').trim())
    .filter(Boolean)
    .map((part) => {
      const colon = part.indexOf(':');
      const end = colon > 0 && colon <= 70 ? colon : part.search(/[,.;:]|\s[–-]\s|$/);
      return { name: part.slice(0, end).trim(), text: part.slice(end + 1).trim() };
    });
}

const NOT =
  /\b(?:kein(?:e[nmrs]?)?|nichts?|ohne|weniger|nie|no|not|without|less|never|avoid:?)\s+(?!nur\b|only\b)(.*?)(?=[,.;!?\n]|\b(?:aber|sondern|dafür|lieber|mehr|etwas|mit|but|more|rather|with)\b|$)/gi;

/** „eleganter und weniger sportlich, ohne Leder“ → was gewünscht ist und was nicht */
export function splitWish(text: string): { wanted: string; unwanted: string } {
  const not = [...text.matchAll(NOT)].map((m) => m[1]);
  return { wanted: text.replace(NOT, ' '), unwanted: not.join(', ') };
}

const CUTS: TraitId[] = ['oversized', 'slim'];

/** „plain, no logos“ heißt: kein Logo zu sehen */
const traitsSeen = (p: SeenPhoto): TraitId[] => traitsIn(splitWish(`${p.name} ${p.text}`).wanted);

/**
 * Stile auf einem Bild, der Hauptstil zuerst. Einflüsse zählen nur, wenn etwas Typisches davon zu sehen ist: Im Test mit
 * der echten KI (25.12.) stand bei 8 von 9 Bildern ein zweiter Stil dabei, auch wenn das Bild ihn kaum zeigte.
 */
function stylesOn(p: SeenPhoto): StyleEntry[] {
  const seen = traitsSeen({ name: '', text: p.text });
  return stylesNamed(p.name).filter((s, i) => !i || hintOf(s).typical.some((t) => seen.includes(t)));
}

const count = <K extends string>(lists: K[][]): Map<K, number> => {
  const n = new Map<K, number>();
  lists.forEach((list) => new Set(list).forEach((k) => n.set(k, (n.get(k) ?? 0) + 1)));
  return n;
};

export interface StyleSources {
  /** was die KI auf den Stilbildern gesehen hat */
  seen?: string;
  /** Stil in eigenen Worten: auch einzelne Merkmale zählen („viel Leder, weite Hosen“) */
  words?: string | null;
  /** Nachricht im Chat: hier zählen nur genannte Stile und was die Person nicht will */
  message?: string;
  /** Style-Knöpfe; zählen nur, wenn weder Bilder noch Worte einen Stil nennen */
  buttons?: string;
  /** Titel des Outfits: Zeigen die Bilder verschiedene Stile, bekommt jedes Outfit seinen eigenen */
  title?: string;
}

/**
 * Was der Stil dieser Anfrage für die Auswahl bedeutet. Bilder und Worte zählen zusammen; bei einem Mischstil kommt
 * das Typische aus allen Richtungen (von Einflüssen auf Bildern nur, was dort zu sehen ist), das Unpassende nur aus der
 * Hauptrichtung. Was die Person nicht will, geht vor.
 */
export function hintFor({ seen = '', words, message = '', buttons = '', title = '' }: StyleSources): StyleHint | undefined {
  const all = photosIn(seen);
  const inTitle = stylesNamed(title);
  const own = all.filter((p) => stylesNamed(p.name).some((s) => inTitle.includes(s)));
  const photos = own.length ? own : all;
  const text = splitWish(words ?? '');
  const said = splitWish(message);
  const unwanted = `${text.unwanted}, ${said.unwanted}`;
  const notStyles = stylesNamed(unwanted);
  const wanted = (found: StyleEntry[]) => found.filter((s) => !notStyles.includes(s));
  const known = [
    ...photos.map((p) => {
      const there = traitsSeen(p);
      return wanted(stylesOn(p))
        .map(hintOf)
        .map((h, i) => (i ? { ...h, typical: h.typical.filter((t) => there.includes(t)) } : h));
    }),
    ...[text.wanted, said.wanted].map((words) => wanted(stylesNamed(words)).map(hintOf)),
  ].filter((found) => found.length);
  if (!known.length) known.push(...stylesNamed(buttons).map((s) => [hintOf(s)]));
  const typicalKnown = known.flat().flatMap((h) => h.typical);

  // kommt etwas auf mehreren Bildern vor, macht das den Stil aus; Einmaliges zählt nur, wenn sich nichts wiederholt
  const onPhotos = [...count(photos.map(traitsSeen))];
  const again = onPhotos.filter(([, n]) => n > 1);
  const seenTraits = [...(again.length ? again : onPhotos).map(([t]) => t), ...traitsIn(text.wanted)];

  // „ohne Logos“ heißt: ohne große, auffällige
  const never = traitsIn(unwanted.replace(/\blogos?\b/gi, 'big logo'));
  const lessOf = notStyles.flatMap((s) => hintOf(s).typical).filter((t) => !typicalKnown.includes(t));
  // weite Hosen auf dem Bild oder gewünscht: dann zählt das, nicht der enge Schnitt, der sonst zu diesem Stil gehört
  const cuts = CUTS.filter((t) => seenTraits.includes(t));
  const typical = [...new Set([...typicalKnown, ...seenTraits.filter((t) => !lessOf.includes(t))])].filter(
    (t) => !never.includes(t) && !(cuts.length && CUTS.includes(t) && !cuts.includes(t)),
  );
  const avoid = [...new Set([...known.flatMap(([main]) => main.avoid).filter((t) => !typical.includes(t)), ...never, ...lessOf])];
  if (!known.length && !typical.length && !avoid.length) return undefined;
  return { typical, avoid, brands: [...new Set(known.flat().flatMap((h) => h.brands))] };
}

/** Stil aus der Notiz der Stil-Recherche, wenn ihn die Sammlung nicht kennt („STYLE: Dark cabaret … avoid: …“) */
export function hintFromNote(note: string): StyleHint | undefined {
  if (!note || /^\W*STYLE\W*open\b/i.test(note)) return undefined;
  const [does, ...not] = note.split(/\bavoid\b/i);
  const typical = traitsIn(splitWish(does).wanted);
  return typical.length ? { typical, avoid: traitsIn(not.join(' ')).filter((t) => !typical.includes(t)), brands: [] } : undefined;
}

/** Einzelne Worte der Person („viel Leder“) und die Notiz der KI zu einem unbekannten Stil zusammen; die Person geht vor */
export function withNote(said: StyleHint | undefined, note: StyleHint | undefined): StyleHint | undefined {
  if (!said || !note) return said;
  const typical = [...new Set([...said.typical, ...note.typical])].filter((t) => !said.avoid.includes(t));
  const avoid = [...new Set([...said.avoid, ...note.avoid])].filter((t) => !typical.includes(t));
  return { typical, avoid, brands: said.brands };
}

/** Was von den Stilbildern ins Stil-Profil kommt: auf wie vielen Bildern etwas zu sehen war. Nie das Foto selbst. */
export interface SeenLook {
  styles: Record<string, number>;
  traits: Partial<Record<TraitId, number>>;
  colors: Record<string, number>;
}

/** ein eigener Name der KI für einen Stil, den die Sammlung nicht kennt („Dark cabaret“) */
const OWN_NAME = /^[\p{L}\d][\p{L}\d '’&/+-]{2,38}$/u;

export function lookOf(seen: string): SeenLook | undefined {
  const photos = photosIn(seen);
  const styles = new Map<string, number>();
  photos.forEach((p) => {
    const { name } = p;
    const known = stylesOn(p).map(shortName);
    const names = known.length ? known : OWN_NAME.test(name) && !/^open$/i.test(name) ? [name] : [];
    // der Hauptstil zählt ganz, ein Einfluss halb
    names.forEach((n, i) => styles.set(n, (styles.get(n) ?? 0) + (i ? 0.5 : 1)));
  });
  const traits = count(photos.map(traitsSeen));
  const colors = count(photos.map((p) => colorsInText(p.text)));
  if (!styles.size && !traits.size) return undefined;
  return {
    styles: Object.fromEntries(styles),
    traits: Object.fromEntries(traits) as SeenLook['traits'],
    colors: Object.fromEntries(colors),
  };
}

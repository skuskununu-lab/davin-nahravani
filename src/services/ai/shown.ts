/**
 * Die KI weiß im Chat, über welche Outfits gesprochen wird (Davin 25.12.: „die KI sieht es nicht, wenn man ein Outfit mit
 * ihm bespricht, also er hat auch keinen Kontext“). Nur ein kurzer Text zu jedem Teil, keine Fotos, kein zweiter KI-Aufruf.
 * Teile, die bleiben sollen, nennt die KI mit ihrer Nummer („s3“); die App setzt dann genau dieses echte Teil wieder ein.
 */
import { outfitTotal } from '@/services/products/budget';
import { plainText } from '@/services/products/shopText';
import type { Outfit, OutfitRequest, Product } from '@/services/types';

import { queryFor, type OutfitPlan } from './plan';

export type ShownPiece = Pick<
  Product,
  'id' | 'slot' | 'type' | 'name' | 'colorHex' | 'colorName' | 'colorIds' | 'fabrics' | 'seen' | 'price' | 'source' | 'soldOut'
>;
export interface ShownLook {
  title: string;
  pieces: ShownPiece[];
}

/** was davon an den Server geht */
export const toShown = (outfits: Outfit[]): ShownLook[] =>
  outfits.map(({ title, items }) => ({
    title,
    pieces: items.map(({ id, slot, type, name, colorHex, colorName, colorIds, fabrics, seen, price, source, soldOut }) => {
      return { id, slot, type, name, colorHex, colorName, colorIds, fabrics, seen, price, source, soldOut };
    }),
  }));

export const shownPieces = (shown: ShownLook[] = []): Product[] => shown.flatMap((look) => look.pieces as Product[]);

const REF = /^s(\d+)$/i;
export const isShownRef = (query: string) => REF.test(query.trim());

/** Absatz im Auftrag an die KI */
export function shownText(shown: ShownLook[] = []): string {
  if (!shown.length) return '';
  let n = 0;
  const looks = shown.map(({ title, pieces }, i) => {
    const lines = pieces.map((p) => {
      const name = (p.name.en || p.name.de).replace(/\s+/g, ' ').slice(0, 70);
      const price = p.source === 'own' ? "the user's own piece" : `${Math.round(p.price)} €${p.soldOut ? ', sold out' : ''}`;
      return `s${++n}: ${name} | ${p.type} | ${p.colorName.en}${p.fabrics.length ? ` | ${p.fabrics.join('/')}` : ''} | ${price}`;
    });
    return `Look ${i + 1} ${JSON.stringify(title.slice(0, 60))}, ${Math.round(outfitTotal(pieces as Product[]))} € together:\n${lines.join('\n')}`;
  });
  return `${shown.length > 1 ? 'The outfits' : 'The outfit'} the user has on the screen and talks about ("this", "it", "the second one", "the jacket" mean these):
${looks.join('\n')}
First decide what the newest message wants:
a) A question or an opinion about what they see (does it suit me, why, is it warm enough, can I wear it to ...): answer it in "reply" about exactly these pieces, honest and concrete, and leave "outfits" empty.
b) Change something about ${shown.length > 1 ? 'a look' : 'it'} (other shoes, cheaper trousers, no scarf, another colour, a different jacket): keep every piece they did not talk about. For a kept piece the search text is only its number, e.g. "s3", and maxPrice is null. Plan the changed piece new and clearly different in each of the 3 outfits; leave a piece out if they do not want it. Never plan the piece they reject again. ${
    shown.length > 1
      ? 'If they do not say which look they mean, change each look once.'
      : 'All 3 outfits are versions of this look.'
  }
c) Anything else (another occasion, style or idea, warmer, more elegant, "something new"): plan 3 new outfits and use no numbers.`;
}

/** Nummern im Plan der KI → genau dieses Teil bleibt. Ein neu geplantes Teil im selben Bereich geht vor. */
export function withShown(plans: OutfitPlan[], shown: ShownLook[] = [], request: OutfitRequest): OutfitPlan[] {
  const pieces = shownPieces(shown);
  if (!pieces.length) return plans;
  const seen = new Set<string>();
  return plans.flatMap((plan) => {
    const mapped = plan.pieces.map((piece) => {
      const ref = piece.query.trim().match(REF);
      if (!ref) return piece;
      const p = pieces[Number(ref[1]) - 1];
      if (p && !p.soldOut) return { slot: p.slot, type: p.type, query: '', maxPrice: null, ownItemId: p.id };
      // ausverkauft oder eine Nummer, die es nicht gibt: so ein Teil neu suchen
      return { ...piece, query: p ? queryFor(p, request.gender, 'en').toLowerCase() : plainText(request.gender, piece.type) };
    });
    const list = mapped.filter((piece) => !piece.ownItemId || !mapped.some((q) => !q.ownItemId && q.slot === piece.slot));
    if (list.some((piece) => !piece.ownItemId)) return [{ ...plan, pieces: list }];
    // nur behaltene Teile („ohne Schal“): dasselbe Outfit nicht mehrmals zeigen
    const key = list
      .map((piece) => piece.ownItemId)
      .sort()
      .join('|');
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ ...plan, pieces: list }];
  });
}

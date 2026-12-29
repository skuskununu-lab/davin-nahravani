/**
 * Gehört ein Teil an seinen Platz im Outfit? (Davin 23.12.: „2 Paar Schuhe in einem Fit und der Pullover fehlt“)
 * Die Produktsuche mischt manchmal andere Teile unter die Treffer (z. B. Wildleder-Schuhe bei „Wildleder Overshirt“).
 * Bereich und Art kommen aus dem Suchauftrag – deshalb wird hier geprüft, was das Teil wirklich ist:
 * am Produktnamen und, wenn der Shop sie nennt, an der Kategorie.
 */
import { SKIRT_WORD } from '@/services/ai/intent';
import type { GarmentType, Product, Slot } from '@/services/types';

import { NOT_A_WATCH } from './watches';

/** alle üblichen Wörter für Schuhe, deutsch und englisch (kein „Oxford“ allein: das ist auch ein Hemd) */
const SHOES =
  /schuh(e|en)?\b|\bshoes?\b|slip.?ons?\b|\bslippers?\b|sneaker|\btrainers\b|\bboots?\b(?![ -]?cut)|\bbooties\b|stiefel|loafer|mokassin|moccasin|\bmules?\b|\bsandal(s|en?|etten?)?\b|pantolette|espadrille|\b(derbys|derbies|oxfords|brogues|pumps|heels|flats|ballerinas|clogs|flip.?flops)\b|slingback|mary.?janes?\b|footwear/i;
// Schuh-Suchen liefern manchmal Zubehör (z. B. Wildleder-Handschuhe) – das sind keine Schuhe („Blazer“ heißt ein Nike-Schuh)
const NOT_SHOES =
  /handschuh|glove|socke|\bsocks?\b|schnürsenkel|shoelace|einlegesohle|insole|schuhcreme|schuhpflege|shoe ?care|schuhspanner|shoe ?tree|schuhanzieher|shoe ?horn|t-?shirt|\bshirt|hemd|\bhose\b|trousers|\bjacke|jacket|mütze|tasche|bag\b|\btote\b|\bclutch\b|\bpurse\b|backpack|rucksack|\bwallet\b|geldbörse|portemonnaie|pullover|sweater|hoodie|cardigan|mantel\b|bluse\b|kleid\b/i;
const SKIRT = `${SKIRT_WORD.source}|skirt`;
/** Jeans als Hose – Jeansjacke und Jeanshemd sind keine (Fund vom 24.12.: sie flogen alle raus) */
const JEANS = /(?<!(?:hemd|shirt|bluse|jacke|jacket)[ -])jeans(?![ -]?(?:hemd|shirt|bluse|top\b|jacke|jacket|blouson|blazer|mantel|weste|hoodie))/;
/**
 * Schlafanzug, Hausanzug, Bademantel, Unterwäsche: zieht man nicht zum Ausgehen an (Davin 24.12.: karierte
 * Schlafanzug-Hose im Smart-Casual-Outfit). Aus der Shop-Kategorie bleiben nur Jogginghose, Sweatshirt und Strick.
 */
const NIGHT =
  /pyjama|pajama|schlaf(?:anzug|hose|shirt|overall)|nachthemd|nachtwäsche|\bsleep(?:wear|shirt|[ -]?(?:pants|bottoms|shorts|set))|\bnight(?:wear|gown|shirt)|lounge[ -]?(?:wear|pants|hose|shorts|set)\b|hausanzug|bademantel|morgenmantel|bathrobe|dressing gown|unterhose|unterwäsche|\bunderwear\b|long johns/i;
const NOT_NIGHT = /jogg|sweat|hoodie|strick|\bknit|cardigan/i;
/** ganze Kleider und Einteiler sind weder Oberteil noch Jacke noch Hose („Dress Shirt“ ist ein Hemd) */
const ONE_PIECE = /kleid\b|\bdress\b(?![ -]?(shirt|coat|pants|trousers|chino|slacks|shorts|sweater|vest))|jumpsuit/i;
// Suchen liefern manchmal Teile einer anderen Art (z. B. eine Hose bei der Jacken-Suche) – die gehören nicht in diesen Bereich
const WRONG_KIND: Partial<Record<Slot, RegExp>> = {
  shoes: NOT_SHOES,
  // deutsche Wörter auch am Wortende (z. B. „Chinohose“, „Strickjacke“, „Minirock“)
  outer: new RegExp(
    `hosen?\\b|trousers|\\bpants?\\b|${JEANS.source}|shorts|${SKIRT}|t-?shirt|\\btop\\b|long.?sleeve(?!.*(?:jacket|coat))|(?<!über)hemd\\b|pullover|socke|\\bsocks?\\b|mütze|tasche(?!n?[ -]?(?:weste|jacke))|bag\\b|gürtel|\\bbelt\\b`,
    'i',
  ),
  top: new RegExp(
    `hosen?\\b|trousers|\\bpants?\\b|${JEANS.source}|shorts|${SKIRT}|mantel\\b|\\bcoat\\b|blazer|parka|trench|(leder|daunen|stepp|bomber|regen|winter|jeans[ -]?)jacke\\b|socke|\\bsocks?\\b|tasche|bag\\b|gürtel|\\bbelt\\b`,
    'i',
  ),
  bottom:
    /jacke\b|jacket|mantel\b|\bcoat\b|blazer|shirt\b|hemd\b|bluse\b|pullover|sweater|hoodie|strick(?!hose|rock)|socke|\bsocks?\b|tasche|bag\b|gürtel|\bbelt\b/i,
};
/** dasselbe für einzelne Arten: Zubehör zum Zubehör (Etui, Kästchen …) und Kleidung „mit Gürtel“ */
const WRONG_TYPE: Partial<Record<GarmentType, RegExp>> = {
  watch: NOT_A_WATCH,
  belt: /tasche|\bbag\b|hosen?\b|trousers|\bpants\b|jeans(?![ -]?gürtel| belt)|shorts|mantel\b|\bcoat\b|jacke\b|jacket|kleid\b|\bdress\b|rock\b|skirt|hosenträger|halter|hanger|organizer|\brack\b|ersatz|gürtelschnalle|trainings?gürtel|gewichtheb|weight.?lift|waist.?trainer|werkzeug|tool.?belt|\bobi\b/i,
  sunglasses: /etui|\bcase\b|brillen(?:band|kette|box|halter|putz)|\bstrap\b|\bchain\b|\bcord\b|ersatz|replacement|\bclip.?on|putztuch|cleaning|skibrille|goggles?|schwimm|lesebrille|reading|blaulicht|blue.?light/i,
  jewelry: /kästchen|\bbox\b|ständer|\bstand\b|organizer|aufbewahr|schatulle|reinig|clean|bastel|\bdiy\b|piercing|\buhr|\bwatch|schlüssel|keyring|fahrrad|\bset zum\b/i,
};

type Area = Slot | 'bags' | 'jewelry' | 'none';
/** Zweige im Kategorien-Baum von Channel3 (apparel-accessories > …), Stand 23.12.2026 */
const AREAS: [string, Area][] = [
  ['shoes', 'shoes'],
  ['shoe-accessories', 'none'],
  ['shirts-tops', 'top'],
  ['outerwear', 'outer'],
  ['pants', 'bottom'],
  ['shorts', 'bottom'],
  ['skirts', 'bottom'],
  ['skorts', 'bottom'],
  ['dresses', 'none'],
  ['one-pieces', 'none'],
  ['underwear-socks', 'none'],
  ['sleepwear-loungewear', 'none'],
  ['baby-toddler-clothing', 'none'],
  ['handbags-wallets-cases', 'bags'],
  ['luggage-bags', 'bags'],
  ['jewelry', 'jewelry'],
  ['clothing-accessories', 'accessory'],
];
// Jacke oder Oberteil ist beim Shop nicht immer klar getrennt (Overshirt, Strickjacke, Fleecejacke) → der Name entscheidet
const OUTER_NAME = /jacke\b|jacket|overshirt|blazer|mantel\b|\bcoat\b|cardigan|parka|weste\b|\bvest\b|windbreaker|fleece|kimono|poncho|\bcape\b|bolero/i;
const TOP_NAME = /overshirt|hemd\b|strick|\bknit|cardigan|pullover|sweat|hoodie|polo/i;

function wrongCategory(path: string[], name: string, slot: Slot, type?: GarmentType): boolean {
  if (path.includes('sleepwear-loungewear') && NOT_NIGHT.test(name)) return false;
  const area = AREAS.find(([slug]) => path.includes(slug))?.[1];
  // unbekannte Kategorie: nur der Name entscheidet
  if (!area) return false;
  if (slot === 'outer' && area === 'top') return !OUTER_NAME.test(name);
  if (slot === 'top' && area === 'outer') return !TOP_NAME.test(name);
  if (slot === 'head') return area !== 'accessory';
  if (slot === 'accessory')
    return area !== (type === 'bag' ? 'bags' : type === 'watch' || type === 'jewelry' ? 'jewelry' : 'accessory');
  return area !== slot;
}

/** „Mantel mit Gürtel“, „Midirock mit Eingrifftaschen“: was nach „mit“ kommt, ist ein Detail und nicht das Teil selbst */
const withoutDetails = (name: string) => name.replace(/(?<=\S)\s+(mit|with|w\/)\s.*$/i, '');

/** true = das Teil ist etwas anderes, als sein Platz im Outfit sagt. category = Kategorie-Pfad des Shops (wenn bekannt) */
export function wrongKind(p: Pick<Product, 'name' | 'slot'> & { type?: GarmentType }, category?: string[]): boolean {
  const name = `${withoutDetails(p.name.de)} ${withoutDetails(p.name.en)}`;
  if (p.slot !== 'shoes' && SHOES.test(name)) return true;
  if (['top', 'bottom', 'outer'].includes(p.slot) && (ONE_PIECE.test(name) || NIGHT.test(name))) return true;
  if (((p.type && WRONG_TYPE[p.type]) ?? WRONG_KIND[p.slot])?.test(name)) return true;
  return !!category && wrongCategory(category, name, p.slot, p.type);
}

/** Diese Bereiche gehören in jedes Outfit */
export const REQUIRED: Slot[] = ['top', 'bottom', 'shoes'];

/**
 * Vollständiges Outfit: genau ein Paar Schuhe, ein Oberteil, ein Unterteil, und kein Teil auf dem falschen Platz.
 * closed = diese Bereiche hat die Person ausgeschlossen (exclude.ts). Eigene Teile aus dem Schrank sind immer richtig
 * (auch zwei eigene Oberteile übereinander).
 */
export function completeLook(items: Product[], closed: Slot[] = []): boolean {
  const own = (p: Product) => p.source === 'own';
  return (
    REQUIRED.filter((s) => !closed.includes(s)).every((s) => {
      const there = items.filter((p) => p.slot === s);
      return there.length === 1 || (there.length > 1 && there.every(own));
    }) && !items.some((p) => !own(p) && wrongKind(p))
  );
}

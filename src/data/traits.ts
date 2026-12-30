/**
 * Merkmale von Kleidung (Davin 24.12.: „die KIs müssen schlauer sein, besser Sachen erkennen in dem Style“): gestreift,
 * Aufdruck, Nieten, Cord … auf Deutsch und Englisch. Dieselben Wörter lesen Produktnamen, die Bild-Beschreibungen der
 * Shops, der erste Satz der Produkt-Beschreibung und die Stil-Sammlung (styleLibrary.ts). Kostenlos, ohne KI.
 */
import { remember } from '@/utils/remember';

type Effect = 'pattern' | 'loud' | 'casual' | 'dressy' | 'warmer' | 'lighter';

interface Trait {
  words: RegExp;
  /** was das Merkmal für die Stil-Regeln in styleScore.ts bedeutet */
  is?: Effect[];
  /** zählt in einer Bild-Beschreibung auch als Detail („… mit weißem Motorrad-Aufdruck“) */
  detail?: true;
}

const TRAITS = {
  striped: { words: /gestreift|streifen|\bstrip(?:es?|ed)\b|pinstripe|ringel|breton/, is: ['pattern'] },
  checked: {
    words: /karo|kariert|\bcheck(?:s|ed|ered)?\b|plaid|tartan|flannel|flanell|hahnentritt|houndstooth/,
    is: ['pattern'],
  },
  floral: { words: /geblümt|blumen|floral|\bflowers?\b/, is: ['pattern'] },
  animal: { words: /leopard|zebra|animal/, is: ['pattern'] },
  camo: { words: /\bcamo/, is: ['pattern'] },
  print: {
    words:
      /paisley|batik|tie.?dye|bedruckt|gepunktet|polka|fair.?isle|norweger|argyle|all.?over|gemustert|\bpatterned\b|\bprint(?:s|ed)?\b/,
    is: ['pattern'],
  },
  graphic: {
    words:
      /graphic|grafik|aufdruck|slogan|skeleton|\bband (?:tee|t-?shirt)|metallica|nirvana|ac\/dc|ramones|iron maiden|guns n|led zeppelin|pink floyd|rolling stones|misfits|slipknot|slayer|motörhead|black sabbath/,
    is: ['loud', 'casual'],
    detail: true,
  },
  logo: { words: /(?:big|large|huge|loud|oversized|groß\w*) logos?/, is: ['loud'], detail: true },
  shiny: { words: /metallic|pailletten|sequin|glitzer|glitter|\bneon\b|\bshiny\b/, is: ['loud'] },
  lace: {
    words:
      /\blace\b(?![- ]?ups?\b)|spitzen(?!schuh)|\bspitze\b(?! ?\w*(?:schuh|stiefel|pumps|kragen))|\bmesh\b|netz(?:ober|shirt)|\bsheer\b/,
  },
  velvet: { words: /velvet|\bsamt/ },
  satin: { words: /\bsatin|\bsilk\b|\bseide/, is: ['dressy'] },
  leather: { words: /\bleather|(?<!wild)leder/ },
  suede: { words: /suede|wildleder|velours/ },
  fur: { words: /\bfur\b|kunstfell|shearling|lammfell|\bteddy|sherpa/, is: ['warmer'] },
  quilted: { words: /quilted|gesteppt|stepp(?:jacke|weste|mantel)|puffer|padded|daunen/, is: ['warmer'] },
  linen: { words: /\blinen\b|leinen/, is: ['lighter'] },
  ruffled: { words: /ruffle|rüsche|volant|\bfrill|\bbows?\b(?!.?tie)|schleife(?!n?.?lauf)/ },
  crochet: { words: /crochet|häkel/ },
  corset: { words: /corset|korsett|korsage|bustier/ },
  patent: {
    words: /\bpatent\b|\black(?:leder|stiefel|schuh|hose|jacke|mantel)|vinyl|latex|\bcoated\b|beschichtet|wet.?look|\bpvc\b/,
  },
  corduroy: { words: /corduroy|\bcord(?:s|hose|jacke|hemd)?\b/ },
  tweed: { words: /tweed|herringbone|fischgrät/ },
  cable: { words: /cable.?knit|\bcable\b|zopf/ },
  denim: { words: /denim|\bjeans/ },
  // „press studs“ sind Druckknöpfe
  studded: { words: /(?<!press.|push.|snap.)\bstud(?:s|ded)\b|niete/, detail: true },
  biker: { words: /\bbiker|motorcycle (?:jacket|boot)|\bmoto\b|motorrad(?:jacke|stiefel)/ },
  western: { words: /\bwestern|cowboy/ },
  embroidered: { words: /embroider|bestickt|stickerei/, detail: true },
  buckled: { words: /\bbuckle|schnalle/, detail: true },
  fringe: { words: /\bfring|franse/, detail: true },
  ripped: { words: /ripped|destroyed|distressed|zerrissen|\btorn\b/, is: ['casual'] },
  washed: { words: /washed|faded|bleach|verwaschen/ },
  cropped: { words: /cropped/ },
  oversized: { words: /oversized?|\bboxy|baggy|\bloose\b|\bwide\b|\bweite?\b/ },
  slim: { words: /\bslim\b|skinny|\bfitted\b|\btight\b|bodycon|\benge?[nrsm]?\b/ },
  flared: { words: /\bflare|schlag(?:hose|jeans)|bootcut/ },
  cargo: { words: /cargo|utility/, is: ['casual'], detail: true },
  drawstring: { words: /drawstring|drawcord|kordelzug|tunnelzug/, is: ['casual'], detail: true },
  sporty: { words: /sport|\btrack |jogg|training|sweatpants|jogger|fleece/, is: ['casual'] },
  pleated: { words: /pleat|plissee|plissiert|bundfalte|faltenrock/, is: ['dressy'] },
  tailored: { words: /tailor|\bsuit\b|anzug|\bformal\b|double.?breasted|zweireih/, is: ['dressy'] },
  platform: { words: /platform (?:sole|shoe|boot|sneaker|loafer|mary)|plateau/ },
  chunky: { words: /chunky/ },
} satisfies Record<string, Trait>;

export type TraitId = keyof typeof TRAITS;
const LIST = Object.entries(TRAITS) as [TraitId, Trait][];

/** Merkmale in einem Namen oder Suchtext */
export const traitsIn = remember((text): TraitId[] => {
  const t = text.toLowerCase();
  return LIST.filter(([, trait]) => trait.words.test(t)).map(([id]) => id);
});

export const hasEffect = (traits: TraitId[], effect: Effect): boolean =>
  traits.some((id) => (TRAITS[id] as Trait).is?.includes(effect));
/** sagt nur etwas über Material und Schnitt, nichts über Muster, Anlass oder Wärme */
export const isPlain = (id: TraitId): boolean => !(TRAITS[id] as Trait).is;

/** ab hier beschreibt der Text ein Detail oder ein anderes Teil („… with a striped shirt underneath“) */
const DETAILS =
  /\b(?:with|featuring|showing|on|against|over|mit|auf)\b|(?<=(?:shirt|tee|jacket|coat|hoodie|sweater|cardigan|jeans|pants|trousers|chinos|skirt|shoes?|sneakers?|boots?|loafers?)) and\b/;

/**
 * Merkmale in der Bild-Beschreibung eines Shops. Strenger als beim Namen: „black jacket with camouflage pocket“ ist
 * nicht gemustert, „t-shirt with a white motorcycle graphic“ aber hat einen Aufdruck.
 */
export function traitsDescribed(text: string): TraitId[] {
  const t = text.toLowerCase();
  const at = t.search(DETAILS);
  const main = traitsIn(at < 0 ? t : t.slice(0, at));
  const details = at < 0 ? [] : traitsIn(t.slice(at)).filter((id) => (TRAITS[id] as Trait).detail);
  return [...new Set([...main, ...details])];
}

/** Was ein Stil für die Auswahl der Teile bedeutet (aus Stilbildern, Worten und der Stil-Sammlung, s. styleReading.ts) */
export interface StyleHint {
  /** gehört zum Stil („Goth“: Spitze, Samt, Leder) */
  typical: TraitId[];
  /** passt nicht dazu */
  avoid: TraitId[];
  /** typische Marken, klein und ohne Sonderzeichen */
  brands: string[];
}

export const brandKey = (brand: string): string => brand.toLowerCase().replace(/[^a-z0-9äöüéè]/g, '');

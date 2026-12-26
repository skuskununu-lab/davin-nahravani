/**
 * Alle Stoffe zum Auswählen und Suchen (Davin 22.12.: „bei Fabrics alle Stoffe hin, dann kannst du suchen“).
 *  - re: so heißt der Stoff in Shop-Titeln und Material-Angaben (deutsch und englisch)
 *  - of: Oberbegriff; nennt ein Shop nur diesen („Wolle“ statt „Tweed“), bleibt das Teil, kommt aber hinter die genauen
 *  - on: nur für diese Bereiche verbindlich, weil es den Stoff sonst kaum gibt (Spitzen-Hosen, Popeline-Mäntel)
 */
import type { Localized, Slot } from '@/services/types';

interface Fabric {
  name: Localized;
  re: RegExp;
  of?: string;
  on?: Slot[];
}

const f = (de: string, en: string, re: RegExp, of?: string, on?: Slot[]): Fabric => ({ name: { de, en }, re, of, on });

const TOP: Slot[] = ['top'];
const OUTER: Slot[] = ['outer'];
const KNIT: Slot[] = ['top', 'outer'];
const HEAVY: Slot[] = ['bottom', 'outer'];

export const FABRICS = {
  // die häufigsten zuerst
  cashmere: f('Kaschmir', 'Cashmere', /kaschmir|cashmere/i, 'wool'),
  suede: f('Wildleder', 'Suede', /wildleder|velours|suede/i, 'leather'),
  leather: f('Leder', 'Leather', /leder|leather/i),
  linen: f('Leinen', 'Linen', /leinen|linen/i),
  silk: f('Seide', 'Silk', /seide|silk/i),
  denim: f('Denim', 'Denim', /denim/i),
  // „Baumwolle“ ist keine Wolle (Davin 22.12., Phase 3: Wolle gewählt → Baumwoll-Shirts kamen durch)
  wool: f('Wolle', 'Wool', /(?:^|[^m])woll|\bwool|merino|alpaka|alpaca/i),
  cotton: f('Baumwolle', 'Cotton', /baumwoll|cotton/i),
  technical: f('Funktion', 'Technical', /polyamid|polyester|nylon|gore|technical/i),
  // Wolle und feine Haare
  merino: f('Merino', 'Merino', /merino/i, 'wool', KNIT),
  lambswool: f('Lammwolle', 'Lambswool', /lammwoll|lambs?.?wool/i, 'wool', KNIT),
  alpaca: f('Alpaka', 'Alpaca', /alpaka|alpaca/i, 'wool', KNIT),
  mohair: f('Mohair', 'Mohair', /mohair/i, 'wool', KNIT),
  angora: f('Angora', 'Angora', /angora/i, 'wool', TOP),
  camelhair: f('Kamelhaar', 'Camel hair', /kamelhaar|camel.?hair/i, 'wool', OUTER),
  vicuna: f('Vikunja', 'Vicuña', /vi[ck]u[nñ]j?a/i, 'wool', KNIT),
  tweed: f('Tweed', 'Tweed', /tweed/i, 'wool', OUTER),
  loden: f('Loden', 'Loden', /\bloden/i, 'wool', OUTER),
  boiledwool: f(
    'Walk',
    'Boiled wool',
    /walkstoff|walkloden|wollwalk|walkjacke|walkmantel|\baus walk\b|boiled.?wool/i,
    'wool',
    OUTER,
  ),
  boucle: f('Bouclé', 'Bouclé', /boucl[eé]/i, 'wool', KNIT),
  flannel: f('Flanell', 'Flannel', /flanell|flannel/i, undefined, ['top', 'bottom']),
  // Baumwolle, anders gewebt
  corduroy: f('Cord', 'Corduroy', /(?:^|[^a-z]|breit|fein|baby)[ck]ord(?!ura|on|el|ov|less)|corduroy/i, 'cotton', HEAVY),
  jersey: f('Jersey', 'Jersey', /jersey/i, 'cotton', TOP),
  sweat: f('Sweatstoff', 'French terry', /sweat(?!er)|french.?terry/i, 'cotton', ['top', 'bottom']),
  pique: f('Piqué', 'Piqué', /piqu[eé]/i, 'cotton', TOP),
  poplin: f('Popeline', 'Poplin', /popelin|poplin/i, 'cotton', TOP),
  oxford: f('Oxford', 'Oxford cloth', /oxford.?(?:hemd|shirt|cloth|stoff|bluse)|(?:hemd|shirt|bluse)\b.*oxford/i, 'cotton', TOP),
  chambray: f('Chambray', 'Chambray', /chambray/i, 'cotton', TOP),
  seersucker: f('Seersucker', 'Seersucker', /seersucker/i, 'cotton', KNIT),
  muslin: f('Musselin', 'Muslin', /musselin|muslin/i, 'cotton', TOP),
  batiste: f('Batist', 'Batiste', /batist/i, 'cotton', TOP),
  twill: f('Twill', 'Twill', /twill|\bköper/i, 'cotton', HEAVY),
  canvas: f('Canvas', 'Canvas', /canvas|segeltuch/i, 'cotton', HEAVY),
  gabardine: f('Gabardine', 'Gabardine', /gabardin/i, undefined, HEAVY),
  terry: f('Frottee', 'Terry cloth', /frottee|terry.?cloth/i, 'cotton', TOP),
  hemp: f('Hanf', 'Hemp', /\bhanf|\bhemp/i),
  // glänzend, fein, fließend
  satin: f('Satin', 'Satin', /satin/i, 'silk', ['top', 'bottom']),
  velvet: f('Samt', 'Velvet', /\bsamt|velvet/i, undefined, KNIT),
  velour: f('Nicki', 'Velour', /\bnicki|\bvelour\b/i, undefined, ['top', 'bottom']),
  chiffon: f('Chiffon', 'Chiffon', /chiffon/i, 'silk', TOP),
  organza: f('Organza', 'Organza', /organza/i, 'silk', TOP),
  tulle: f('Tüll', 'Tulle', /\btüll|\btulle/i, undefined, TOP),
  lace: f('Spitze', 'Lace', /\bspitzen(?!form|schuh)|aus spitze|\blace\b(?!.?up)/i, undefined, TOP),
  crepe: f('Krepp', 'Crêpe', /krepp(?!sohle)|cr[eêè]pe(?!.?sole)/i, 'silk', ['top', 'bottom']),
  taffeta: f('Taft', 'Taffeta', /\btaft|taffeta/i, undefined, OUTER),
  brocade: f('Brokat', 'Brocade', /brokat|brocade/i, undefined, OUTER),
  jacquard: f('Jacquard', 'Jacquard', /jacquard/i, undefined, KNIT),
  crochet: f('Häkelstoff', 'Crochet', /häkel|crochet/i, undefined, TOP),
  mesh: f('Mesh', 'Mesh', /\bmesh|\bnetz(?:stoff|shirt|top)/i, 'technical', TOP),
  // aus Holzfaser
  viscose: f('Viskose', 'Viscose', /viskose|viscose|rayon/i),
  modal: f('Modal', 'Modal', /\bmodal/i, undefined, TOP),
  lyocell: f('Lyocell', 'Lyocell', /lyocell|tencel/i),
  cupro: f('Cupro', 'Cupro', /cupro/i),
  // Leder und Fell
  nubuck: f('Nubuk', 'Nubuck', /nubu[ck]/i, 'leather', OUTER),
  patent: f('Lackleder', 'Patent leather', /lackleder|patent.?leather|\bvinyl/i, 'leather', HEAVY),
  shearling: f('Lammfell', 'Shearling', /lammfell|shearling/i, 'leather', OUTER),
  fauxleather: f(
    'Kunstleder',
    'Faux leather',
    /kunst(?:wild)?leder|leder(?:imitat|[\s-]?optik|[\s-]?look)|(?:faux|vegan|fake|imitation|synthetic|\bpu)[\s-]*(?:leather|suede)|(?:vegan\w*|unecht\w*|\bpu)[\s-]*(?:wild)?leder|(?:leather|suede)[\s-]*(?:effect|look|like|imitation)/i,
    'technical',
    HEAVY,
  ),
  fauxfur: f('Kunstfell', 'Faux fur', /kunstfell|webpelz|fellimitat|(?:faux|fake)[\s-]*fur/i, undefined, OUTER),
  teddy: f('Teddy', 'Teddy', /teddy|sherpa/i, undefined, OUTER),
  fleece: f('Fleece', 'Fleece', /fleece/i, 'technical', KNIT),
  // Sport und Regen
  nylon: f('Nylon', 'Nylon', /nylon|polyamid/i, 'technical'),
  polyester: f('Polyester', 'Polyester', /polyester/i, 'technical'),
  goretex: f('Gore-Tex', 'Gore-Tex', /gore.?tex/i, 'technical', OUTER),
  softshell: f('Softshell', 'Softshell', /soft.?shell/i, 'technical', OUTER),
  ripstop: f('Ripstop', 'Ripstop', /rip.?stop/i, 'technical', HEAVY),
  neoprene: f('Neopren', 'Neoprene', /neopren|scuba/i, 'technical', KNIT),
  acrylic: f('Acryl', 'Acrylic', /polyacryl|\bacryl/i, 'technical', TOP),
  // nur für gescannte eigene Teile: ob Wolle oder Baumwolle, sieht man einem Strickteil nicht an
  knit: f('Strick', 'Knit', /strick|\bknit/i),
} satisfies Record<string, Fabric>;

export type FabricId = keyof typeof FABRICS;
export const FABRIC_IDS = (Object.keys(FABRICS) as FabricId[]).filter((id) => id !== 'knit');

const info = (id: FabricId): Fabric => FABRICS[id];

/** Kleidung, für die ein gewählter Stoff gilt (Schuhe, Mützen, Taschen haben eigene Materialien) */
const CLOTHES: Slot[] = ['top', 'bottom', 'outer'];

/** Welche der gewählten Stoffe gelten für diesen Bereich? */
export function fabricsForSlot(fabrics: FabricId[] | null | undefined, slot: Slot): FabricId[] {
  if (!CLOTHES.includes(slot)) return [];
  return (fabrics ?? []).filter((id) => (info(id)?.on ?? CLOTHES).includes(slot));
}

const parent = (id: FabricId) => info(id)?.of as FabricId | undefined;
/** Merino ist sicher Wolle. Popeline ist meist Baumwolle und Satin manchmal Seide, sicher ist das aber nicht. */
const SURE: FabricId[] = ['wool', 'leather', 'technical'];

/** Wie gut passt der Stoff eines Teils zu den gewählten? 2 = sicher, 1 = kann sein, 0 = nein */
export function fabricMatch(own: FabricId[], wanted: FabricId[]): 0 | 1 | 2 {
  const isKind = (id: FabricId) => wanted.includes(parent(id)!);
  if (own.some((id) => wanted.includes(id) || (isKind(id) && SURE.includes(parent(id)!)))) return 2;
  // Shop nennt nur „Wolle“, gewählt ist Tweed: kann sein. Steht aber „Merino“ dabei, ist es kein Tweed.
  const vague = wanted.some((w) => own.includes(parent(w)!) && !own.some((id) => parent(id) === parent(w)));
  return vague || own.some(isKind) ? 1 : 0;
}

/** Alle Stoffe, die in einem Text vorkommen (Shop-Titel, Material-Angabe) */
export function fabricsInText(text: string): FabricId[] {
  const found = FABRIC_IDS.filter((id) => info(id).re.test(text));
  return found.filter((id) => {
    // Kunstleder ist kein Leder
    if (found.includes('fauxleather') && (id === 'leather' || id === 'suede')) return false;
    // steckt der Oberbegriff nur im Namen („Merinowolle“, „Wildleder“), zählt der genaue Stoff allein
    const kinds = found.filter((x) => parent(x) === id && SURE.includes(id));
    if (!kinds.length) return true;
    return info(id).re.test(kinds.reduce((rest, x) => rest.replace(new RegExp(`(?:${info(x).re.source})\\w*`, 'gi'), ' '), text));
  });
}

const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z]/g, '');

/** Suche beim Tippen: deutscher oder englischer Name (auch der Anfang), sonst ein anderer Name dafür („Tencel“, „Webpelz“) */
export function findFabrics(query: string): FabricId[] {
  const q = plain(query);
  if (!q) return FABRIC_IDS;
  const byName = FABRIC_IDS.filter((id) => Object.values(info(id).name).some((n) => plain(n).includes(q)));
  return [...new Set([...byName, ...FABRIC_IDS.filter((id) => info(id).re.test(query))])];
}

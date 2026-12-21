/**
 * Nischen-Stile (Davin 21.12.): feinere Richtungen als die 8 Style-Chips – z. B. Vintage, Gorpcore, Techwear.
 * Erkannt an Wörtern in Chat-Nachrichten, Inspirationen und Teilenamen. Läuft auf dem Handy und dem Server,
 * ohne KI (kostet nichts).
 */
import type { Product, StyleId } from '@/services/types';

export const NICHES = {
  oldmoney: { en: 'Old Money', de: 'Old Money', words: /old.?money|country.?club|ivy.?league/ },
  quietluxury: { en: 'Quiet Luxury', de: 'Quiet Luxury', words: /quiet.?luxury|stealth.?wealth|loro.?piana|brunello|the.?row\b/ },
  preppy: { en: 'Preppy', de: 'Preppy', words: /preppy|college|varsity|rugby.?shirt|cable.?knit|zopfstrick/ },
  streetwear: { en: 'Streetwear', de: 'Streetwear', words: /streetwear|street.?style|hype|skate|oversized.?hoodie|baggy/ },
  vintage: { en: 'Vintage / Retro', de: 'Vintage / Retro', words: /vintage|retro|70s|80s|90s|70er|80er|90er|second.?hand|thrift/ },
  y2k: { en: 'Y2K', de: 'Y2K', words: /y2k|2000s|2000er|low.?rise/ },
  minimal: { en: 'Minimalist', de: 'Minimalistisch', words: /minimal|clean.?look|capsule|kapsel/ },
  scandi: { en: 'Scandi', de: 'Skandi', words: /scandi|skandi|copenhagen|kopenhagen|\bcos\b|\barket\b/ },
  gorpcore: { en: 'Gorpcore / Outdoor', de: 'Gorpcore / Outdoor', words: /gorpcore|outdoor|hiking|wander|fleece|arc.?teryx|salomon|north.?face|trail/ },
  techwear: { en: 'Techwear', de: 'Techwear', words: /techwear|tech.?wear|utility|cargo/ },
  workwear: { en: 'Workwear', de: 'Workwear', words: /workwear|carhartt|dickies|chore|worker|arbeitsjacke/ },
  western: { en: 'Western', de: 'Western', words: /western|cowboy|fransen|fringe/ },
  boho: { en: 'Boho', de: 'Boho', words: /boho|hippie|festival|häkel|crochet/ },
  darkacademia: { en: 'Dark Academia', de: 'Dark Academia', words: /dark.?academia|tweed|bibliothek|library/ },
  grunge: { en: 'Grunge / Rock', de: 'Grunge / Rock', words: /grunge|rockig|rock.?n.?roll|punk|band.?shirt|nieten|\bstuds?\b/ },
  sporty: { en: 'Athleisure', de: 'Athleisure', words: /athleisure|sporty|sportlich|track.?suit|trainingsanzug|gym/ },
  designer: {
    en: 'Designer look',
    de: 'Designer-Look',
    words: /designer|luxus|luxury|gucci|prada|dior|saint.?laurent|celine|bottega|loewe|miu.?miu|balenciaga|hermès|hermes/,
  },
} as const;

export type NicheId = keyof typeof NICHES;
export const NICHE_IDS = Object.keys(NICHES) as NicheId[];

/** Style-Chip → passende Nische (damit Chips und Nischen dieselbe Sprache sprechen) */
const FROM_STYLE: Partial<Record<StyleId, NicheId>> = {
  oldmoney: 'oldmoney',
  minimal: 'minimal',
  streetwear: 'streetwear',
  sporty: 'sporty',
  boho: 'boho',
};

/** Welche Nischen kommen in diesem Text vor? (jede höchstens einmal) */
export function nichesInText(text: string): NicheId[] {
  const t = text.toLowerCase();
  return NICHE_IDS.filter((id) => NICHES[id].words.test(t));
}

/** Nischen eines Shop-Teils: Name, Marke, Style-Chips; Luxus-Teile zählen zum Designer-Look */
export function nichesOfProduct(p: Pick<Product, 'name' | 'brand' | 'styles' | 'tier'>): NicheId[] {
  const found = new Set(nichesInText(`${p.name.de} ${p.name.en} ${p.brand}`));
  p.styles.forEach((s) => FROM_STYLE[s] && found.add(FROM_STYLE[s]!));
  if (p.tier === 'luxury') found.add('designer');
  return [...found];
}

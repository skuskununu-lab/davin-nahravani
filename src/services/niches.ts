/**
 * Nischen-Stile (Davin 21.12.): feinere Richtungen als die 8 Style-Chips – z. B. Vintage, Gorpcore, Techwear.
 * Erkannt an Wörtern in Chat-Nachrichten und Teilenamen. Läuft auf dem Handy und dem Server,
 * ohne KI (kostet nichts).
 */
import type { OutfitRequest, Product, StyleId } from '@/services/types';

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

/** Worte für die 8 festen Stile: eigene Namen (deutsch/englisch) und was man sonst dazu sagt */
const STYLE_WORDS: Record<StyleId, RegExp> = {
  oldmoney: /old.?money|quiet.?luxury|preppy|ivy.?league|country.?club/,
  minimal: /minimal|schlicht|clean|scandi|skandi/,
  streetwear: /street|skate|hype|baggy|y2k|techwear|hip.?hop/,
  smartcasual: /smart.?casual/,
  sporty: /sport|gym|athleisure|gorpcore|trainingsanzug|track.?suit/,
  classic: /klassisch|classic|elegant|business/,
  boho: /boho|hippie|festival/,
  avantgarde: /mutig|\bbold\b|avant.?garde|goth|punk|grunge|extravagant|ausgefallen|cyber/,
};

/** Stil in eigenen Worten → die nächsten festen Stile (höchstens 3), für alles, was ohne KI rechnet */
export function stylesInText(text: string): StyleId[] {
  const t = text.toLowerCase();
  return (Object.keys(STYLE_WORDS) as StyleId[]).filter((id) => STYLE_WORDS[id].test(t)).slice(0, 3);
}

/**
 * Angetippte Richtungen, Stile aus „Weitere Stile“ und eigene Worte zusammen (Davin 22.12.): „Streetwear“ + „mit viel
 * Silber“ → „Streetwear, mit viel Silber“. So bekommt die KI alles in einem Satz, ohne zusätzlichen Aufruf.
 */
export function withStyleWords(request: OutfitRequest, name: (style: StyleId) => string): OutfitRequest {
  const own = request.styleText?.trim() ?? '';
  const looks = (request.looks ?? []).filter((look) => !own.toLowerCase().includes(look.toLowerCase()));
  const text = [...looks, own].filter(Boolean).join(', ');
  if (!text) return request;
  const inText = stylesInText(text);
  const picked = request.styles.filter((s) => !inText.includes(s));
  return { ...request, styles: [...picked, ...inText].slice(0, 3), styleText: [...picked.map(name), text].join(', ') };
}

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

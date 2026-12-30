/**
 * Stilbilder verstehen (Davin 25.12., Phase 2): jeder Stil zählt, auch gemischte und unbekannte. Geprüft wird, was die App
 * aus der Beschreibung der KI macht – nicht, wie gut die echte KI Fotos liest.
 * @jest-environment node
 */
import { stylesNamed } from '@/data/styleLibrary';
import { hintFor, hintFromNote, lookOf, photosIn, splitWish } from '@/data/styleReading';
import { finishPlan } from '@/services/ai/claude-stylist.server';
import { geminiStylist } from '@/services/ai/gemini-stylist.server';
import { photosKey } from '@/services/ai/research';
import { demoProvider } from '@/services/products';
import { byStyle } from '@/services/products/styleScore';
import { resetSubrequests } from '@/services/subrequests.server';
import { learnFromLooks, topPreferences } from '@/services/taste';
import { defaultRequest, emptyTaste, type Product } from '@/services/types';

const names = (text: string) => stylesNamed(text).map((s) => s.name);
const request = { ...defaultRequest(), gender: 'men' as const, temperature: null };
const images = [{ base64: 'AAAA', mimeType: 'image/png' }];

it('kennt alle Beispiele aus Davins Auftrag', () => {
  const list =
    'Goth,Romantic Goth,Cyber Goth,Emo,Punk,Grunge,Dark Academia,Metal,Alternative,Indie Sleaze,Scene,Gothic Lolita,Streetwear,Skatewear,Hypebeast,Urban,Hip-Hop Fashion,Techwear,Gorpcore,Blokecore,Basketball,Japanese Streetwear,Tracksuit,Sportswear,Athleisure,Retro Sportswear,Football Casual,Running,Vintage Sportswear,Tennis,Motorsport,Old Money,Quiet Luxury,Classic,Preppy,Business Casual,Smart Casual,Modern Classic,Italian Style,French Chic,Scandinavian Minimalism,Y2K,McBling,Coquette,Balletcore,Clean Girl,Mob Wife,Office Siren,Avant-Garde,Maximalism,Eclectic,Minimalism,Vintage,Retro,Boho,Western,Cottagecore,Fairycore,Coastal,Workwear,Military-inspired,Utility,Normcore,Japanese Fashion,Korean Fashion,Casual,Resort Wear,Street Goth,Darkwear';
  expect(list.split(',').filter((s) => !names(s).length)).toEqual([]);
});

it('verwechselt ähnlich klingende Stile nicht', () => {
  expect(names('Blokecore')).toEqual(['Vintage sportswear / 90s (blokecore)']);
  expect(names('Vintage')).toEqual(['Vintage']);
  expect(names('Smart Casual')).toEqual(['Smart casual']);
  expect(names('Football Casual')).toEqual(['Football casual / terrace']);
  expect(names('Goth with streetwear influence')).toEqual(['Goth', 'Streetwear / hype']);
  expect(names('silver metal zip, classic leather')).toEqual([]);
});

it('trennt Bilder und Stil-Namen', () => {
  expect(photosIn('Goth with streetwear: black lace top, wide trousers | Photo 2: Western, suede jacket')).toEqual([
    { name: 'Goth with streetwear', text: 'black lace top, wide trousers' },
    { name: 'Western', text: 'suede jacket' },
  ]);
  expect(photosIn('')).toEqual([]);
});

it('ein unbekannter Stil zählt über das, was zu sehen ist', () => {
  const hint = hintFor({ seen: 'Dark cabaret: black velvet blazer, wide pleated trousers, lace shirt, no logos' })!;
  expect(hint.typical).toEqual(expect.arrayContaining(['velvet', 'pleated', 'oversized', 'lace']));
  expect(hint.typical).not.toContain('logo');
  expect(hintFor({ seen: 'something nobody knows' })).toBeUndefined();
});

it('Mischstil: beide Richtungen zählen, das Unpassende kommt vom Hauptstil', () => {
  const mix = hintFor({ seen: 'Old money with streetwear: cable knit, baggy jeans' })!;
  expect(mix.typical).toEqual(expect.arrayContaining(['cable', 'oversized']));
  const main = hintFor({ words: 'Old money' })!;
  expect(mix.avoid).toEqual(main.avoid.filter((t) => !mix.typical.includes(t)));
});

it('was auf mehreren Bildern vorkommt, zählt; Einmaliges nur bei einem einzelnen Bild', () => {
  const seen =
    'Dusk look: black leather jacket, wide trousers | Dusk look: grey knit, wide trousers | Dusk look: leather coat, wide jeans, suede boots';
  expect(hintFor({ seen })!.typical.sort()).toEqual(['leather', 'oversized']);
  expect(hintFor({ seen: 'Dusk look: suede boots' })!.typical).toEqual(['suede']);
});

it('Worte verstärken, schwächen oder schließen aus, was die Bilder zeigen', () => {
  expect(splitWish('etwas eleganter und weniger sportlich, ohne Leder und Nieten')).toMatchObject({
    unwanted: 'sportlich, Leder und Nieten',
  });
  const seen = 'Minimal with streetwear: grey track jacket, wide leather trousers';
  const plain = hintFor({ seen })!;
  expect(plain.typical).toEqual(expect.arrayContaining(['sporty', 'leather', 'oversized']));
  const less = hintFor({ seen, words: 'etwas eleganter und weniger sportlich, ohne Leder' })!;
  expect(less.typical).toContain('oversized');
  ['sporty', 'leather'].forEach((t) => {
    expect(less.typical).not.toContain(t);
    expect(less.avoid).toContain(t);
  });
  // auch im Chat; ein abgelehnter Stil ist kein Wunsch
  expect(hintFor({ seen, message: 'bitte nichts Sportliches, weniger sportlich' })!.avoid).toContain('sporty');
  expect(hintFor({ message: 'bitte kein Streetwear' })?.typical ?? []).toEqual([]);
  // „nicht nur“ schließt nichts aus
  expect(splitWish('nicht nur Leder').unwanted).toBe('');
});

it('Bilder und Worte zusammen: beide Stile zählen', () => {
  const both = hintFor({ seen: 'Goth: black lace top', words: 'mit etwas Western' })!;
  expect(both.typical).toEqual(expect.arrayContaining([...hintFor({ words: 'Goth' })!.typical, 'western', 'suede']));
});

it('kennt die Sammlung den genannten Stil nicht, hilft die Recherche', () => {
  const note = 'STYLE: Dark cabaret\nMust-haves: velvet blazer, lace shirt, no sneakers. Avoid: denim, sporty pieces';
  expect(hintFromNote(note)).toMatchObject({ typical: ['lace', 'velvet'], avoid: ['denim', 'sporty'] });
  expect(hintFromNote('STYLE: open\nvelvet')).toBeUndefined();
  expect(hintFromNote('')).toBeUndefined();
});

it('die Auswahl folgt dem Bild auch bei einem unbekannten Stil', async () => {
  const piece = (name: string) =>
    ({ id: name, slot: 'bottom', type: 'trousers', name: { de: name, en: name }, brand: name, colorHex: '#111111', fabrics: [], price: 100, source: 'channel3' }) as unknown as Product;
  const res = await finishPlan(
    {
      style: 'Dark cabaret: black velvet blazer, wide trousers, lace shirt',
      outfits: [{ title: 'Look', description: '', pieces: [{ type: 'trousers', query: "men's black trousers", maxPrice: null }] }],
    } as never,
    { locale: 'de', request, images },
    request,
    { ...demoProvider, defer: true },
    'gemini',
  );
  const { style } = res.deferred!.plans[0];
  const list = [piece('Black Trousers'), piece('Black Wide Trousers')];
  expect(byStyle(list, { type: 'trousers', query: "men's black trousers", style }, request)[0]).toBe(list[1]);
  expect(res.seenLook!.styles).toEqual({ 'Dark cabaret': 1 });
});

describe('Stil-Profil', () => {
  const seen =
    'Grunge with streetwear: black leather jacket, wide black jeans | Grunge: grey t-shirt, wide trousers | Dark cabaret: velvet blazer, wide trousers';

  it('merkt sich Stile, Schnitte, Stoffe und Farben mit der Zahl der Bilder', () => {
    const look = lookOf(seen)!;
    expect(look.styles).toEqual({ Grunge: 2, 'Streetwear / hype': 0.5, 'Dark cabaret': 1 });
    expect(look.traits).toMatchObject({ oversized: 3, leather: 1, velvet: 1 });
    expect(look.colors).toMatchObject({ black: 1, grey: 1 });
    expect(lookOf('')).toBeUndefined();
  });

  it('Wiederkehrendes steht sofort im Profil, Einmaliges erst beim zweiten Mal', () => {
    const once = learnFromLooks(emptyTaste(), lookOf(seen)!);
    expect(topPreferences(once)).toMatchObject({ looks: ['Grunge'], traits: ['oversized'] });
    const twice = learnFromLooks(once, lookOf('Dark cabaret: velvet coat, slim trousers')!);
    expect(topPreferences(twice)).toMatchObject({ looks: ['Grunge', 'Dark cabaret'], traits: ['oversized', 'velvet'] });
  });
});

describe('dieselben Fotos noch einmal', () => {
  const outfits = [{ title: 'A', description: '', pieces: [{ type: 'tshirt', query: "men's black t-shirt", maxPrice: null }] }];
  const reading = 'Goth: black lace top, slim leather trousers, platform boots, silver cross, long narrow silhouette, matte black, loud details';
  const fetchMock = jest.fn();
  const sent = () => fetchMock.mock.calls.map((c) => JSON.stringify(JSON.parse(c[1].body)));
  const ask = (body: object = {}) => {
    resetSubrequests();
    return geminiStylist({ locale: 'de', request, images, ...body }, { ...demoProvider, defer: true });
  };
  beforeEach(() => {
    process.env.GEMINI_API_KEY = 'test';
    fetchMock.mockReset().mockImplementation(async (url: string, init: { body: string }) => {
      const text = String(url).includes('flash-lite')
        ? 'STYLE: Goth\nPalette: black'
        : JSON.stringify({ ...(init.body.includes('"style"') ? { style: reading } : {}), outfits, reply: '', suggestions: [] });
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200 });
    });
    global.fetch = fetchMock as never;
  });

  it('die KI sieht die Fotos einmal an, danach reicht die Beschreibung', async () => {
    const first = await ask();
    expect(sent().filter((b) => b.includes('inline_data'))).toHaveLength(2);
    expect(first.reading).toEqual({ key: await photosKey(images), text: reading });
    expect(first.seenLook!.styles).toEqual({ Goth: 1 });

    fetchMock.mockClear();
    const again = await ask({ research: [first.reading!, first.research!] });
    expect(sent()).toHaveLength(1);
    expect(sent()[0]).not.toContain('inline_data');
    expect(sent()[0]).toContain('platform boots');
    // gleiche Stil-Regeln für die Auswahl, aber nichts doppelt gelernt
    expect(again.deferred!.plans[0].style).toEqual(first.deferred!.plans[0].style);
    expect(again).not.toHaveProperty('seenLook');
    expect(again).not.toHaveProperty('reading');
  });

  it('andere Fotos werden neu angesehen', async () => {
    const first = await ask();
    fetchMock.mockClear();
    await ask({ images: [{ base64: 'BBBB', mimeType: 'image/png' }], research: [first.reading!, first.research!] });
    expect(sent().filter((b) => b.includes('inline_data'))).toHaveLength(2);
  });
});

// Sätze aus dem Test mit der echten KI (25.12.2026, 8 Stilbilder)
describe('was die echte KI geschrieben hat', () => {
  it('nimmt einen zweiten Stil nur, wenn etwas davon zu sehen ist', () => {
    const techwear =
      'Techwear with Cyberpunk : black form-fitting turtleneck top, black tactical multi-pocket strap cargo pants, combat lug-sole boots, chest harness bag, matte jersey and nylon textures';
    const hint = hintFor({ seen: techwear })!;
    expect(hint.typical).toContain('cargo');
    expect(hint.typical).not.toContain('graphic');
    expect(hint.typical).not.toContain('shiny');
    expect(lookOf('Grunge with sporty elements: black band t-shirt, washed jeans, combat boots')!.styles).toEqual({ Grunge: 1 });
  });

  it('erkennt den Hauptstil auch hinter einem Beiwort', () => {
    const seen = 'Retro Gorpcore with 90s outdoor influences: pink hooded shell jacket over a patterned plum fleece pullover';
    const { styles, traits } = lookOf(seen)!;
    expect(Object.keys(styles)[0]).toBe('Gorpcore / outdoor');
    expect(styles['Gorpcore / outdoor']).toBe(1);
    expect(traits.print).toBe(1);
  });

  it('macht aus einem langen Stil-Namen nicht zwei Stile', () => {
    const seen =
      'Russian post-Soviet street style : green zip track jacket with white stripes, matching track pants, black sneakers';
    expect(lookOf(seen)!.styles).toEqual({ 'Russian / post-Soviet street style': 1 });
  });
});

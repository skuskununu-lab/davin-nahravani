/**
 * Davins Liste vom 22.12. 18:09: alle Stoffe mit Suche, Stil in eigenen Worten.
 * @jest-environment node
 */
import { FABRIC_IDS, FABRICS, fabricMatch, fabricsForSlot, fabricsInText, findFabrics } from '@/data/fabrics';
import { STYLES } from '@/data/options';
import de from '@/i18n/de';
import en from '@/i18n/en';
import { buildUserText, researchWords, styleMessage } from '@/services/ai/claude-stylist.server';
import { trendPlan } from '@/services/ai/plan';
import { stylesInText, withStyleWords } from '@/services/niches';
import { defaultRequest, emptyTaste, normalizeRequest, STYLE_TEXT_MAX, type OutfitRequest } from '@/services/types';

const request = (patch: Partial<OutfitRequest>) => normalizeRequest({ ...defaultRequest(), gender: 'men', ...patch });
const text = (patch: Partial<OutfitRequest>, images: { base64: string; mimeType: string }[] = []) => {
  const req = request(patch);
  return buildUserText({ request: req, taste: emptyTaste(), locale: 'de', images } as never, req);
};

describe('Stoffe', () => {
  it('jeder Stoff hat zwei Namen, keiner kommt doppelt vor, und man findet ihn über beide', () => {
    for (const lang of ['de', 'en'] as const) {
      const names = FABRIC_IDS.map((id) => FABRICS[id].name[lang]);
      expect(new Set(names).size).toBe(names.length);
      FABRIC_IDS.forEach((id) => expect(findFabrics(FABRICS[id].name[lang])).toContain(id));
    }
  });
  it('jeder Stoff wird in einem Shop-Titel mit seinem Namen erkannt', () => {
    // „Funktion“ steht so in keinem Titel (dort heißt es Polyester, Nylon, Gore-Tex), „Oxford“ allein ist meist ein Schuh
    FABRIC_IDS.filter((id) => id !== 'technical' && id !== 'oxford').forEach((id) => {
      expect(fabricsInText(`Jacke aus ${FABRICS[id].name.de}`)).toContain(id);
      expect(fabricsInText(`${FABRICS[id].name.en} jacket`)).toContain(id);
    });
  });
  it('Oxford nur beim Hemd, nicht beim Schuh', () => {
    expect(fabricsInText('Oxford-Hemd in Weiß')).toContain('oxford');
    expect(fabricsInText('Oxford Schuhe aus Leder')).toEqual(['leather']);
  });
  it.each([
    ['', FABRIC_IDS.length],
    ['sam', 1],
    ['xyz', 0],
  ])('Suche „%s“ zeigt %i', (q, n) => expect(findFabrics(q)).toHaveLength(n));
  it('Samt gewählt: Samt passt, Baumwolle allein nicht', () => {
    expect(fabricMatch(['velvet'], ['velvet'])).toBe(2);
    expect(fabricMatch(['cotton'], ['velvet'])).toBe(0);
    expect(fabricMatch(['merino'], ['wool'])).toBe(2);
    expect(fabricMatch(['merino'], ['tweed'])).toBe(0);
  });
  it('gilt nie für Schuhe, Mützen und Taschen', () => {
    (['shoes', 'head', 'accessory'] as const).forEach((slot) => expect(fabricsForSlot(FABRIC_IDS, slot)).toEqual([]));
  });
  it('die Suche ohne KI schreibt den Stoff in die Suchtexte', () => {
    const plans = trendPlan(request({ fabrics: ['velvet'] }), { locale: 'de', seed: 1 });
    const queries = plans.flatMap((p) => p.pieces).map((p) => p.query);
    expect(queries.some((q) => /Samt/.test(q))).toBe(true);
  });
  it('ein Stoff für alles: der Satz an die KI ist derselbe wie bisher', () => {
    expect(text({ fabrics: ['wool'] })).toContain(
      'Fabrics are binding: tops, bottoms and outerwear must be made of wool; write the fabric into each of these search texts.',
    );
  });
});

describe('Stil in eigenen Worten', () => {
  it('geht an die KI und ersetzt die festen Stile', () => {
    const t = text({ styleText: 'Gothic mit viel Silber', styles: ['avantgarde'] });
    expect(t).toContain('"Gothic mit viel Silber"');
    expect(t).toContain('also when it is unusual or niche');
    expect(t).not.toContain('avantgarde');
  });
  it('ohne eigene Worte bleibt alles wie bisher', () => {
    const t = text({ styles: ['minimal'] });
    expect(t).toContain('minimal');
    expect(t).not.toContain('own words');
  });
  it('mit Fotos gelten Fotos und Worte zusammen', () => {
    const t = text({ styleText: 'nur dunkler' }, [{ base64: 'x', mimeType: 'image/jpeg' }]);
    expect(t).toContain('together with the photos');
  });
  it('die Recherche bekommt die Worte mit', () => {
    expect(researchWords(' hi ', request({ styleText: 'Gothic' }))).toBe('hi. Style: Gothic');
    expect(researchWords('hi', request({}))).toBe('hi');
  });
  it('die Recherche kennt die auf der Startseite gewählten Stile (mit Fotos zählen nur die Fotos)', () => {
    const r = request({ styles: ['oldmoney'] });
    expect(researchWords('für eine Hochzeit', r)).toMatch(/^für eine Hochzeit\. Style chosen before .*: oldmoney$/);
    expect(researchWords('für eine Hochzeit', r, true)).toBe('für eine Hochzeit');
  });
  it('„Günstiger“ behält den Stil von vorher statt einen neuen zu erfinden', () => {
    const history = ['Gorpcore für Herbst', 'Wärmer', 'Danke'].flatMap((text) => [
      { role: 'user' as const, text },
      { role: 'assistant' as const, text: 'Gern!' },
    ]);
    for (const message of ['Günstiger', 'etwas wärmer bitte', 'Cheaper'])
      expect(styleMessage({ message, history })).toBe('Gorpcore für Herbst');
    expect(styleMessage({ message: 'Günstiger' })).toBeUndefined();
    expect(styleMessage({ message: 'Günstiger, aber Streetwear', history })).toBe('Günstiger, aber Streetwear');
    // Formular ohne Nachricht: der Chat von vorher zählt nicht
    expect(styleMessage({ history })).toBeUndefined();
  });
  it('höchstens 200 Zeichen, leer zählt nicht', () => {
    expect(request({ styleText: 'x'.repeat(500) }).styleText).toHaveLength(STYLE_TEXT_MAX);
    expect(request({ styleText: '   ' }).styleText).toBeNull();
  });
  it('angetippte Richtungen und eigene Worte gehen zusammen an die KI', () => {
    const both = (r: Partial<OutfitRequest>) => withStyleWords(request(r), (s) => de.styles[s]);
    const r = both({ styles: ['streetwear'], styleText: 'mit viel Silber' });
    expect(r.styleText).toBe('Streetwear, mit viel Silber');
    expect(r.styles).toEqual(['streetwear']);
    expect(text(r)).toContain('"Streetwear, mit viel Silber"');
    // nur angetippt: wie früher als feste Richtung, nur Worte: genau die Worte
    expect(both({ styles: ['streetwear'] })).toMatchObject({ styles: ['streetwear'], styleText: null });
    expect(both({ styleText: 'Gothic' })).toMatchObject({ styles: ['avantgarde'], styleText: 'Gothic' });
    // steht die Richtung schon im Text, kommt sie nicht doppelt
    expect(both({ styles: ['oldmoney'], styleText: 'Old Money in Blau' }).styleText).toBe('Old Money in Blau');
  });
  it('die Namen der festen Stile werden wiedererkannt', () => {
    STYLES.forEach((s) => {
      expect(stylesInText(de.styles[s])).toEqual([s]);
      expect(stylesInText(en.styles[s])).toEqual([s]);
    });
    expect(stylesInText('Fliegenfischer-Look')).toEqual([]);
  });
});

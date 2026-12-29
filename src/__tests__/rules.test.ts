/**
 * Die festen Regeln: Budget, Damen/Herren, Chat schlägt Formular, eigene Teile.
 */
import { CATALOG } from '@/data/catalog';
import { BUDGET_STOPS } from '@/data/options';
import i18n from '@/i18n';
import { demoStylist } from '@/services/ai/demo-stylist';
import { applyChatMessage, generateOutfits } from '@/services/ai/engine';
import { ownedTypes, avoidedTypes, detectAudience, fitsAudience, parseAge, parseBudget, parseSize } from '@/services/ai/intent';
import { euroText, fitToBudget, outfitTotal } from '@/services/products/budget';
import { defaultRequest, normalizeRequest, type OutfitRequest, type Product } from '@/services/types';

describe('parseBudget', () => {
  it.each([
    ['Ich will Sachen für 300 €', 300, false],
    ['300€ bitte', 300, false],
    ['bis 300 Euro', 300, false],
    ['€ 450 maximal', 450, false],
    ['Budget 1.500', 1500, false],
    ['max. 2 000 €', 2000, false],
    ['unter 250', 250, false],
    ['höchstens 120 € pro Teil', 120, true],
    ['80 Euro je Teil', 80, true],
    ['up to €200 per item', 200, true],
    ['under €1,500', 1500, false],
    ['etwa 1.234,50 €', 1234, false],
  ])('%s → %d', (text, amount, perItem) => {
    expect(parseBudget(text)).toEqual({ kind: 'amount', amount, perItem });
  });

  // Budget-Regler im Chat: was er schreibt, muss die App auch wieder genau so lesen (Deutsch und Englisch)
  it.each(['de', 'en'] as const)('versteht jeden Betrag vom Budget-Regler: %s', (lng) => {
    const wrong = BUDGET_STOPS.filter((v) => v !== null).filter((v) => {
      const intent = parseBudget(i18n.t('chat.budgetMessage', { lng, n: euroText(v, lng) }));
      return intent?.kind !== 'amount' || intent.amount !== v || intent.perItem;
    });
    expect(wrong).toEqual([]);
    expect(parseBudget(i18n.t('chat.budgetMessageNone', { lng }))).toEqual({ kind: 'clear' });
  });

  it('versteht "Budget egal"', () => {
    expect(parseBudget('Preis ist egal, Hauptsache schön')).toEqual({
      kind: 'clear',
    });
  });

  it('verwechselt Temperaturen und kleine Zahlen nicht mit Geld', () => {
    expect(parseBudget('es hat 12 Grad')).toBeNull();
    expect(parseBudget('bis 20 Grad warm')).toBeNull();
    expect(parseBudget('unter 15 °C')).toBeNull();
    expect(parseBudget('3 Outfits bitte')).toBeNull();
  });
});

describe('detectAudience', () => {
  it.each([
    ['Ich will ein Herren-Outfit', 'men'],
    ['Herrenoutfit für die Hochzeit', 'men'],
    ['für meinen Mann', 'men'],
    ['something for men', 'men'],
    ['Damen bitte', 'women'],
    ['für meine Frau', 'women'],
    ["women's look", 'women'],
    ['erst Damen, nein doch lieber Herren', 'men'],
  ])('%s → %s', (text, expected) => {
    expect(detectAudience(text)).toBe(expected);
  });

  it('erkennt nichts, wenn nichts gesagt wird', () => {
    expect(detectAudience('etwas wärmer bitte')).toBeNull();
    expect(detectAudience('Damenschuhe sind schön')).toBe('women');
  });
});

describe('fitsAudience', () => {
  const base = CATALOG.find((p) => p.type === 'sneakers')!;
  it('lässt keine Damen-Teile in Herren-Outfits', () => {
    expect(fitsAudience({ ...base, type: 'heels', gender: 'unisex' }, 'men')).toBe(false);
    expect(fitsAudience({ ...base, gender: 'women' }, 'men')).toBe(false);
    expect(fitsAudience({ ...base, name: { de: 'Damen Sneaker', en: 'Damen Sneaker' } }, 'men')).toBe(false);
    expect(fitsAudience({ ...base, name: { de: 'Herren Dress Shirt', en: '' }, gender: 'men' }, 'men')).toBe(true);
    expect(fitsAudience(base, 'men')).toBe(true);
  });
  it('erkennt „W“ und „WMNS“ allein im Namen als Damen, Bundweiten nicht (Davin 29.12.)', () => {
    const forMen = (name: string) => fitsAudience({ ...base, gender: 'men', name: { de: name, en: name } }, 'men');
    ['W SOPRANO BOOT', 'The Dry Boot W', 'WMNS Dunk Low', 'Tailored Trousers WMNS', "W's Down Jacket"].forEach((name) =>
      expect([name, forMen(name)]).toEqual([name, false]),
    );
    ['Jeans W32 L34', 'Jeans W 32 L 34', 'Jacket W/ Hood', 'Wool Coat', 'M Soprano Boot'].forEach((name) =>
      expect([name, forMen(name)]).toEqual([name, true]),
    );
    const women = { ...base, gender: 'women' as const, name: { de: 'W SOPRANO BOOT', en: 'W SOPRANO BOOT' } };
    expect(fitsAudience(women, 'women')).toBe(true);
  });
  it('nimmt nie Kinderartikel (Regel 6h)', () => {
    const named = (de: string) => ({ ...base, gender: 'men' as const, name: { de, en: de } });
    expect(fitsAudience(named('Ua Vibe Webstoff Windbreaker Für Jungen'), 'men')).toBe(false);
    expect(fitsAudience(named('Kids Hoodie'), 'men')).toBe(false);
    expect(fitsAudience({ ...named('Mädchen Kleid'), gender: 'women' }, 'women')).toBe(false);
    expect(fitsAudience(named('Herren Windbreaker'), 'men')).toBe(true);
  });
  it('eigene Teile passen immer', () => {
    expect(fitsAudience({ ...base, source: 'own', gender: 'women' }, 'men')).toBe(true);
  });
});

describe('Chat schlägt Formular (Demo-KI)', () => {
  const form: OutfitRequest = {
    ...defaultRequest(),
    gender: 'women',
    budget: 'luxury',
    temperature: 6,
  };

  it('Herren + 300 € im Chat: nur Herren-Teile, nie über 300 €', () => {
    const res = demoStylist({
      locale: 'de',
      request: form,
      message: 'Ich will ein Herren-Outfit für 300 €',
      seed: 7,
    });
    expect(res.request.gender).toBe('men');
    expect(res.request.maxBudget).toBe(300);
    expect(res.request.budget).toBeNull(); // "Luxus" aus dem Formular zählt nicht mehr
    expect(res.outfits).toHaveLength(3);
    res.outfits.forEach((o) => {
      expect(o.items.every((p) => fitsAudience(p, 'men'))).toBe(true);
      expect(outfitTotal(o.items)).toBeLessThanOrEqual(300);
    });
    expect(res.reply).toContain('300');
  });

  it('"Luxus" im Formular, aber 300 € – über viele Zufallswerte nie drüber', () => {
    for (let seed = 1; seed < 40; seed++) {
      const outfits = generateOutfits({ ...form, maxBudget: 300 }, { seed });
      outfits.forEach((o) => expect(outfitTotal(o.items)).toBeLessThanOrEqual(300));
    }
  });

  it('Budget pro Teil gilt für jedes Teil', () => {
    const outfits = generateOutfits({ ...defaultRequest(), maxItemPrice: 60, temperature: 5 }, { seed: 3 });
    outfits.flatMap((o) => o.items).forEach((p) => expect(p.price).toBeLessThanOrEqual(60));
  });

  it('günstiger senkt ein gesetztes Budget', () => {
    const { request } = applyChatMessage({ ...defaultRequest(), maxBudget: 500 }, 'etwas günstiger bitte', 'de');
    expect(request.maxBudget).toBe(350);
  });

  it('Herren-Outfits enthalten nie Pumps oder Röcke', () => {
    for (let seed = 1; seed < 30; seed++) {
      generateOutfits(
        {
          ...defaultRequest(),
          gender: 'men',
          occasion: 'wedding',
          temperature: 22,
        },
        { seed },
      )
        .flatMap((o) => o.items)
        .forEach((p) => {
          expect(p.type).not.toBe('heels');
          expect(p.type).not.toBe('skirt');
          expect(p.gender).not.toBe('women');
        });
    }
  });
});

describe('eigene Teile', () => {
  const own: Product = {
    ...CATALOG.find((p) => p.type === 'coat')!,
    id: 'own-coat',
    source: 'own',
    price: 0,
    name: { de: 'Mein Mantel', en: 'My coat' },
  };

  it('sind in jedem Outfit, kosten nichts und ersetzen den Bereich', () => {
    const outfits = generateOutfits({ ...defaultRequest(), temperature: 20, maxBudget: 200 }, { seed: 5, ownItems: [own] });
    expect(outfits).toHaveLength(3);
    outfits.forEach((o) => {
      expect(o.items.filter((p) => p.slot === 'outer').map((p) => p.id)).toEqual(['own-coat']);
      expect(outfitTotal(o.items)).toBeLessThanOrEqual(200);
    });
  });

  it('Demo-KI fragt erst nach, wenn askFirst gesetzt ist', () => {
    const res = demoStylist({
      locale: 'de',
      request: defaultRequest(),
      askFirst: true,
      ownItems: [own],
    });
    expect(res.outfits).toEqual([]);
    expect(res.reply).toContain('Mein Mantel');
    expect(res.suggestions?.length).toBeGreaterThan(1);
  });
});

describe('fitToBudget', () => {
  const p = (id: string, slot: Product['slot'], price: number): Product => ({
    ...CATALOG[0],
    id,
    slot,
    price,
    source: 'demo',
  });

  it('tauscht das teuerste Teil gegen ein günstigeres', () => {
    const items = [p('coat', 'outer', 400), p('top', 'top', 50), p('pants', 'bottom', 60), p('shoes', 'shoes', 90)];
    const res = fitToBudget(
      items,
      { outer: [p('coat2', 'outer', 150), p('coat3', 'outer', 90)] },
      { maxBudget: 350, maxItemPrice: null },
    );
    expect(res.budget).toEqual({ max: 350, total: 350, ok: true });
    expect(res.items.map((i) => i.id)).toContain('coat2');
  });

  it('lässt notfalls Accessoires weg und meldet, wenn es nicht reicht', () => {
    const items = [p('top', 'top', 200), p('bag', 'accessory', 100), p('pants', 'bottom', 200), p('shoes', 'shoes', 200)];
    const res = fitToBudget(items, {}, { maxBudget: 500, maxItemPrice: null });
    expect(res.items.map((i) => i.id)).not.toContain('bag');
    expect(res.budget?.ok).toBe(false);
  });
});

it('normalizeRequest macht alte Anfragen (mit Unisex) gültig', () => {
  const r = normalizeRequest({
    gender: 'unisex' as never,
    styles: ['minimal'],
  });
  expect(r.gender).toBe('women');
  expect(r.maxBudget).toBeNull();
  expect(r.ownItemIds).toEqual([]);
});

describe('Alter und Größe', () => {
  it('liest Alter und Größe aus dem Chat', () => {
    expect(parseAge('Ich bin 45 Jahre alt')).toBe(45);
    expect(parseAge('ich bin 23')).toBe(23);
    expect(parseAge('bis 300 €')).toBeNull();
    expect(parseAge('ich bin 30 € …')).toBeNull();
    expect(parseSize('Größe M bitte')).toBe('M');
    expect(parseSize('size xxl')).toBe('XXL');
    expect(parseSize('mittel')).toBeNull();
  });

  it('ältere Leute bekommen keine Caps, Hoodies oder Bucket Hats', () => {
    for (const seed of [1, 2, 3, 4]) {
      const outs = generateOutfits({ ...defaultRequest(), gender: 'men', occasion: 'everyday', age: 66 }, { seed });
      outs.forEach((o) => expect(o.items.some((p) => ['cap', 'hoodie', 'bucket'].includes(p.type))).toBe(false));
    }
  });

  it('Jüngere bekommen lässigere Outfits als Ältere', () => {
    const avg = (age: number) => {
      const items = [1, 2, 3, 4, 5].flatMap((seed) =>
        generateOutfits({ ...defaultRequest(), gender: 'women', occasion: 'everyday', age }, { seed }).flatMap((o) => o.items),
      );
      return items.reduce((s, p) => s + p.formality, 0) / items.length;
    };
    expect(avg(17)).toBeLessThan(avg(62));
  });

  it('Chat-Angaben zu Alter und Größe landen in der Anfrage', () => {
    const { request } = applyChatMessage(defaultRequest(), 'Ich bin 52, Größe L', 'de');
    expect(request.age).toBe(52);
    expect(request.size).toBe('L');
  });

  it('normalizeRequest räumt ungültige Werte auf', () => {
    const r = normalizeRequest({ age: 4, size: 'XXXXL' as never });
    expect(r.age).toBeNull();
    expect(r.size).toBeNull();
  });
});

describe('Budget reicht nicht', () => {
  it('sagt klar, wenn es für 50 € kein ganzes Outfit gibt', () => {
    const req = normalizeRequest({ ...defaultRequest(), gender: 'women', maxBudget: 50 });
    const outfits = generateOutfits(req, { seed: 1 });
    expect(outfits).toEqual([]);
    const res = demoStylist({ request: req, locale: 'de', seed: 1 });
    expect(res.reply).toMatch(/Ein ganzes Outfit habe ich für 50 € leider nicht gefunden/);
  });

  it('meldet nichts, wenn das Budget reicht – und zeigt dann nur Outfits im Budget', () => {
    const req = normalizeRequest({ ...defaultRequest(), gender: 'men', maxBudget: 600 });
    const outfits = generateOutfits(req, { seed: 2 });
    expect(outfits.length).toBeGreaterThan(0);
    outfits.forEach((o) => expect(outfitTotal(o.items)).toBeLessThanOrEqual(600));
  });
});

describe('Vorlieben aus den Einstellungen', () => {
  it('versteht, was jemand nicht will', () => {
    expect(avoidedTypes('Ich mag erdige Töne. Keine Röcke, keine High Heels!')).toEqual(
      expect.arrayContaining(['skirt', 'heels']),
    );
    expect(avoidedTypes('no hoodies and never caps')).toEqual(expect.arrayContaining(['hoodie', 'cap']));
    expect(avoidedTypes('Ich liebe Jeans und Sneaker')).toEqual([]);
  });

  it('lässt ungewollte Teile und Farben weg', () => {
    const base = normalizeRequest({ ...defaultRequest(), gender: 'women', occasion: 'date' });
    const req = { ...base, preferences: { notes: 'keine Röcke, keine Pumps', likeColors: [], avoidColors: ['black'] } };
    for (let seed = 1; seed <= 5; seed++) {
      generateOutfits(req, { seed }).forEach((o) =>
        o.items.forEach((p) => {
          expect(['skirt', 'heels']).not.toContain(p.type);
        }),
      );
    }
  });
});

describe('Eigenes Teil im Chat', () => {
  it('erkennt "meine Schuhe" und Farben', () => {
    expect(ownedTypes('Mach ein Outfit mit meinen weißen Sneakern')).toEqual([{ type: 'sneakers', color: 'white' }]);
    expect(ownedTypes('Outfit zu meinen Schuhen')[0].type).toBe('sneakers');
    expect(ownedTypes('what goes with my black jacket?')).toEqual([{ type: 'jacket', color: 'black' }]);
  });
  it('reagiert nicht auf normale Wünsche', () => {
    expect(ownedTypes('Ein Outfit mit Sneakern bitte')).toEqual([]);
    expect(ownedTypes('Diesmal mit Schuhen')).toEqual([]);
    expect(ownedTypes('meiner Meinung nach zu teuer, aber mit Jacke')).toEqual([]);
  });
});

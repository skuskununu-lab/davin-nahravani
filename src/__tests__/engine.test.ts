import { CATALOG, COLORS } from '@/data/catalog';
import { PACKSHOTS } from '@/data/packshots';
import { demoStylist } from '@/services/ai/demo-stylist';
import { alternativesFor, applyChatMessage, generateOutfits, neededSlots, scoreProduct } from '@/services/ai/engine';
import { learnFromSave, learnFromSwap, topPreferences } from '@/services/taste';
import { defaultRequest, emptyTaste, type OutfitRequest } from '@/services/types';

const req = (patch: Partial<OutfitRequest> = {}): OutfitRequest => ({
  ...defaultRequest(),
  ...patch,
});

describe('Katalog', () => {
  it('hat eindeutige IDs und gültige Links', () => {
    const ids = new Set(CATALOG.map((p) => p.id));
    expect(ids.size).toBe(CATALOG.length);
    expect(CATALOG.length).toBeGreaterThan(60);
    CATALOG.forEach((p) => {
      expect(p.url).toMatch(/^https:\/\//);
      expect(p.price).toBeGreaterThan(0);
      expect(p.name.de && p.name.en).toBeTruthy();
    });
  });

  it('hat mehrere Preisklassen für jede Hauptkategorie', () => {
    (['top', 'bottom', 'shoes', 'outer'] as const).forEach((slot) => {
      const tiers = new Set(CATALOG.filter((p) => p.slot === slot).map((p) => p.tier));
      expect(tiers.size).toBeGreaterThanOrEqual(2);
    });
  });
});

describe('Outfits bauen (Demo-KI)', () => {
  it('liefert 3 verschiedene, vollständige Outfits', () => {
    const outfits = generateOutfits(req({ occasion: 'everyday', temperature: 18 }), { seed: 1 });
    expect(outfits).toHaveLength(3);
    outfits.forEach((o) => {
      const slots = o.items.map((p) => p.slot);
      expect(slots).toEqual(expect.arrayContaining(['top', 'bottom', 'shoes']));
      expect(new Set(slots).size).toBe(slots.length); // jeder Slot nur einmal
      expect(o.title.length).toBeGreaterThan(3);
    });
    const signatures = outfits.map((o) =>
      o.items
        .map((p) => p.id)
        .sort()
        .join(','),
    );
    expect(new Set(signatures).size).toBe(3);
  });

  it('ist bei gleichem Seed reproduzierbar', () => {
    const a = generateOutfits(req({ styles: ['minimal'] }), { seed: 42 }).map((o) => o.items.map((p) => p.id));
    const b = generateOutfits(req({ styles: ['minimal'] }), { seed: 42 }).map((o) => o.items.map((p) => p.id));
    expect(a).toEqual(b);
  });

  it('respektiert das Geschlecht', () => {
    for (let seed = 0; seed < 10; seed++) {
      generateOutfits(req({ gender: 'men' }), { seed }).forEach((o) =>
        o.items.forEach((p) => expect(['men', 'unisex']).toContain(p.gender)),
      );
    }
  });

  it('packt bei Kälte warm ein – mit Jacke, ohne Shorts', () => {
    expect(neededSlots(req({ temperature: 2 }))).toContain('outer');
    for (let seed = 0; seed < 10; seed++) {
      generateOutfits(req({ temperature: 2 }), { seed }).forEach((o) => {
        expect(o.items.some((p) => p.slot === 'outer')).toBe(true);
        expect(o.items.some((p) => p.type === 'shorts' || p.type === 'cap')).toBe(false);
      });
    }
  });

  it('lässt bei Hitze die Wintersachen weg', () => {
    for (let seed = 0; seed < 10; seed++) {
      generateOutfits(req({ temperature: 30 }), { seed }).forEach((o) => {
        expect(o.items.some((p) => p.type === 'beanie' || p.type === 'scarf')).toBe(false);
        expect(o.items.some((p) => p.slot === 'outer' && p.warmth >= 5)).toBe(false);
      });
    }
  });

  it('hält sich meistens ans Budget', () => {
    const avg = (budget: 'budget' | 'luxury') => {
      const items = generateOutfits(req({ budget, occasion: 'office' }), { seed: 3 }).flatMap((o) => o.items);
      return items.reduce((sum, p) => sum + p.price, 0) / items.length;
    };
    expect(avg('luxury')).toBeGreaterThan(avg('budget') * 1.5);
  });

  it('bevorzugt gewählte Stoffe', () => {
    const r = req({ fabrics: ['cashmere'] });
    const cashmere = CATALOG.find((p) => p.type === 'sweater' && p.fabrics.includes('cashmere') && p.tier === 'premium')!;
    const wool = CATALOG.find((p) => p.type === 'sweater' && p.fabrics.includes('wool') && !p.fabrics.includes('cashmere'))!;
    expect(cashmere).toBeDefined();
    expect(wool).toBeDefined();
    expect(scoreProduct(cashmere, r)).toBeGreaterThan(scoreProduct(wool, r));
  });

  it('findet Alternativen im gleichen Slot', () => {
    const [outfit] = generateOutfits(req(), { seed: 5 });
    const shoes = outfit.items.find((p) => p.slot === 'shoes')!;
    const alts = alternativesFor(shoes, outfit);
    expect(alts.length).toBeGreaterThan(3);
    alts.forEach((p) => {
      expect(p.slot).toBe('shoes');
      expect(p.id).not.toBe(shoes.id);
    });
  });
});

describe('Chat ohne KI', () => {
  it('versteht einfache Wünsche', () => {
    const { request, understood } = applyChatMessage(
      req({ temperature: 15, budget: 'mid' }),
      'Bitte wärmer und günstiger, gern in Camel',
      'de',
    );
    expect(request.temperature).toBeLessThan(15);
    expect(request.budget).toBe('budget');
    expect(request.colors).toContain('camel');
    expect(understood.length).toBeGreaterThanOrEqual(3);
  });

  it('versteht Anlass und Geschlecht', () => {
    const { request } = applyChatMessage(req(), 'Outfit für eine Hochzeit für Herren, elegant', 'de');
    expect(request.occasion).toBe('wedding');
    expect(request.gender).toBe('men');
    expect(request.styles).toEqual(expect.arrayContaining(['classic']));
  });

  it('demoStylist antwortet mit 3 Outfits', () => {
    const res = demoStylist({
      locale: 'de',
      request: req(),
      message: 'sportlicher bitte',
      seed: 9,
    });
    expect(res.mode).toBe('demo');
    expect(res.outfits).toHaveLength(3);
    expect(res.request.styles).toContain('sporty');
    expect(res.reply).toMatch(/sportlicher/);
  });

  it('weist auf fehlende Bilderkennung hin', () => {
    const res = demoStylist({
      locale: 'en',
      request: req(),
      images: [{ base64: 'x', mimeType: 'image/jpeg' }],
    });
    expect(res.reply).toMatch(/photos/);
  });
});

describe('Geschmack lernen', () => {
  it('merkt sich Farben und Stile aus gespeicherten Outfits', () => {
    const [outfit] = generateOutfits(req(), { seed: 11 });
    const taste = learnFromSave(emptyTaste(), outfit.items);
    const prefs = topPreferences(taste);
    expect(taste.events).toBe(1);
    expect(prefs.colors.length).toBeGreaterThan(0);
    expect(prefs.styles.length).toBeGreaterThan(0);
  });

  it('beeinflusst die Punktzahl', () => {
    const navy = CATALOG.find((p) => p.colorHex === COLORS.grey.hex && p.slot === 'top')!;
    const base = scoreProduct(navy, req());
    let taste = emptyTaste();
    for (let i = 0; i < 3; i++) taste = learnFromSave(taste, [navy]);
    expect(scoreProduct(navy, req(), taste)).toBeGreaterThan(base);
  });

  it('Tauschen senkt das alte Teil und hebt das neue', () => {
    const [a, b] = CATALOG.filter((p) => p.slot === 'shoes' && p.colorHex !== CATALOG[0].colorHex);
    const taste = learnFromSwap(emptyTaste(), a, b);
    expect(scoreProduct(b, req(), taste)).toBeGreaterThan(scoreProduct(b, req()));
  });
});

describe('Anlass und Budget zusammen', () => {
  it('kein Hoodie oder Jogginghose zur Hochzeit oder ins Büro – auch mit kleinem Budget', () => {
    for (const [gender, occasion, maxBudget] of [
      ['men', 'wedding', 600],
      ['women', 'office', 250],
      ['men', 'office', 300],
    ] as const) {
      for (const seed of [1, 2, 3, 4, 5]) {
        const outs = generateOutfits({ ...req(), gender, occasion, maxBudget, budget: null }, { seed });
        expect(outs).toHaveLength(3);
        outs.forEach((o) => {
          expect(o.budget?.ok).toBe(true);
          expect(o.items.some((p) => p.type === 'hoodie' || p.name.de === 'Jogginghose')).toBe(false);
        });
      }
    }
  });

  it('jedes Demo-Teil hat ein echtes Foto', () => {
    // Nur Teile mit flach ausgelegtem Shop-Foto kommen in den Katalog.
    expect(CATALOG.every((p) => p.packshot && PACKSHOTS[p.packshot])).toBe(true);
  });
});

import { STYLE_GUIDE } from '@/data/styleGuide';
import { GARMENTS } from '@/data/garments';
import { avoidedTypes } from '@/services/ai/intent';
import { shapeFound } from '@/services/products/fulfill';
import { accessoryName } from '@/services/tryon/accessories';
import { defaultRequest, type GarmentType, type Product } from '@/services/types';

const found = (names: string[], type: GarmentType) =>
  shapeFound(
    names.map((name, i) => ({
      id: `${i}`,
      name: { de: name, en: name },
      gender: 'men',
      price: 80,
      colorHex: '#111111',
      colorName: { de: '', en: '' },
      fabrics: [],
      source: 'channel3',
    })) as unknown as Product[],
    'accessory',
    type,
    { ...defaultRequest(), gender: 'men' },
    null,
  ).map((p) => p.name.de);

describe('Gürtel, Sonnenbrillen, Schmuck', () => {
  it('nur echte Teile, kein Zubehör und keine Kleidung „mit Gürtel“', () => {
    expect(found(['Ledergürtel braun', 'Jeansgürtel', 'Gürteltasche', 'Mantel mit Gürtel', 'Gürtelhalter'], 'belt')).toEqual([
      'Ledergürtel braun',
      'Jeansgürtel',
    ]);
    expect(found(['Ray-Ban Wayfarer', 'Sonnenbrille Acetat', 'Sonnenbrillen-Etui', 'Brillenband'], 'sunglasses')).toEqual([
      'Ray-Ban Wayfarer',
      'Sonnenbrille Acetat',
    ]);
    expect(found(['Halskette Silber', 'Schmuckkästchen', 'Siegelring'], 'jewelry')).toEqual(['Halskette Silber', 'Siegelring']);
  });

  it('das Bild am Model weiß, was es ist', () => {
    const name = (type: string, label: string) => accessoryName({ slot: 'accessory', type, label });
    expect(name('belt', 'Ledergürtel')).toBe('belt');
    expect(name('sunglasses', 'Ray-Ban Wayfarer')).toBe('glasses');
    expect(name('jewelry', 'Halskette Silber')).toBe('necklace');
    expect(name('jewelry', 'Armband')).toBe('bracelet');
    expect(name('jewelry', 'Modell Nr. 5')).toBe('jewellery');
    // eine Uhr mit Armband bleibt eine Uhr
    expect(name('watch', 'Armbanduhr mit Lederarmband')).toBe('wristwatch');
  });

  it('Vorlieben gelten auch hier', () => {
    expect(avoidedTypes('keine Sonnenbrillen, kein Schmuck')).toEqual(expect.arrayContaining(['sunglasses', 'jewelry']));
  });

  it('je Outfit bleibt es bei höchstens einem Accessoire (keine zusätzliche Suche)', () => {
    (['belt', 'sunglasses', 'jewelry', 'bag', 'scarf', 'watch'] as const).forEach((t) => expect(GARMENTS[t].slot).toBe('accessory'));
  });
});

describe('Stilwissen', () => {
  it('kennt die gewünschten Richtungen und Mischungen und ist nicht länger (= nicht teurer) als vorher', () => {
    for (const style of ['Quiet luxury', 'Old money', 'Streetwear', 'minimal', 'Scandi', 'Contemporary', 'Smart casual', 'Formal', 'Vintage', 'Designer fashion', 'Casual luxury', 'Avant-garde', 'MIXING STYLES'])
      expect(STYLE_GUIDE).toContain(style);
    expect(STYLE_GUIDE.length).toBeLessThanOrEqual(7437);
  });
});

import { nearestColorId } from '@/data/catalog';
import { colorsInText, hitsNoGoColor, showsColor } from '@/services/products/userRules';
import type { Product } from '@/services/types';

const piece = (colorHex: string, name = 'Jacke') => ({ name: { de: name, en: name }, colorHex }) as unknown as Product;

describe('Farben erkennen', () => {
  it('kennt auch Farben, die es im Formular nicht gibt', () => {
    const cases: [string, string[]][] = [
      ['Herren Lederjacke rot', ['red']],
      ['Damen Cordhose lila', ['purple']],
      ['Herren Chino beige', ['beige']],
      ['Damen Mantel weinrot', ['burgundy']],
      ['Damen Pullover altrosa', ['rose']],
      ['Herren Hemd marineblau', ['navy']],
      ['Herren Hoodie blau', ['blue']],
      ['Herren Hemd dunkelgrün', ['green']],
      ['Herren T-Shirt olivgrün', ['olive']],
      ['Herren Strick rostrot', ['orange']],
      ['Men leather jacket red', ['red']],
      ['Brotkorb Muster', []],
    ];
    cases.forEach(([text, ids]) => expect([text, colorsInText(text)]).toEqual([text, ids]));
  });

  it('erkennt sie am Foto des Teils und verwechselt sie nicht', () => {
    const ids = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'];
    const seen = (hex: string) => ids.filter((c) => showsColor(piece(hex), [c]));
    expect(seen('#C1121F')).toEqual(['red']);
    expect(seen('#E8731A')).toEqual(['orange']);
    expect(seen('#F2C230')).toEqual(['yellow']);
    expect(seen('#1F6B3A')).toEqual(['green']);
    expect(seen('#1B7F8C')).toEqual(['teal']);
    expect(seen('#2456C9')).toEqual(['blue']);
    expect(seen('#7B4FA3')).toEqual(['purple']);
    expect(seen('#FF3EA5')).toEqual(['pink']);
    ['#6E2233', '#111111', '#FFFFFF', '#6E4B36', '#8B8B8B'].forEach((hex) => expect([hex, seen(hex)]).toEqual([hex, []]));
    expect(showsColor(piece('#D8C6A5'), ['beige'])).toBe(true);
    expect(showsColor(piece('#111111'), ['beige'])).toBe(false);
  });

  it('hält helles Grau und Beige nicht mehr für Rosé', () => {
    ['#bdbdbd', '#c8c8c8', '#c1c1c3', '#cdc9ca'].forEach((hex) => expect(['grey', 'white']).toContain(nearestColorId(hex)));
    ['#d3bea9', '#d5c8bd', '#cfc3ae'].forEach((hex) => expect(nearestColorId(hex)).not.toBe('rose'));
    ['#E7B7BA', '#e0a9b0'].forEach((hex) => expect(nearestColorId(hex)).toBe('rose'));
    // „kein Rosa“ warf vorher auch graue Hoodies raus
    expect(hitsNoGoColor(piece('#bdbdbd', 'Loose Fit Hoodie'), ['rose'])).toBe(false);
  });
});

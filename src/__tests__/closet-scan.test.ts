/** Kleidungs-Scan (Davin 26.12., Phase 4): Foto messen, Farbe bestimmen, Angaben der KI übernehmen */
import { COLORS } from '@/data/catalog';
import { barColor, COLOR_BAR } from '@/data/colorBar';
import { nearestColorId } from '@/data/colorId';
import { localClosetOutfits } from '@/services/closet';
import { ownTraits, scanWords } from '@/services/ownPieces';
import {
  hasFit,
  measuredProblem,
  moreColors,
  scanColor,
  scanTraits,
  scanWarmth,
  styleWords,
  usualOccasions,
  type GarmentScan,
  type PhotoCheck,
  type Shade,
} from '@/services/scan';
import type { WardrobeItem } from '@/services/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// eslint-disable-next-line @typescript-eslint/no-require-imports -- einfache Datei für die Seite, ohne Typen
const { quality, shades } = require('../../public/freisteller/messen.js') as {
  quality(rgba: Uint8ClampedArray, w: number, h: number): PhotoCheck;
  shades(rgba: Uint8ClampedArray): Shade[];
};

const SIDE = 96;
/** Bild aus einer Regel je Bildpunkt */
function picture(at: (x: number, y: number) => number[]): Uint8ClampedArray {
  const out = new Uint8ClampedArray(SIDE * SIDE * 4);
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) out.set([...at(x, y), 255].slice(0, 4), (y * SIDE + x) * 4);
  return out;
}
const boxes = (light: number) => picture((x, y) => Array(3).fill(((x >> 3) + (y >> 3)) % 2 ? light : light * 0.3));
/** dasselbe Muster, aber jede Kante läuft weich über 16 Bildpunkte */
const soft = picture((x, y) => Array(3).fill(130 + 45 * (Math.sin((x * Math.PI) / 16) + Math.sin((y * Math.PI) / 16))));

const scan = (patch: Partial<GarmentScan> = {}): GarmentScan => ({
  ...{ photo: 'ok', type: 'tshirt', color: 'black', moreColors: [], metallic: false, pattern: 'plain', logo: 'none' },
  ...{ fabrics: [], maybeFabrics: [], details: [], length: 'regular', styles: [], look: '' },
  ...{ formality: 2, occasions: [], seasons: [], nameDe: 'T-Shirt', nameEn: 'Tee' },
  ...patch,
});

describe('Foto messen (ohne KI)', () => {
  it('helles, scharfes Foto ist in Ordnung', () => {
    expect(measuredProblem(quality(boxes(220), SIDE, SIDE))).toBeNull();
  });
  it('erkennt zu dunkle und verschwommene Fotos', () => {
    expect(measuredProblem(quality(boxes(60), SIDE, SIDE))).toBe('dark');
    expect(measuredProblem(quality(soft, SIDE, SIDE))).toBe('blurry');
  });
});

describe('Farben am freigestellten Teil', () => {
  it('größte Farbe zuerst; Falten und Schatten zählen nicht als eigene Farbe', () => {
    const found = shades(picture((x) => (x < 24 ? [250, 250, 248] : x % 7 ? [30, 42, 70] : [22, 32, 56])));
    expect(found.map((s) => nearestColorId(s.hex))).toEqual(['navy', 'white']);
    expect(found[0].share).toBeCloseTo(0.75, 1);
  });
  it('was nicht zum Teil gehört (durchsichtig), zählt nicht', () => {
    expect(shades(picture((x) => (x < 90 ? [255, 0, 0, 0] : [20, 20, 20])))).toHaveLength(1);
  });
});

describe('Farbleiste', () => {
  it('kennt alle Farben der App genau einmal, dazu Silber und Gold', () => {
    const keys = COLOR_BAR.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect([...keys].sort()).toEqual([...Object.keys(COLORS), 'gold', 'silver'].sort());
    COLOR_BAR.forEach((c) => expect(COLORS[c.id]).toBeDefined());
  });
  it('die KI nennt die Farbe, die Messung den genauen Ton', () => {
    const seen = [
      { hex: '#c9b58a', share: 0.6 },
      { hex: '#1c2742', share: 0.3 },
    ];
    expect(scanColor(seen, scan({ color: 'navy' }))).toEqual({ key: 'navy', hex: '#1c2742' });
    // gelbes Lampenlicht: gemessen ist es beige, die KI sieht Weiß → der Ton der Leiste, nicht der falsche
    expect(scanColor([seen[0]], scan({ color: 'white' }))).toEqual({ key: 'white', hex: barColor('white')!.hex });
    // ohne KI entscheidet die Messung, ohne beides bleibt die Farbe offen
    expect(scanColor([seen[1]])).toEqual({ key: 'navy', hex: '#1c2742' });
    expect(scanColor([])).toBeNull();
  });
  it('Dunkelblau, das die KI für Schwarz hält, erkennt die Messung; Schwarz bleibt Schwarz', () => {
    const measured = (hex: string, color = 'black') => scanColor([{ hex, share: 0.9 }], scan({ color }))?.key;
    // gemessen: dunkelblaue Jogginghose, dann Lederrock, schwarze Badeschuhe und schwarze Jacke
    expect(measured('#1e2130')).toBe('navy');
    expect(['#292c2c', '#2f363d', '#11151d'].map((hex) => measured(hex))).toEqual(['black', 'black', 'black']);
    expect(measured('#1e2130', 'charcoal')).toBe('charcoal');
    expect(scanColor([{ hex: '#1e2130', share: 0.3 }], scan())?.key).toBe('black');
  });
  it('trennt Grau und Silber', () => {
    expect(scanColor([], scan({ color: 'grey' }))?.key).toBe('grey');
    expect(scanColor([], scan({ color: 'grey', metallic: true }))?.key).toBe('silver');
    expect(scanColor([], scan({ color: 'camel', metallic: true }))?.key).toBe('gold');
  });
  it('Nebenfarben: höchstens drei, nie die Hauptfarbe noch einmal', () => {
    const ai = scan({ moreColors: ['white', 'navy', 'white', 'red', 'green', 'pink'] });
    expect(moreColors([], barColor('navy'), ai)).toEqual(['white', 'red', 'green']);
  });
});

describe('Angaben aus dem Scan', () => {
  it('Muster, großes Logo und Einzelheiten werden zu Merkmalen, ein kleines Logo nicht', () => {
    const ai = { pattern: 'checked', metallic: true, details: ['quilted', 'erfunden'] };
    expect(scanTraits(scan({ ...ai, logo: 'large' }))).toEqual(['checked', 'logo', 'shiny', 'quilted']);
    expect(scanTraits(scan({ logo: 'small' }))).toEqual([]);
  });
  it('ein Stil heißt nicht „lässige Bikerjacke“', () => {
    expect(['Gorpcore', ' Dark Academia ', 'Old Money', 'Boho'].map(styleWords)).toEqual([
      'Gorpcore',
      'Dark Academia',
      'Old Money',
      'Boho',
    ]);
    ['casual biker jacket', 'Camo Graphic T-shirt', 'Casual Knitwear', 'casual basic', ''].forEach((look) =>
      expect(styleWords(look)).toBe(''),
    );
  });
  it('Wärme, Passform und Anlass', () => {
    expect(scanWarmth('sweater', ['winter'])).toBe(4);
    expect(scanWarmth('sweater', ['summer'])).toBe(2);
    expect(scanWarmth('sweater', ['summer', 'winter'])).toBe(3);
    expect([hasFit('jeans'), hasFit('coat'), hasFit('sneakers'), hasFit('beanie')]).toEqual([true, true, false, false]);
    expect(usualOccasions(1)).toContain('sport');
    expect(usualOccasions(5)).toContain('wedding');
  });
  it('das Gesehene zählt beim Kombinieren: zwei gemusterte Teile kommen nicht zusammen', () => {
    const piece = (id: string, slot: string, type: string, patch: object = {}) =>
      ({
        ...{ id, slot, type, brand: '', gender: 'unisex', source: 'own', price: 0, fabrics: [], styles: [], occasions: [] },
        ...{ name: { de: type, en: type }, colorName: COLORS.black.name, colorHex: COLORS.black.hex, warmth: 2, formality: 2 },
        ...patch,
      }) as unknown as WardrobeItem;
    const striped = piece('gestreift', 'top', 'shirt', { seen: ['striped'], fit: 'slim', look: 'Preppy' });
    expect(ownTraits(striped)).toEqual(['striped', 'slim']);
    expect(scanWords(striped)).toBe('Preppy, striped');
    const closet = [
      ...[striped, piece('glatt', 'top', 'shirt')],
      ...[piece('karo', 'bottom', 'trousers', { seen: ['checked'] }), piece('schuhe', 'shoes', 'loafers')],
    ].map((p) => ({ ...p, seen: ownTraits(p) }));
    const request = { gender: 'men', styles: [], fabrics: [], temperature: 20, rain: false, occasion: null } as never;
    const [best] = localClosetOutfits(closet, request, {});
    expect(best.map((p) => p.id)).toContain('glatt');
  });
});

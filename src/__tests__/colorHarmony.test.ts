import { colorsClash, colorsTonal, harmonyScore, isNeutralHex } from '@/utils/colorHarmony';

describe('Farb-Harmonie', () => {
  it('erkennt neutrale Farben', () => {
    ['#000000', '#FFFFFF', '#8A8A8A', '#1F2A44', '#C39A6B', '#4C6C92', '#F3EBDD'].forEach((h) =>
      expect(isNeutralHex(h)).toBe(true),
    );
    ['#C0392B', '#2E8B57', '#7B3FA0', '#E2603F'].forEach((h) => expect(isNeutralHex(h)).toBe(false));
  });

  it('Rot + Grün und Orange + Lila beißen sich, Neutrales nie', () => {
    expect(colorsClash('#C0392B', '#2E8B57')).toBe(true);
    expect(colorsClash('#E2603F', '#7B3FA0')).toBe(true);
    expect(colorsClash('#C0392B', '#000000')).toBe(false);
    expect(colorsClash('#C0392B', '#1F2A44')).toBe(false);
  });

  it('Ton-in-Ton und Komplementär sind kein Fehler', () => {
    expect(colorsClash('#6E2233', '#C0392B')).toBe(false);
    expect(colorsTonal('#6E2233', '#C0392B')).toBe(true);
    // Blau + Orange (komplementär) ist mutig, aber gewollt
    expect(colorsClash('#1E5AA8', '#E2603F')).toBe(false);
    // Pastell: Rosé + Hellblau ist ein Klassiker
    expect(colorsClash('#E7B7BA', '#A8C4E0')).toBe(false);
  });

  it('bewertet Outfits: Clash und zu viele Akzente negativ, Ton-in-Ton leicht positiv', () => {
    expect(harmonyScore(['#000000', '#FFFFFF', '#1F2A44'])).toBe(0);
    expect(harmonyScore(['#C0392B', '#2E8B57'])).toBeLessThan(0);
    expect(harmonyScore(['#6E2233', '#C0392B', '#000000'])).toBeGreaterThan(0);
    expect(harmonyScore(['#C0392B', '#1E5AA8', '#E8C547', '#7B3FA0'])).toBeLessThan(-1);
  });
});

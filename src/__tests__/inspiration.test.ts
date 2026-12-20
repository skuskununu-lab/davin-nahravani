import { GARMENTS } from '@/data/garments';
import { INSPIRATIONS, inspirationsFor } from '@/data/inspiration';

describe('Inspiration nach Damen und Herren', () => {
  it('Herren sehen keine Damen-Idee und umgekehrt', () => {
    expect(inspirationsFor('men').some((i) => i.gender === 'women')).toBe(false);
    expect(inspirationsFor('women').some((i) => i.gender === 'men')).toBe(false);
    expect(inspirationsFor('men').length).toBeGreaterThanOrEqual(3);
    expect(inspirationsFor('women').length).toBeGreaterThanOrEqual(3);
  });

  it('jedes Teil einer Idee passt technisch zu allen, die sie sehen', () => {
    for (const insp of INSPIRATIONS) {
      const viewers = insp.gender === 'unisex' ? (['women', 'men'] as const) : [insp.gender];
      for (const piece of insp.pieces) {
        for (const v of viewers) expect([insp.id, piece.type, GARMENTS[piece.type].audiences.includes(v)]).toEqual([insp.id, piece.type, true]);
      }
    }
  });

  it('keine erfundene Marken-Platzierung im Feed', () => {
    expect(INSPIRATIONS.some((i) => 'sponsored' in i)).toBe(false);
  });
});

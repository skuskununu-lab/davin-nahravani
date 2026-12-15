import { bodyLayout } from '@/components/bodyLayout';
import { CATALOG } from '@/data/catalog';
import type { Product, Slot } from '@/services/types';

const pick = (slot: Slot, type?: string): Product => CATALOG.find((p) => p.slot === slot && (!type || p.type === type))!;
const board = { width: 360, height: 468 };

describe('Outfit-Übersicht (unsichtbarer Körper)', () => {
  const items = [
    pick('head'),
    pick('outer', 'jacket'),
    pick('top', 'tshirt'),
    pick('bottom', 'jeans'),
    pick('shoes'),
    pick('accessory', 'bag'),
  ];
  const placed = bodyLayout(items, board);
  const by = (slot: Slot) => placed.find((p) => p.product.slot === slot)!;

  it('alles liegt auf der Fläche', () => {
    placed.forEach((p) => {
      expect(p.x - p.open).toBeGreaterThanOrEqual(-0.5);
      expect(p.y).toBeGreaterThanOrEqual(-0.5);
      expect(p.x + p.w + p.open).toBeLessThanOrEqual(board.width + 0.5);
      expect(p.y + p.h).toBeLessThanOrEqual(board.height + 0.5);
    });
  });

  it('von Kopf bis Fuß: Mütze, Oberteil, Hose, Schuhe – Schuhe überlappen die Hose nicht', () => {
    expect(by('head').y + by('head').h).toBeLessThanOrEqual(by('top').y);
    expect(by('bottom').y).toBeGreaterThan(by('top').y);
    expect(by('shoes').y).toBeGreaterThanOrEqual(by('bottom').y + by('bottom').h);
  });

  it('Oberteil liegt nur ein kleines Stück über dem Hosenbund', () => {
    const overlap = by('top').y + by('top').h - by('bottom').y;
    expect(overlap).toBeGreaterThan(0);
    expect(overlap).toBeLessThan(by('top').h * 0.15);
  });

  it('Tasche liegt neben dem Körper, nicht darauf', () => {
    expect(by('accessory').x).toBeGreaterThanOrEqual(by('bottom').x + by('bottom').w);
  });

  it('gleicher Maßstab: Jeans sind höher als das T-Shirt, Schuhe kleiner', () => {
    expect(by('bottom').h).toBeGreaterThan(by('top').h);
    expect(by('shoes').h).toBeLessThan(by('top').h / 2);
  });

  it('Jacke als normales Foto liegt neben dem Oberteil statt darüber', () => {
    const jacket = items.find((p) => p.slot === 'outer')!;
    const side = bodyLayout(items, board, {}, new Set([jacket.id]));
    const o = side.find((p) => p.product.slot === 'outer')!;
    const t = side.find((p) => p.product.slot === 'top')!;
    expect(o.x + o.w).toBeLessThanOrEqual(t.x + 0.5);
    expect(o.open).toBe(0);
  });
});

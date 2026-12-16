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

  it('Hose ist ganz zu sehen: nichts liegt auf dem Hosenbund (Davin, 16.12. 22:31)', () => {
    expect(by('bottom').y).toBeGreaterThanOrEqual(by('top').y + by('top').h);
    expect(by('bottom').y).toBeGreaterThanOrEqual(by('outer').y + by('outer').h);
  });

  it('Tasche liegt neben dem Körper, nicht darauf', () => {
    expect(by('accessory').x).toBeGreaterThanOrEqual(by('bottom').x + by('bottom').w);
  });

  it('gleicher Maßstab: Jeans sind höher als das T-Shirt, Schuhe kleiner', () => {
    expect(by('bottom').h).toBeGreaterThan(by('top').h);
    expect(by('shoes').h).toBeLessThan(by('top').h / 2);
  });

  it('Jacke liegt ganz und richtig herum über dem Oberteil, das Oberteil schaut rechts hervor (Regeln 6f, Davin 22:30)', () => {
    const o = by('outer');
    const t = by('top');
    expect(o.open).toBe(0);
    expect(o.z).toBeGreaterThan(t.z);
    // überlappen sich
    expect(o.x + o.w).toBeGreaterThan(t.x);
    // ein gutes Stück vom Oberteil ist zu sehen
    expect(t.x + t.w - (o.x + o.w)).toBeGreaterThan(t.w * 0.3);
    expect(Math.abs(o.y - t.y)).toBeLessThan(2);
  });
});

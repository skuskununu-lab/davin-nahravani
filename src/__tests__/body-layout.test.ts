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

  it('freigestellte Jacke liegt offen über dem Oberteil: in der Mitte geteilt, das Oberteil schaut heraus (Davin 22:47)', () => {
    const o = by('outer');
    const t = by('top');
    expect(o.open).toBeGreaterThan(0);
    expect(o.z).toBeGreaterThan(t.z);
    // Mitte der Jacke = Mitte des Oberteils
    expect(Math.abs(o.x + o.w / 2 - (t.x + t.w / 2))).toBeLessThan(1);
    // Jacke und Oberteil enden unten fast gleich (Davin 22:52)
    expect(Math.abs(o.y + o.h - (t.y + t.h))).toBeLessThan(t.h * 0.1);
  });

  it('Jacke nur als normales Foto: ganz, über dem Oberteil, nach links versetzt', () => {
    const outer = items.find((p) => p.slot === 'outer')!;
    const placedPhoto = bodyLayout(items, board, {}, new Set([outer.id]));
    const o = placedPhoto.find((p) => p.product.slot === 'outer')!;
    const t = placedPhoto.find((p) => p.product.slot === 'top')!;
    expect(o.open).toBe(0);
    expect(t.x + t.w - (o.x + o.w)).toBeGreaterThan(t.w * 0.3);
  });

  it('kurze Jacke über langem Polo / lange Jacke über kurzem Pulli: das kürzere Teil wächst mit (Davin 22:52)', () => {
    const outer = items.find((p) => p.slot === 'outer')!;
    const top = items.find((p) => p.slot === 'top')!;
    [
      { [outer.id]: 0.6, [top.id]: 1.3 },
      { [outer.id]: 1.3, [top.id]: 0.7 },
    ].forEach((aspects) => {
      const placed2 = bodyLayout(items, board, aspects);
      const o = placed2.find((p) => p.product.slot === 'outer')!;
      const t = placed2.find((p) => p.product.slot === 'top')!;
      const diff = Math.abs(o.y + o.h - (t.y + t.h));
      expect(diff).toBeLessThan(Math.max(o.h, t.h) * 0.25);
    });
  });

  it('Schuhe sind immer etwa gleich groß, auch bei quadratischem Foto (Davin 22:47)', () => {
    const shoes = items.find((p) => p.slot === 'shoes')!;
    const wide = bodyLayout(items, board, { [shoes.id]: 0.45 }).find((p) => p.product.slot === 'shoes')!;
    const square = bodyLayout(items, board, { [shoes.id]: 1 }).find((p) => p.product.slot === 'shoes')!;
    const jeansWide = bodyLayout(items, board, { [shoes.id]: 0.45 }).find((p) => p.product.slot === 'bottom')!;
    // relativ zur Hose (gleicher Maßstab): das quadratische Paar ist nicht viel schmaler als das breite
    const rel = (x: { w: number }, j: { w: number }) => x.w / j.w;
    const jeansSquare = bodyLayout(items, board, { [shoes.id]: 1 }).find((p) => p.product.slot === 'bottom')!;
    expect(rel(square, jeansSquare)).toBeGreaterThan(0.6 * rel(wide, jeansWide));
  });
});
